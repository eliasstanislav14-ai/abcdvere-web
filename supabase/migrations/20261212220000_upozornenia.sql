-- ============================================================================
-- UPOZORNENIA NA TELEFÓN – nová rezervácia, zrušenie zákazníkom, nový dopyt,
-- „Zavolajte mi späť“ a samočinné pozastavenie rezervácií
--
-- Ako to ide: zápis rezervácie alebo dopytu → spúšťač uloží krátku správu a ozve sa
-- funkcii „upozornenia“ (supabase/functions/upozornenia) → tá si správy prevezme,
-- zašifruje a pošle na telefóny správcov, ktorí si upozornenia zapli.
--
-- Zásady:
--   • V upozornení nikdy nie je meno, telefón ani iný údaj zákazníka.
--   • Keď sa upozornenie nepodarí, rezervácia ani dopyt sa preto nezdrží ani nestratí.
--   • Funkcii netreba žiadne heslo: kto by ju zavolal, dosiahne len to, že sa pošle,
--     čo už čakalo. Kľúče na odosielanie si vyrobí sama a sú len v databáze.
-- ============================================================================

-- Rozšírenie, ktorým sa databáza vie ozvať funkcii. Skúšobná databáza v počítači ho nemá.
do $$
begin
  if exists (select 1 from pg_catalog.pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net with schema extensions;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Tabuľky (z webu sa k nim nedostane nikto, ani prihlásený správca – len cez funkcie)
-- ---------------------------------------------------------------------------

create table interne.upozornenia_nastavenia (
  id boolean primary key default true check (id),
  -- Kde beží funkcia, ktorá upozornenia odosiela.
  adresa_funkcie text not null,
  -- Kľúče, ktorými sa odosielateľ preukazuje. Verejný dostane telefón, súkromný len funkcia.
  verejny_kluc text,
  sukromny_kluc jsonb,
  check ((verejny_kluc is null) = (sukromny_kluc is null))
);
insert into interne.upozornenia_nastavenia (adresa_funkcie)
values ('https://cwevwbljgzxdyrvynawk.supabase.co/functions/v1/upozornenia');

-- Telefóny a počítače, na ktorých si správca upozornenia zapol.
create table interne.telefony (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  adresa text not null unique,
  kluc text not null,
  tajomstvo text not null,
  -- Kedy sa správa z tohto telefónu naposledy prihlásila o upozornenia.
  naposledy timestamptz not null default now()
);
create index telefony_spravca on interne.telefony (user_id);

-- Správy, ktoré čakajú na odoslanie. Po dvoch dňoch sa mažú.
create table interne.upozornenia (
  id uuid primary key default gen_random_uuid(),
  nadpis text not null,
  text text not null,
  -- Obrazovka správy, ktorá sa má po ťuknutí otvoriť, napr. 'rezervacia/…'.
  odkaz text not null,
  -- Skúšobné upozornenie ide len na ten telefón, z ktorého si ho človek poslal.
  len_telefon uuid references interne.telefony (id) on delete cascade,
  vytvorene timestamptz not null,
  prevzate timestamptz,
  odoslane timestamptz
);

alter table interne.upozornenia_nastavenia enable row level security;
alter table interne.telefony enable row level security;
alter table interne.upozornenia enable row level security;

-- ---------------------------------------------------------------------------
-- Zápis správy a ozvanie sa funkcii
-- ---------------------------------------------------------------------------

-- Nikdy nevyhodí chybu: upozornenie je navyše, rezervácia alebo dopyt sú dôležitejšie.
create function interne.upozorni(p_nadpis text, p_text text, p_odkaz text, p_len_telefon uuid default null) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not exists (select 1 from interne.telefony t join public.spravcovia s using (user_id)) then return; end if;
  insert into interne.upozornenia (nadpis, text, odkaz, len_telefon, vytvorene)
  values (p_nadpis, p_text, p_odkaz, p_len_telefon, interne.teraz());
  -- Odíde až po uložení rezervácie či dopytu a nikto naň nečaká.
  begin
    perform net.http_post(
      url := (select adresa_funkcie from interne.upozornenia_nastavenia),
      body := '{}'::jsonb,
      timeout_milliseconds := 20000);
  exception when others then
    raise warning 'Upozornenie čaká, funkcii sa nepodarilo ozvať: %', sqlerrm;
  end;
exception when others then
  raise warning 'Upozornenie sa nepodarilo pripraviť: %', sqlerrm;
end $$;

-- '3 kusy', '5 kusov'
create function interne.sklonuj(p int, p_jedna text, p_dve text, p_pat text) returns text
language sql immutable set search_path = '' as $$
  select p || ' ' || case when p = 1 then p_jedna when p between 2 and 4 then p_dve else p_pat end
$$;

-- 'Utorok 15. 12. o 10:00'
create function interne.termin_slovom(p timestamptz) returns text
language sql stable set search_path = '' as $$
  select (array['Pondelok','Utorok','Streda','Štvrtok','Piatok','Sobota','Nedeľa'])[extract(isodow from m.kedy)::int]
         || ' ' || extract(day from m.kedy)::int || '. ' || extract(month from m.kedy)::int || '. o ' || interne.cas_text(m.kedy::time)
  from (select p at time zone 'Europe/Bratislava') m(kedy)
$$;

-- '4 položky, 8 kusov' – rovnako ako v správe webu
create function interne.rozsah_dopytu(p_polozky jsonb) returns text
language sql immutable set search_path = '' as $$
  select interne.sklonuj(count(*)::int, 'položka', 'položky', 'položiek') || ', '
         || interne.sklonuj(coalesce(sum(greatest(coalesce(substring(x ->> 'pocet' from '^\s*(\d{1,4})')::int, 1), 1)), 0)::int, 'kus', 'kusy', 'kusov')
  from jsonb_array_elements(p_polozky) x
$$;

create function interne.upozorni_rezervacia() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform interne.upozorni(
    case when tg_op = 'INSERT' then 'Nová rezervácia' else 'Zákazník zrušil návštevu' end,
    interne.termin_slovom(new.zaciatok),
    'rezervacia/' || new.id);
  return null;
exception when others then
  return null;
end $$;

create function interne.upozorni_dopyt() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.druh = 'volanie' then
    perform interne.upozorni('Zavolajte mi späť', 'Zákazník čaká na zavolanie', 'dopyt/' || new.id);
  else
    perform interne.upozorni('Nový dopyt', interne.rozsah_dopytu(new.polozky), 'dopyt/' || new.id);
  end if;
  return null;
exception when others then
  return null;
end $$;

create function interne.upozorni_pozastavene() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform interne.upozorni('Rezervácie sa samy pozastavili', 'Prišlo ich nezvyčajne veľa. Pozrite sa na ne.', 'kontrola');
  return null;
exception when others then
  return null;
end $$;

create trigger upozorni_nova after insert on public.rezervacie
for each row when (new.zdroj = 'web') execute function interne.upozorni_rezervacia();

create trigger upozorni_zrusena after update on public.rezervacie
for each row when (old.stav = 'potvrdena' and new.stav = 'zrusena' and new.zrusil = 'zakaznik') execute function interne.upozorni_rezervacia();

create trigger upozorni_dopyt after insert on public.dopyty
for each row execute function interne.upozorni_dopyt();

create trigger upozorni_pozastavene after update on public.nastavenia
for each row when (old.pozastavene is null and new.pozastavene is not null) execute function interne.upozorni_pozastavene();

-- ---------------------------------------------------------------------------
-- Funkcie správy (len prihlásený správca)
-- ---------------------------------------------------------------------------

-- Verejný kľúč pre telefón a či sú na tomto telefóne upozornenia zapnuté.
create function public.sprava_upozornenia(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform interne.over_spravcu();
  return jsonb_build_object(
    'vysledok', 'ok',
    'kluc', (select verejny_kluc from interne.upozornenia_nastavenia),
    'zapnute', exists (select 1 from interne.telefony t where t.adresa = p ->> 'adresa' and t.user_id = auth.uid()));
end $$;

create function public.sprava_zapni_upozornenia(p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_adresa text := p ->> 'adresa';
  v_kluc text := p ->> 'kluc';
  v_tajomstvo text := p ->> 'tajomstvo';
begin
  perform interne.over_spravcu();
  -- Len adresy skutočných služieb, cez ktoré telefóny a prehliadače dostávajú upozornenia.
  if v_adresa is null or length(v_adresa) > 1000
     or v_adresa !~ '^https://([a-z0-9-]+\.)+(google\.com|googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com|push\.apple\.com)/[!-~]+$'
     or v_kluc is null or v_kluc !~ '^[A-Za-z0-9_-]{87}$'
     or v_tajomstvo is null or v_tajomstvo !~ '^[A-Za-z0-9_-]{22}$' then
    return jsonb_build_object('vysledok', 'neplatne');
  end if;
  insert into interne.telefony (user_id, adresa, kluc, tajomstvo, naposledy)
  values (auth.uid(), v_adresa, v_kluc, v_tajomstvo, interne.teraz())
  on conflict (adresa) do update set user_id = excluded.user_id, kluc = excluded.kluc, tajomstvo = excluded.tajomstvo, naposledy = excluded.naposledy;
  -- Staré, dávno nepoužívané telefóny neostávajú donekonečna.
  delete from interne.telefony where id in (
    select t.id from interne.telefony t where t.user_id = auth.uid() order by t.naposledy desc, t.id offset 10);
  return jsonb_build_object('vysledok', 'ok');
end $$;

create function public.sprava_vypni_upozornenia(p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform interne.over_spravcu();
  delete from interne.telefony where adresa = p ->> 'adresa' and user_id = auth.uid();
  return jsonb_build_object('vysledok', 'ok');
end $$;

-- Skúšobné upozornenie na tento telefón.
create function public.sprava_skus_upozornenie(p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_telefon uuid;
begin
  perform interne.over_spravcu();
  select id into v_telefon from interne.telefony where adresa = p ->> 'adresa' and user_id = auth.uid();
  if v_telefon is null then return jsonb_build_object('vysledok', 'vypnute'); end if;
  perform interne.upozorni('Skúšobné upozornenie', 'Funguje to. Takto vám dá telefón vedieť o novej rezervácii.', 'upozornenia', v_telefon);
  return jsonb_build_object('vysledok', 'ok');
end $$;

-- ---------------------------------------------------------------------------
-- Funkcie pre odosielateľa (supabase/functions/upozornenia), nikto iný ich nezavolá
-- ---------------------------------------------------------------------------

-- Uloží kľúče, len ak ešte žiadne nie sú. Vymeniť sa nedajú – telefóny by prestali dostávať správy.
create function public.upozornenia_uloz_kluce(p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
begin
  update interne.upozornenia_nastavenia
  set verejny_kluc = p ->> 'verejny', sukromny_kluc = p -> 'sukromny'
  where verejny_kluc is null and length(p ->> 'verejny') = 87 and jsonb_typeof(p -> 'sukromny') = 'object';
  return jsonb_build_object('vysledok', 'ok');
end $$;

-- Kľúče, čakajúce správy a telefóny, na ktoré majú ísť. Prevzatú správu dve minúty nedostane nikto iný;
-- ak odosielateľ medzitým zlyhá, skúsi sa to znova pri najbližšom upozornení. Po 12 hodinách už nemá zmysel.
create function public.upozornenia_prevezmi() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_spravy jsonb;
begin
  if (select verejny_kluc is null from interne.upozornenia_nastavenia) then return jsonb_build_object('kluc', null); end if;
  delete from interne.upozornenia where vytvorene < interne.teraz() - interval '48 hours';
  with moje as (
    update interne.upozornenia u set prevzate = interne.teraz()
    where u.id in (
      select x.id from interne.upozornenia x
      where x.odoslane is null and x.vytvorene > interne.teraz() - interval '12 hours'
        and (x.prevzate is null or x.prevzate < interne.teraz() - interval '2 minutes')
      order by x.vytvorene limit 50 for update skip locked)
    returning u.*
  )
  select jsonb_agg(jsonb_build_object(
    'id', m.id, 'nadpis', m.nadpis, 'text', m.text, 'odkaz', m.odkaz, 'kedy', m.vytvorene,
    'telefony', coalesce((
      select jsonb_agg(jsonb_build_object('id', t.id, 'adresa', t.adresa, 'kluc', t.kluc, 'tajomstvo', t.tajomstvo))
      from interne.telefony t join public.spravcovia s using (user_id)
      where m.len_telefon is null or m.len_telefon = t.id), '[]')) order by m.vytvorene)
  into v_spravy from moje m;
  return (select jsonb_build_object('kluc', n.verejny_kluc, 'sukromny', n.sukromny_kluc, 'spravy', coalesce(v_spravy, '[]'))
          from interne.upozornenia_nastavenia n);
end $$;

-- Čo sa podarilo odoslať a ktoré telefóny už neexistujú.
create function public.upozornenia_hotovo(p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
begin
  update interne.upozornenia set odoslane = interne.teraz()
  where id in (select x::uuid from jsonb_array_elements_text(coalesce(p -> 'odoslane', '[]')) x);
  delete from interne.telefony
  where id in (select x::uuid from jsonb_array_elements_text(coalesce(p -> 'neplatne', '[]')) x);
  return jsonb_build_object('vysledok', 'ok');
end $$;

-- ---------------------------------------------------------------------------
-- Prístupové práva
-- ---------------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array['upozornenia_nastavenia', 'telefony', 'upozornenia'] loop
    execute format('revoke all on interne.%I from public, anon, authenticated, service_role', t);
  end loop;

  foreach t in array array[
    'interne.upozorni(text, text, text, uuid)', 'interne.sklonuj(int, text, text, text)', 'interne.termin_slovom(timestamptz)',
    'interne.rozsah_dopytu(jsonb)', 'interne.upozorni_rezervacia()', 'interne.upozorni_dopyt()', 'interne.upozorni_pozastavene()',
    'public.sprava_upozornenia(jsonb)', 'public.sprava_zapni_upozornenia(jsonb)', 'public.sprava_vypni_upozornenia(jsonb)',
    'public.sprava_skus_upozornenie(jsonb)', 'public.upozornenia_uloz_kluce(jsonb)', 'public.upozornenia_prevezmi()',
    'public.upozornenia_hotovo(jsonb)'] loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', t);
  end loop;

  foreach t in array array['sprava_upozornenia(jsonb)', 'sprava_zapni_upozornenia(jsonb)', 'sprava_vypni_upozornenia(jsonb)',
                           'sprava_skus_upozornenie(jsonb)'] loop
    execute format('grant execute on function public.%s to authenticated', t);
  end loop;

  foreach t in array array['upozornenia_uloz_kluce(jsonb)', 'upozornenia_prevezmi()', 'upozornenia_hotovo(jsonb)'] loop
    execute format('grant execute on function public.%s to service_role', t);
  end loop;
end $$;
