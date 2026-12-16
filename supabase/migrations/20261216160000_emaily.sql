-- ============================================================================
-- E-MAILY – potvrdenie a zrušenie návštevy zákazníkovi, oznámenia majiteľovi
-- (ZADANIE.md, kapitoly 6.1, 6.2 a 6.9)
--
-- Ako to ide: zápis rezervácie alebo dopytu → spúšťač uloží, aký e-mail má odísť,
-- a ozve sa funkcii „emaily“ (supabase/functions/emaily) → tá si čakajúce e-maily
-- prevezme, zostaví ich a odovzdá službe Resend. Keď sa to nepodarí, časovač to skúša
-- každých desať minút ešte takmer celý deň.
--
-- Zásady:
--   • Po nahratí sú e-maily VYPNUTÉ. Zapínajú sa jedným príkazom, až keď je doména overená.
--   • Keď sa e-mail nepodarí, rezervácia ani dopyt sa preto nezdrží ani nestratí.
--   • V rade sú len odkazy na rezerváciu alebo dopyt, nie údaje zákazníka. Keď sa rezervácia
--     či dopyt zmaže, zmizne aj čakajúci e-mail.
--   • Funkcii netreba žiadne heslo: kto by ju zavolal, dosiahne len to, že odíde, čo už čakalo.
--     Kľúč služby Resend je len v tajných nastaveniach Supabase, v databáze nie je.
-- ============================================================================

-- Časovač databázy. Skúšobná databáza v počítači ho nemá, tam ho zastupuje náhrada.
do $$
begin
  if exists (select 1 from pg_catalog.pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron with schema pg_catalog;
    grant usage on schema cron to postgres;
    grant all privileges on all tables in schema cron to postgres;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Tabuľky (z webu sa k nim nedostane nikto, ani prihlásený správca)
-- ---------------------------------------------------------------------------

create table interne.emaily_nastavenia (
  id boolean primary key default true check (id),
  zapnute boolean not null default false,
  -- Kde beží funkcia, ktorá e-maily odosiela.
  adresa_funkcie text not null,
  -- Adresa webu do odkazov v e-mailoch, vždy s lomkou na konci.
  web text not null check (web ~ '^https?://.+/$'),
  -- Z akej adresy e-maily odchádzajú.
  odosielatel text not null check (odosielatel ~ '^[^@[:space:]<>]+@[^@[:space:]<>]+$'),
  -- Kam chodia oznámenia a odpovede zákazníkov. Na doméne žiadna schránka nie je.
  majitel text not null check (majitel ~ '^[^@[:space:]<>]+@[^@[:space:]<>]+$')
);
insert into interne.emaily_nastavenia (adresa_funkcie, web, odosielatel, majitel) values (
  'https://cwevwbljgzxdyrvynawk.supabase.co/functions/v1/emaily',
  'https://abcdvere.com/', 'rezervacie@abcdvere.com', 'abcdvere@gmail.com');

-- E-maily, ktoré majú odísť. Po týždni sa mažú.
create table interne.emaily (
  id uuid primary key default gen_random_uuid(),
  -- Zákazníkovi: potvrdenie, zrusenie. Majiteľovi: ostatné.
  druh text not null check (druh in ('potvrdenie', 'zrusenie', 'nova', 'zrusil', 'dopyt', 'volanie')),
  rezervacia uuid references public.rezervacie (id) on delete cascade,
  dopyt uuid references public.dopyty (id) on delete cascade,
  vytvorene timestamptz not null,
  prevzate timestamptz,
  -- Odoslaný, odmietnutý (zlá adresa) alebo už bez zmyslu – ďalej sa neskúša.
  vybavene timestamptz,
  -- Prečo sa to naposledy nepodarilo, bez údajov zákazníka.
  chyba text,
  check ((rezervacia is null) <> (dopyt is null))
);
create index emaily_cakajuce on interne.emaily (vytvorene) where vybavene is null;
create index emaily_rezervacia on interne.emaily (rezervacia);
create index emaily_dopyt on interne.emaily (dopyt);

alter table interne.emaily_nastavenia enable row level security;
alter table interne.emaily enable row level security;

-- ---------------------------------------------------------------------------
-- Zápis e-mailu a ozvanie sa funkcii
-- ---------------------------------------------------------------------------

-- Odíde až po uložení rezervácie či dopytu a nikto naň nečaká.
create function interne.emaily_ozvi_sa() returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform net.http_post(
    url := (select adresa_funkcie from interne.emaily_nastavenia),
    body := '{}'::jsonb,
    timeout_milliseconds := 20000);
exception when others then
  raise warning 'E-mail čaká, funkcii sa nepodarilo ozvať: %', sqlerrm;
end $$;

create function interne.emaily_rezervacia() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not (select zapnute from interne.emaily_nastavenia) then return null; end if;
  insert into interne.emaily (druh, rezervacia, vytvorene)
  select d.druh, new.id, interne.teraz()
  from (values
    ('potvrdenie', tg_op = 'INSERT' and new.email is not null),
    ('nova', tg_op = 'INSERT'),
    ('zrusenie', tg_op = 'UPDATE' and new.email is not null and new.zaciatok > interne.teraz()),
    ('zrusil', tg_op = 'UPDATE' and new.zrusil = 'zakaznik')) d (druh, ma_odist)
  where d.ma_odist;
  if found then perform interne.emaily_ozvi_sa(); end if;
  return null;
exception when others then
  raise warning 'E-mail sa nepodarilo pripraviť: %', sqlerrm;
  return null;
end $$;

create function interne.emaily_dopyt() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not (select zapnute from interne.emaily_nastavenia) then return null; end if;
  insert into interne.emaily (druh, dopyt, vytvorene) values (new.druh, new.id, interne.teraz());
  perform interne.emaily_ozvi_sa();
  return null;
exception when others then
  raise warning 'E-mail sa nepodarilo pripraviť: %', sqlerrm;
  return null;
end $$;

-- Rezervácie, ktoré majiteľ zapísal ručne, e-mail nemajú a on o nich vie.
create trigger email_nova after insert on public.rezervacie
for each row when (new.zdroj = 'web') execute function interne.emaily_rezervacia();

create trigger email_zrusena after update on public.rezervacie
for each row when (old.stav = 'potvrdena' and new.stav = 'zrusena') execute function interne.emaily_rezervacia();

create trigger email_dopyt after insert on public.dopyty
for each row execute function interne.emaily_dopyt();

-- ---------------------------------------------------------------------------
-- Časovač: čo sa nepodarilo odoslať hneď, skúsi sa znova každých desať minút
-- ---------------------------------------------------------------------------

-- Ktoré e-maily ešte majú odísť. Po 23 hodinách sa to už neskúša: Resend si deň pamätá,
-- čo odoslal, a len dovtedy je isté, že ten istý e-mail nepríde dvakrát.
create function interne.emaily_cakaju() returns setof interne.emaily
language sql stable security definer set search_path = '' as $$
  select * from interne.emaily e
  where e.vybavene is null and e.vytvorene > interne.teraz() - interval '23 hours'
    and (e.prevzate is null or e.prevzate < interne.teraz() - interval '3 minutes')
$$;

create function interne.emaily_casovac() returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if (select zapnute from interne.emaily_nastavenia) and exists (select 1 from interne.emaily_cakaju()) then
    perform interne.emaily_ozvi_sa();
  end if;
  -- Časovač si zapisuje každé spustenie a sám po sebe neupratuje.
  delete from cron.job_run_details where start_time < now() - interval '3 days';
exception when others then
  raise warning 'Časovač e-mailov: %', sqlerrm;
end $$;

select cron.schedule('abc-emaily', '*/10 * * * *', 'select interne.emaily_casovac()');

-- ---------------------------------------------------------------------------
-- Funkcie pre odosielateľa (supabase/functions/emaily), nikto iný ich nezavolá
-- ---------------------------------------------------------------------------

-- Čakajúce e-maily aj s údajmi, ktoré v nich majú byť. Prevzatý e-mail tri minúty nedostane nikto iný.
create function public.emaily_prevezmi() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  n interne.emaily_nastavenia;
  v_emaily jsonb;
begin
  select * into n from interne.emaily_nastavenia;
  if not n.zapnute then return '{"emaily": []}'; end if;
  delete from interne.emaily where vytvorene < interne.teraz() - interval '7 days';
  -- Potvrdenie termínu, ktorý je medzitým zrušený alebo prebehol, by už len zmiatlo.
  update interne.emaily e set vybavene = interne.teraz(), chyba = 'už nemá zmysel'
  from public.rezervacie r
  where r.id = e.rezervacia and e.vybavene is null and e.druh in ('potvrdenie', 'zrusenie')
    and (r.zaciatok <= interne.teraz() or (e.druh = 'potvrdenie' and r.stav = 'zrusena'));
  with moje as (
    update interne.emaily e set prevzate = interne.teraz()
    where e.id in (
      select x.id from interne.emaily x
      where x.id in (select c.id from interne.emaily_cakaju() c)
        and x.vybavene is null and (x.prevzate is null or x.prevzate < interne.teraz() - interval '3 minutes')
      order by x.vytvorene, x.id limit 20 for update skip locked)
    returning e.*
  )
  select jsonb_agg(jsonb_build_object('id', m.id, 'druh', m.druh) || coalesce(
    (select jsonb_build_object(
        'den', (r.zaciatok at time zone 'Europe/Bratislava')::date,
        'cas', interne.cas_text((r.zaciatok at time zone 'Europe/Bratislava')::time),
        'email', r.email)
      || case m.druh
           when 'potvrdenie' then jsonb_build_object('kod', r.kod)
           when 'zrusenie' then '{}'::jsonb
           else jsonb_build_object('zaznam', r.id, 'meno', r.meno, 'telefon', r.telefon, 'zaujem', r.zaujem) end
     from public.rezervacie r where r.id = m.rezervacia),
    (select jsonb_build_object('zaznam', d.id, 'meno', d.meno, 'telefon', d.telefon, 'email', d.email,
        'mesto', d.mesto, 'montaz', d.montaz, 'poznamka', d.poznamka, 'polozky', d.polozky)
     from public.dopyty d where d.id = m.dopyt)) order by m.vytvorene, m.id)
  into v_emaily from moje m;
  return jsonb_build_object('web', n.web, 'odosielatel', n.odosielatel, 'majitel', n.majitel, 'emaily', coalesce(v_emaily, '[]'));
end $$;

-- Ako to dopadlo: [{id, vybavene, chyba}]. Nevybavené sa skúsia znova.
create function public.emaily_hotovo(p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
begin
  update interne.emaily e
  set vybavene = case when (x.v ->> 'vybavene')::boolean then interne.teraz() end, chyba = left(x.v ->> 'chyba', 200)
  from jsonb_array_elements(p -> 'vysledky') x (v)
  where e.id = (x.v ->> 'id')::uuid and e.vybavene is null;
  return jsonb_build_object('vysledok', 'ok');
end $$;

-- ---------------------------------------------------------------------------
-- Denná kontrola: pribudol počet e-mailov, ktoré viac ako hodinu nevedia odísť.
-- Keď nie je nula, GitHub pošle správu správcovi webu (scripts/denna-kontrola.mjs).
-- ---------------------------------------------------------------------------

create or replace function public.denna_kontrola() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_ok jsonb := jsonb_build_object('vysledok', 'ok', 'emaily_viaznu', (
    select count(*) from interne.emaily e
    where e.vybavene is null and e.vytvorene between interne.teraz() - interval '26 hours' and interne.teraz() - interval '1 hour'));
begin
  -- Keby to niekto volal dookola, nič sa nedeje – práca sa urobí najviac raz za hodinu.
  if exists (select 1 from public.nastavenia where posledna_kontrola > interne.teraz() - interval '1 hour') then
    return v_ok;
  end if;
  update public.nastavenia set posledna_kontrola = interne.teraz() where id;
  delete from public.rezervacie where zaciatok < interne.teraz() - interval '12 months';
  delete from public.dopyty where vytvorene < interne.teraz() - interval '24 months';
  delete from public.blokovania where den < interne.dnes() - 365;
  delete from public.mimoriadne where den < interne.dnes() - 365;
  delete from public.vynimky where do_dna < interne.dnes() - 365;
  delete from interne.pokusy where kedy < interne.teraz() - interval '48 hours';
  return v_ok;
end $$;

-- ---------------------------------------------------------------------------
-- Prístupové práva
-- ---------------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array['emaily_nastavenia', 'emaily'] loop
    execute format('revoke all on interne.%I from public, anon, authenticated, service_role', t);
  end loop;
  foreach t in array array[
    'interne.emaily_ozvi_sa()', 'interne.emaily_rezervacia()', 'interne.emaily_dopyt()', 'interne.emaily_cakaju()',
    'interne.emaily_casovac()', 'public.emaily_prevezmi()', 'public.emaily_hotovo(jsonb)'] loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', t);
  end loop;
  foreach t in array array['emaily_prevezmi()', 'emaily_hotovo(jsonb)'] loop
    execute format('grant execute on function public.%s to service_role', t);
  end loop;
end $$;
