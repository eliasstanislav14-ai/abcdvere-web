-- ============================================================================
-- KATALÓGY A LETÁKY V SPRÁVE – nové PDF, názvy, poradie a skrytie
--
-- Zmeny idú tou istou cestou ako ceny (20261213200000_ceny.sql): návrh → zverejnenie → nový web.
-- Pribudli tri druhy úprav, ich tvar opisuje src/lib/katalogy-upravy.ts:
--   „katalog:<id>“, „letak:<id>“ a „poradie:<skupina>“.
--
-- Samotné súbory sú v zamknutom úložisku „katalogy“:
--   • Nahrávať smie len správca. Uložený súbor sa nikdy neprepíše, nové PDF má vždy nový názov.
--   • Zostavenie webu si prečíta len súbory, ktoré sú práve zverejnené. Rozpracované nevidí nikto.
--   • Zákazníci sťahujú katalógy z webu, nie odtiaľto.
--   • Pri každom katalógu ostáva uložené súčasné a predchádzajúce vydanie, staršie sa uprace.
-- ============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('katalogy', 'katalogy', false, 52428800, array['application/pdf', 'image/jpeg'])
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- Tvar úprav
-- ---------------------------------------------------------------------------

alter function interne.web_uprava_ok(text, jsonb) rename to web_cena_ok;

-- Krátky text bez riadkovania a bez medzier na kraji.
create function interne.web_text_ok(p jsonb, p_od int, p_do int) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(jsonb_typeof(p) = 'string' and length(p #>> '{}') between p_od and p_do
    and p #>> '{}' = btrim(p #>> '{}') and p #>> '{}' !~ '[[:cntrl:]]', false)
$$;

-- Súbor úpravy: { cesta, strany, bajty, pozor }, pri letáku len { cesta, pozor }. Cesta je bez koncovky;
-- ku katalógu patrí <cesta>.pdf a obálka <cesta>.jpg, k letáku len <cesta>.jpg. Nepovinné „pozor“ hovorí,
-- čo musí majiteľ pred zverejnením potvrdiť: ceny v zlotých („zlote“), súhlas výrobcu („suhlas“).
create function interne.web_subor_ok(p_druh text, p jsonb) returns boolean
language plpgsql immutable set search_path = '' as $$
begin
  if jsonb_typeof(p) is distinct from 'object' or jsonb_typeof(p -> 'cesta') is distinct from 'string' then return false; end if;
  if p ->> 'cesta' !~ ('^' || p_druh || '/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$') then return false; end if;
  if p ? 'pozor' and p -> 'pozor' not in ('["zlote"]', '["suhlas"]', '["zlote", "suhlas"]') then return false; end if;
  if p_druh = 'letak' then return p - array['cesta', 'pozor'] = '{}'; end if;
  if p - array['cesta', 'strany', 'bajty', 'pozor'] <> '{}' then return false; end if;
  if coalesce((p -> 'strany')::text, '') !~ '^[1-9][0-9]{0,3}$' or coalesce((p -> 'bajty')::text, '') !~ '^[1-9][0-9]{0,7}$' then return false; end if;
  return (p ->> 'bajty')::int <= 52428800;
end $$;

create function interne.web_katalog_ok(p_kluc text, p jsonb) returns boolean
language plpgsql immutable set search_path = '' as $$
declare
  v_druh text := split_part(p_kluc, ':', 1);
  k text;
  v jsonb;
begin
  if p_kluc !~ '^(katalog|letak|poradie):[a-z0-9-]{1,60}$' then return false; end if;
  if p is null then return true; end if;
  if jsonb_typeof(p) <> 'object' or p = '{}' or length(p::text) > 4000 then return false; end if;

  if v_druh = 'poradie' then
    if p - 'ids' <> '{}' or jsonb_typeof(p -> 'ids') is distinct from 'array' or jsonb_array_length(p -> 'ids') not between 1 and 60 then return false; end if;
    if exists (select 1 from jsonb_array_elements(p -> 'ids') x where jsonb_typeof(x) <> 'string' or x #>> '{}' !~ '^[a-z0-9-]{1,60}$') then return false; end if;
    return jsonb_array_length(p -> 'ids') = (select count(distinct x) from jsonb_array_elements(p -> 'ids') x);
  end if;

  for k, v in select * from jsonb_each(p) loop
    case
      when k = 'nazov' then
        if not interne.web_text_ok(v, 1, 80) then return false; end if;
      when k = 'rok' and v_druh = 'katalog' then
        if not interne.web_text_ok(v, 0, 20) then return false; end if;
      when k = 'popis' and v_druh = 'katalog' then
        if not interne.web_text_ok(v, 0, 200) then return false; end if;
      when k = 'skryty' then
        if v <> 'true' then return false; end if;
      when k = 'subor' then
        if not interne.web_subor_ok(v_druh, v) then return false; end if;
      -- Katalóg, ktorý v kóde webu nie je: v ktorej skupine bude a či sa z neho dajú vybrať dvere do dopytu.
      when k = 'novy' and v_druh = 'katalog' then
        if jsonb_typeof(v) <> 'object' or v - array['skupina', 'dvere'] <> '{}' or jsonb_typeof(v -> 'dvere') is distinct from 'boolean'
           or coalesce(v ->> 'skupina', '') !~ '^[a-z0-9-]{1,60}$' then return false; end if;
      when k = 'novy' then
        if v <> 'true' then return false; end if;
      else return false;
    end case;
  end loop;
  return not p ? 'novy' or (p ? 'nazov' and p ? 'subor');
end $$;

create function interne.web_uprava_ok(p_kluc text, p jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select case when p_kluc ~ '^(katalog|letak|poradie):' then interne.web_katalog_ok(p_kluc, p) else interne.web_cena_ok(p_kluc, p) end
$$;

-- ---------------------------------------------------------------------------
-- Súbory, na ktoré úpravy odkazujú
-- ---------------------------------------------------------------------------

-- Názvy súborov v úložisku. Skryté katalógy zostavenie webu nepotrebuje.
create function interne.web_subory(p jsonb, p_aj_skryte boolean) returns setof text
language sql immutable set search_path = '' as $$
  select u.cesta || k.koncovka
  from (select x.value #>> '{subor,cesta}' as cesta from jsonb_each(p) x where p_aj_skryte or not coalesce(x.value ? 'skryty', false)) u
  cross join lateral unnest(case when u.cesta like 'katalog/%' then array['.pdf', '.jpg'] else array['.jpg'] end) k(koncovka)
  where u.cesta is not null
$$;

-- Chýba v úložisku niektorý súbor? Taká verzia sa nesmie zverejniť, web by sa nezostavil.
create function interne.web_chyba_subor(p jsonb) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from interne.web_subory(p, true) s
    where not exists (select 1 from storage.objects o where o.bucket_id = 'katalogy' and o.name = s))
$$;

-- Čo treba potvrdiť: upozornenia pri súboroch, ktoré zákazník teraz nevidí a po zverejnení uvidí.
create function interne.web_potvrdit(p_stare jsonb, p_nove jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select coalesce(jsonb_agg(distinct x.co), '[]')
  from (
    select jsonb_array_elements(n.value #> '{subor,pozor}') as co
    from jsonb_each(p_nove) n
    where n.value #> '{subor,pozor}' is not null and not n.value ? 'skryty'
      and not exists (select 1 from jsonb_each(p_stare) s where not s.value ? 'skryty' and s.value #>> '{subor,cesta}' = n.value #>> '{subor,cesta}')
  ) x
$$;

-- Patrí súbor do verzie, ktorá je práve zverejnená?
create function interne.web_subor_verejny(p_nazov text) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_nazov in (select interne.web_subory(interne.web_upravy(interne.web_cislo()), false))
$$;

-- Súbory, ktoré už netreba: nie sú v návrhu ani medzi dvomi poslednými vydaniami toho istého katalógu.
-- Dva dni po nahratí sa nechávajú vždy, možno sa práve pripravujú. Maže ich správa cez úložisko.
create function interne.web_zbytocne() returns setof text
language sql stable security definer set search_path = '' as $$
  with vydania as (
    select x.key as kluc, x.value #>> '{subor,cesta}' as cesta,
      row_number() over (partition by x.key order by max(v.cislo) desc) as poradie
    from interne.web_verzie v cross join lateral jsonb_each(v.upravy) x
    where x.value #>> '{subor,cesta}' is not null
    group by x.key, x.value #>> '{subor,cesta}'
  ), treba as (
    select cesta from vydania where poradie <= 2
    union select n.hodnota #>> '{subor,cesta}' from interne.web_navrh n where n.hodnota #>> '{subor,cesta}' is not null
  )
  select o.name from storage.objects o
  where interne.je_spravca() and o.bucket_id = 'katalogy' and o.created_at < interne.teraz() - interval '2 days'
    and not exists (select 1 from treba t where o.name in (t.cesta || '.pdf', t.cesta || '.jpg'))
$$;

-- ---------------------------------------------------------------------------
-- Funkcie správy: to isté ako pri cenách, navyše stráži súbory
-- ---------------------------------------------------------------------------

create or replace function public.sprava_web() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform interne.over_spravcu();
  return jsonb_build_object(
    'vysledok', 'ok',
    'teraz', interne.teraz(),
    'cislo', interne.web_cislo(),
    'upravy', interne.web_upravy(interne.web_cislo()),
    'navrh', interne.web_navrh_vsetko(),
    'zostavenie', (select jsonb_build_object('kedy', z.kedy, 'stav', interne.web_stav_zostavenia()) from interne.web_zostavenie z),
    'zbytocne', coalesce((select jsonb_agg(s) from interne.web_zbytocne() s), '[]'),
    'historia', coalesce((
      select jsonb_agg(jsonb_build_object('cislo', v.cislo, 'kedy', v.kedy, 'kto', coalesce(s.meno, 'správca'), 'popis', v.popis, 'upravy', v.upravy,
        'chybaSubor', interne.web_chyba_subor(v.upravy)) order by v.cislo desc)
      from (select * from interne.web_verzie order by cislo desc limit 30) v
      left join public.spravcovia s on s.user_id = v.kto), '[]'));
end $$;

create or replace function public.sprava_web_zverejni(p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_cislo int;
  v_navrh jsonb;
  v_upravy jsonb;
begin
  perform interne.over_spravcu();
  perform 1 from interne.web_zostavenie for update;
  v_cislo := interne.web_cislo();
  v_navrh := interne.web_navrh_vsetko();
  if v_navrh = '{}' then return jsonb_build_object('vysledok', 'nic'); end if;
  if v_navrh is distinct from p -> 'navrh' or v_cislo is distinct from (p -> 'cislo')::int then
    return jsonb_build_object('vysledok', 'medzitym');
  end if;
  select coalesce(jsonb_object_agg(x.key, x.value), '{}') into v_upravy
  from jsonb_each(interne.web_upravy(v_cislo) || v_navrh) x where x.value <> 'null';
  if interne.web_chyba_subor(v_upravy) then return jsonb_build_object('vysledok', 'subor'); end if;
  if not coalesce(p -> 'potvrdene', '[]') @> interne.web_potvrdit(interne.web_upravy(v_cislo), v_upravy) then return jsonb_build_object('vysledok', 'potvrdit'); end if;
  insert into interne.web_verzie (cislo, kedy, kto, popis, upravy)
  values (v_cislo + 1, interne.teraz(), auth.uid(), coalesce(interne.text_pola(p, 'popis', 400), ''), v_upravy);
  -- Podmienka platí vždy; bez nej by poistka Supabase („safeupdate“) zmazanie odmietla.
  delete from interne.web_navrh where 1 = 1;
  perform interne.web_zostav();
  return jsonb_build_object('vysledok', 'ok', 'cislo', v_cislo + 1);
end $$;

create or replace function public.sprava_web_vrat(p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_cislo int;
  v_kam int := (p -> 'kam')::int;
  v_upravy jsonb;
begin
  perform interne.over_spravcu();
  perform 1 from interne.web_zostavenie for update;
  v_cislo := interne.web_cislo();
  if v_cislo is distinct from (p -> 'cislo')::int then return jsonb_build_object('vysledok', 'medzitym'); end if;
  if v_kam is null or v_kam < 0 or v_kam >= v_cislo then return jsonb_build_object('vysledok', 'neplatne'); end if;
  v_upravy := interne.web_upravy(v_kam);
  if v_upravy = interne.web_upravy(v_cislo) then return jsonb_build_object('vysledok', 'nic'); end if;
  if interne.web_chyba_subor(v_upravy) then return jsonb_build_object('vysledok', 'subor'); end if;
  if not coalesce(p -> 'potvrdene', '[]') @> interne.web_potvrdit(interne.web_upravy(v_cislo), v_upravy) then return jsonb_build_object('vysledok', 'potvrdit'); end if;
  insert into interne.web_verzie (cislo, kedy, kto, popis, upravy)
  values (v_cislo + 1, interne.teraz(), auth.uid(), coalesce(interne.text_pola(p, 'popis', 400), ''), v_upravy);
  -- Rozpracovaná zmena, ktorá by po vrátení už nič nezmenila, sa zahodí.
  delete from interne.web_navrh n where n.hodnota is not distinct from v_upravy -> n.kluc;
  perform interne.web_zostav();
  return jsonb_build_object('vysledok', 'ok', 'cislo', v_cislo + 1);
end $$;

-- ---------------------------------------------------------------------------
-- Prístupové práva
-- ---------------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array[
    'web_cena_ok(text, jsonb)', 'web_uprava_ok(text, jsonb)', 'web_text_ok(jsonb, int, int)', 'web_subor_ok(text, jsonb)',
    'web_katalog_ok(text, jsonb)', 'web_subory(jsonb, boolean)', 'web_potvrdit(jsonb, jsonb)', 'web_chyba_subor(jsonb)', 'web_subor_verejny(text)', 'web_zbytocne()'] loop
    execute format('revoke all on function interne.%s from public, anon, authenticated, service_role', t);
  end loop;
end $$;

-- Len aby sa dali vyhodnotiť pravidlá úložiska nižšie; cez internet sa tieto funkcie zavolať nedajú.
grant execute on function interne.web_subor_verejny(text) to anon;
grant execute on function interne.web_zbytocne() to authenticated;

create policy "katalogy: správca nahráva" on storage.objects for insert to authenticated
with check (
  bucket_id = 'katalogy' and (select interne.je_spravca())
  and name ~ '^(katalog/[0-9a-f-]{36}\.(pdf|jpg)|letak/[0-9a-f-]{36}\.jpg)$');

create policy "katalogy: správca číta" on storage.objects for select to authenticated
using (bucket_id = 'katalogy' and (select interne.je_spravca()));

create policy "katalogy: správca maže len nepotrebné" on storage.objects for delete to authenticated
using (bucket_id = 'katalogy' and (select interne.je_spravca()) and name in (select interne.web_zbytocne()));

create policy "katalogy: zostavenie webu číta zverejnené" on storage.objects for select to anon
using (bucket_id = 'katalogy' and interne.web_subor_verejny(name));
