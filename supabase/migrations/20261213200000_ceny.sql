-- ============================================================================
-- CENY NA WEBE – rozpracované zmeny, zverejnenie, história a vrátenie späť
--
-- Základ cien je v kóde webu (src/data/dvere.json, overený podľa letákov a katalógu).
-- Tu sú len úpravy, ktoré spravil majiteľ: cena, štítok, dostupnosť, skrytý dekor alebo model.
--
-- Ako to ide: zmena → návrh (zákazník ho nevidí) → „Zverejniť“ → nová očíslovaná verzia →
-- databáza zavolá GitHub → ten zostaví web s novými cenami a vymení ním starý.
--
-- Zásady:
--   • Zverejnená verzia sa už nikdy neprepíše. Vrátenie späť je nová verzia so starým obsahom.
--   • Rozpracované zmeny vidí len správca. Zverejnené ceny sú verejné, ale bez toho, kto ich zmenil.
--   • Kľúč na spustenie zostavenia je v trezore (Vault) pod názvom „github_zostavenie“.
--     Z webu ani zo správy sa k nemu nedostane nikto. Keď chýba, zmeny sa zverejnia v noci.
-- ============================================================================

-- Trezor na kľúč. Skúšobná databáza v počítači ho nemá.
do $$
begin
  if not exists (select 1 from pg_catalog.pg_namespace where nspname = 'vault')
     and exists (select 1 from pg_catalog.pg_available_extensions where name = 'supabase_vault') then
    create extension supabase_vault cascade;
  end if;
exception when others then
  raise notice 'Trezor sa nepodarilo zapnúť: %', sqlerrm;
end $$;

-- Ako správcu volať v histórii zmien.
alter table public.spravcovia add column meno text check (length(meno) between 1 and 40);
update public.spravcovia s
set meno = case when lower(u.email) = 'abcdvere@gmail.com' then 'majiteľ' else 'Stanislav' end
from auth.users u where u.id = s.user_id;

-- ---------------------------------------------------------------------------
-- Tabuľky (z webu sa k nim nedostane nikto, ani prihlásený správca – len cez funkcie)
-- ---------------------------------------------------------------------------

-- Zverejnené verzie. Úpravy = { "riadok:…": {…}, "model:…": {…} }, tvar opisuje src/lib/upravy.ts.
create table interne.web_verzie (
  cislo int primary key check (cislo > 0),
  kedy timestamptz not null,
  kto uuid references auth.users (id) on delete set null,
  popis text not null default '' check (length(popis) <= 400),
  upravy jsonb not null check (jsonb_typeof(upravy) = 'object')
);

-- Rozpracované zmeny oproti poslednej verzii. Prázdna hodnota = vrátiť na pôvodné.
create table interne.web_navrh (
  kluc text primary key,
  hodnota jsonb,
  kto uuid references auth.users (id) on delete set null,
  kedy timestamptz not null
);

-- Posledné spustenie zostavenia webu: vždy práve jeden riadok.
create table interne.web_zostavenie (
  id boolean primary key default true check (id),
  adresa text not null,
  kedy timestamptz,
  -- Číslo požiadavky v pg_net; prázdne = nepodarilo sa ani zavolať.
  poziadavka bigint,
  bez_kluca boolean not null default false
);
insert into interne.web_zostavenie (adresa)
values ('https://api.github.com/repos/eliasstanislav14-ai/abcdvere-web/actions/workflows/nasadenie.yml/dispatches');

alter table interne.web_verzie enable row level security;
alter table interne.web_navrh enable row level security;
alter table interne.web_zostavenie enable row level security;

-- ---------------------------------------------------------------------------
-- Vnútorné pomôcky
-- ---------------------------------------------------------------------------

-- Má úprava správny tvar? Či taká ponuka naozaj existuje, overí zostavenie webu.
create function interne.web_uprava_ok(p_kluc text, p jsonb) returns boolean
language plpgsql immutable set search_path = '' as $$
declare
  k text;
  v jsonb;
begin
  if p_kluc is null or p_kluc !~ '^(riadok|model):[a-z0-9-]{1,160}$' then return false; end if;
  if p is null then return true; end if;
  if jsonb_typeof(p) <> 'object' or length(p::text) > 4000 then return false; end if;
  if p_kluc like 'model:%' then return p = '{"skryty": true}'; end if;
  if p = '{}' then return false; end if;
  for k, v in select * from jsonb_each(p) loop
    case k
      when 'ceny' then
        if jsonb_typeof(v) <> 'object' or v = '{}' then return false; end if;
        -- Každá cena je dvojica [cena v katalógu, nová cena] v celých eurách.
        if exists (
          select 1 from jsonb_each(v) c
          where case
            when c.key !~ '^((ceny|falcove|bezfalcove)\.[0-9]|kridlo)$' then true
            when c.value::text !~ '^\[[1-9][0-9]{0,4}, [1-9][0-9]{1,4}\]$' then true
            else (c.value ->> 1)::int not between 20 and 20000 end) then return false; end if;
      when 'stitok' then
        if jsonb_typeof(v) <> 'boolean' then return false; end if;
      when 'dostupnost' then
        if jsonb_typeof(v) <> 'string' or length(v #>> '{}') not between 1 and 60 then return false; end if;
      when 'skryte' then
        if jsonb_typeof(v) <> 'array' or jsonb_array_length(v) not between 1 and 80 then return false; end if;
        if exists (select 1 from jsonb_array_elements(v) d where jsonb_typeof(d) <> 'string' or d #>> '{}' !~ '^[a-z0-9-]{1,60}$') then return false; end if;
      else return false;
    end case;
  end loop;
  return true;
end $$;

create function interne.web_cislo() returns int
language sql stable security definer set search_path = '' as $$
  select coalesce(max(cislo), 0) from interne.web_verzie
$$;

create function interne.web_upravy(p_cislo int) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce((select upravy from interne.web_verzie where cislo = p_cislo), '{}')
$$;

create function interne.web_navrh_vsetko() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(kluc, hodnota), '{}') from interne.web_navrh
$$;

-- Požiada GitHub o nové zostavenie webu. Nikdy nevyhodí chybu: zmeny sú už uložené a web si ich
-- zoberie najneskôr v noci (.github/workflows/denna-kontrola.yml).
create function interne.web_zostav() returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_kluc text;
  v_poziadavka bigint;
begin
  begin
    execute $q$select decrypted_secret from vault.decrypted_secrets where name = 'github_zostavenie'$q$ into v_kluc;
  exception when others then v_kluc := null;
  end;
  v_kluc := nullif(btrim(v_kluc), '');
  if v_kluc is not null then
    begin
      v_poziadavka := net.http_post(
        url := (select adresa from interne.web_zostavenie),
        body := '{"ref": "main"}'::jsonb,
        headers := jsonb_build_object(
          'Authorization', 'Bearer ' || v_kluc,
          'Accept', 'application/vnd.github+json',
          'Content-Type', 'application/json',
          'User-Agent', 'pg_net'),
        timeout_milliseconds := 20000);
    exception when others then
      raise warning 'Zostavenie webu sa nepodarilo spustiť: %', sqlerrm;
    end;
  end if;
  update interne.web_zostavenie set kedy = interne.teraz(), poziadavka = v_poziadavka, bez_kluca = v_kluc is null where id;
end $$;

-- Ako dopadlo volanie GitHubu: 'caka', 'ok', 'kluc' (chýba alebo už neplatí) alebo 'chyba'.
create function interne.web_stav_zostavenia() returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  z interne.web_zostavenie;
  v_kod int;
  v_chyba boolean;
begin
  select * into z from interne.web_zostavenie;
  if z.kedy is null then return 'ok'; end if;
  if z.bez_kluca then return 'kluc'; end if;
  if z.poziadavka is null then return 'chyba'; end if;
  execute 'select status_code, coalesce(timed_out, false) or error_msg is not null from net._http_response where id = $1'
    into v_kod, v_chyba using z.poziadavka;
  if v_chyba is null then return 'caka'; end if;
  if v_kod between 200 and 299 then return 'ok'; end if;
  if v_kod in (401, 403, 404) then return 'kluc'; end if;
  return 'chyba';
exception when others then return 'caka';
end $$;

-- ---------------------------------------------------------------------------
-- Verejná funkcia: posledná zverejnená verzia. Číta ju zostavenie webu.
-- ---------------------------------------------------------------------------

create function public.verejne_ceny() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('vysledok', 'ok', 'cislo', c.cislo, 'upravy', interne.web_upravy(c.cislo),
    'kedy', (select v.kedy from interne.web_verzie v where v.cislo = c.cislo))
  from (select interne.web_cislo() as cislo) c
$$;

-- ---------------------------------------------------------------------------
-- Funkcie správy (len prihlásený správca)
-- ---------------------------------------------------------------------------

create function public.sprava_web() returns jsonb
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
    'historia', coalesce((
      select jsonb_agg(jsonb_build_object('cislo', v.cislo, 'kedy', v.kedy, 'kto', coalesce(s.meno, 'správca'), 'popis', v.popis, 'upravy', v.upravy) order by v.cislo desc)
      from (select * from interne.web_verzie order by cislo desc limit 30) v
      left join public.spravcovia s on s.user_id = v.kto), '[]'));
end $$;

-- Uloží zmeny do návrhu: p.zmeny = [{ kluc, hodnota, predtym }]. Keď medzitým tú istú vec zmenil
-- niekto iný (predtym nesedí), neuloží sa nič a vráti sa „medzitym“.
create function public.sprava_web_uloz(p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  z jsonb;
  v_kluc text;
  v_nova jsonb;
  v_zverejnena jsonb;
  v_teraz jsonb;
begin
  perform interne.over_spravcu();
  if jsonb_typeof(p -> 'zmeny') is distinct from 'array' or jsonb_array_length(p -> 'zmeny') not between 1 and 200 then
    return jsonb_build_object('vysledok', 'neplatne');
  end if;
  -- Dvaja správcovia naraz: druhý počká, kým prvý skončí.
  perform 1 from interne.web_zostavenie for update;
  for z in select * from jsonb_array_elements(p -> 'zmeny') loop
    v_kluc := z ->> 'kluc';
    v_nova := nullif(z -> 'hodnota', 'null');
    if not interne.web_uprava_ok(v_kluc, v_nova) then
      raise exception 'NEPLATNE' using errcode = 'P0001';
    end if;
    v_zverejnena := interne.web_upravy(interne.web_cislo()) -> v_kluc;
    if exists (select 1 from interne.web_navrh where kluc = v_kluc) then
      select hodnota into v_teraz from interne.web_navrh where kluc = v_kluc;
    else
      v_teraz := v_zverejnena;
    end if;
    if v_teraz is distinct from nullif(z -> 'predtym', 'null') then
      raise exception 'MEDZITYM' using errcode = 'P0001';
    end if;
    if v_nova is not distinct from v_zverejnena then
      delete from interne.web_navrh where kluc = v_kluc;
    else
      insert into interne.web_navrh (kluc, hodnota, kto, kedy) values (v_kluc, v_nova, auth.uid(), interne.teraz())
      on conflict (kluc) do update set hodnota = excluded.hodnota, kto = excluded.kto, kedy = excluded.kedy;
    end if;
  end loop;
  if (select count(*) from interne.web_navrh) > 500 then raise exception 'NEPLATNE' using errcode = 'P0001'; end if;
  return jsonb_build_object('vysledok', 'ok');
exception when raise_exception then
  -- Vráti sa späť celé uloženie, nielen posledná vec.
  if sqlerrm = 'MEDZITYM' then return jsonb_build_object('vysledok', 'medzitym'); end if;
  if sqlerrm = 'NEPLATNE' then return jsonb_build_object('vysledok', 'neplatne'); end if;
  raise;
end $$;

-- Z návrhu spraví novú verziu. p.navrh = zmeny, ktoré si správca naozaj pozrel.
create function public.sprava_web_zverejni(p jsonb) returns jsonb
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
  insert into interne.web_verzie (cislo, kedy, kto, popis, upravy)
  values (v_cislo + 1, interne.teraz(), auth.uid(), coalesce(interne.text_pola(p, 'popis', 400), ''), v_upravy);
  delete from interne.web_navrh;
  perform interne.web_zostav();
  return jsonb_build_object('vysledok', 'ok', 'cislo', v_cislo + 1);
end $$;

-- Vráti ceny na stav staršej verzie (0 = pôvodné ceny z letákov a katalógu). Rozpracované zmeny ostanú.
create function public.sprava_web_vrat(p jsonb) returns jsonb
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
  insert into interne.web_verzie (cislo, kedy, kto, popis, upravy)
  values (v_cislo + 1, interne.teraz(), auth.uid(), coalesce(interne.text_pola(p, 'popis', 400), ''), v_upravy);
  -- Rozpracovaná zmena, ktorá by po vrátení už nič nezmenila, sa zahodí.
  delete from interne.web_navrh n where n.hodnota is not distinct from v_upravy -> n.kluc;
  perform interne.web_zostav();
  return jsonb_build_object('vysledok', 'ok', 'cislo', v_cislo + 1);
end $$;

-- „Skúsiť znova“: ešte raz požiada o zostavenie webu, nič iné nezmení.
create function public.sprava_web_znova() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform interne.over_spravcu();
  perform interne.web_zostav();
  return jsonb_build_object('vysledok', 'ok');
end $$;

-- ---------------------------------------------------------------------------
-- Prístupové práva
-- ---------------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array['web_verzie', 'web_navrh', 'web_zostavenie'] loop
    execute format('revoke all on interne.%I from public, anon, authenticated, service_role', t);
  end loop;

  foreach t in array array[
    'interne.web_uprava_ok(text, jsonb)', 'interne.web_cislo()', 'interne.web_upravy(int)', 'interne.web_navrh_vsetko()',
    'interne.web_zostav()', 'interne.web_stav_zostavenia()', 'public.verejne_ceny()', 'public.sprava_web()',
    'public.sprava_web_uloz(jsonb)', 'public.sprava_web_zverejni(jsonb)', 'public.sprava_web_vrat(jsonb)', 'public.sprava_web_znova()'] loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', t);
  end loop;

  grant execute on function public.verejne_ceny() to anon, authenticated;

  foreach t in array array['sprava_web()', 'sprava_web_uloz(jsonb)', 'sprava_web_zverejni(jsonb)', 'sprava_web_vrat(jsonb)', 'sprava_web_znova()'] loop
    execute format('grant execute on function public.%s to authenticated', t);
  end loop;
end $$;
