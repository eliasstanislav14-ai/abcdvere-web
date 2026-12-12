-- ============================================================================
-- ZÁZEMIE WEBU ABC DVERE – rezervácie, dopyty, hodiny a správa
-- (ZADANIE.md, kapitoly 6.1, 6.2, 6.8 a 6.9)
--
-- Zásady:
--   • Návštevník webu nikdy nesiaha priamo na tabuľky. Má len sedem funkcií
--     (voľné termíny, rezervácia, zobrazenie a zrušenie vlastného termínu,
--     dopyt, verejné hodiny a denná kontrola) a žiadna z nich nevráti cudzie
--     osobné údaje.
--   • Na každej tabuľke sú pravidlá prístupu (RLS): čítať a meniť smie len
--     prihlásený človek zo zoznamu správcov.
--   • Koľko návštev môže byť v jednom čase, stráži databáza pri zápise.
--   • Údaje sa samy mažú: rezervácie 12 mesiacov po termíne, dopyty
--     24 mesiacov po prijatí, odtlačky proti zneužitiu po 48 hodinách.
-- ============================================================================

create schema if not exists interne;
revoke all on schema interne from public;
grant usage on schema interne to authenticated;

-- ---------------------------------------------------------------------------
-- Tabuľky
-- ---------------------------------------------------------------------------

create table public.spravcovia (
  user_id uuid primary key references auth.users (id) on delete cascade,
  vytvorene timestamptz not null default now()
);

-- Nastavenia rezervácií: vždy práve jeden riadok.
create table public.nastavenia (
  id boolean primary key default true check (id),
  rezervacie_zapnute boolean not null default true,
  -- Keď príde nezvyčajne veľa rezervácií, databáza ich sama pozastaví.
  pozastavene timestamptz,
  obnovene timestamptz not null default now(),
  kapacita int not null default 2 check (kapacita between 1 and 5),
  dlzka_min int not null default 45 check (dlzka_min between 15 and 240),
  predstih_min int not null default 180 check (predstih_min between 0 and 10080),
  dni_dopredu int not null default 21 check (dni_dopredu between 7 and 60),
  strop_za_hodinu int not null default 10 check (strop_za_hodinu between 3 and 100),
  posledna_kontrola timestamptz
);
insert into public.nastavenia default values;

-- Bežné otváracie hodiny, 1 = pondelok … 7 = nedeľa. Prázdne časy = zatvorené.
create table public.hodiny (
  den smallint primary key check (den between 1 and 7),
  cas_od time,
  cas_do time,
  check ((cas_od is null) = (cas_do is null) and (cas_od is null or cas_od < cas_do))
);
insert into public.hodiny values
  (1, '10:00', '15:00'), (2, '9:00', '15:00'), (3, '9:00', '15:00'),
  (4, '9:00', '15:00'), (5, '9:00', '15:00'), (6, null, null), (7, null, null);

-- Dovolenka, dni okolo sviatkov, výnimočné hodiny (6.8). Pri prekrytí platí novšia.
create table public.vynimky (
  id bigint generated always as identity primary key,
  od date not null,
  do_dna date not null,
  otvorene boolean not null,
  cas_od time,
  cas_do time,
  oznam text not null default '' check (length(oznam) <= 240),
  check (od <= do_dna and do_dna - od <= 366),
  check (case when otvorene then cas_od is not null and cas_do is not null and cas_od < cas_do
              else cas_od is null and cas_do is null end)
);

-- Zablokovaný čas alebo celý deň (bez časov).
create table public.blokovania (
  id bigint generated always as identity primary key,
  den date not null,
  cas_od time,
  cas_do time,
  poznamka text not null default '' check (length(poznamka) <= 200),
  check ((cas_od is null) = (cas_do is null) and (cas_od is null or cas_od < cas_do))
);

-- Mimoriadne termíny mimo otváracích hodín.
create table public.mimoriadne (
  id bigint generated always as identity primary key,
  den date not null,
  cas_od time not null,
  cas_do time not null,
  check (cas_od < cas_do)
);

create table public.rezervacie (
  id uuid primary key default gen_random_uuid(),
  zaciatok timestamptz not null,
  dlzka_min int not null check (dlzka_min between 15 and 240),
  meno text not null check (length(meno) between 1 and 100),
  telefon text check (length(telefon) <= 30),
  telefon_cislo text,
  email text check (length(email) <= 120),
  zaujem text check (length(zaujem) <= 1000),
  zdroj text not null check (zdroj in ('web', 'rucne')),
  nad_pocet boolean not null default false,
  stav text not null default 'potvrdena' check (stav in ('potvrdena', 'zrusena')),
  zrusil text check (zrusil in ('zakaznik', 'majitel')),
  zrusene timestamptz,
  kod uuid not null unique default gen_random_uuid(),
  videne boolean not null default false,
  vytvorene timestamptz not null default now(),
  -- Zákazník z webu nikdy nemôže ísť nad nastavený počet.
  check (zdroj = 'rucne' or not nad_pocet)
);
create index rezervacie_zaciatok on public.rezervacie (zaciatok) where stav = 'potvrdena';

create table public.dopyty (
  id uuid primary key default gen_random_uuid(),
  druh text not null check (druh in ('dopyt', 'volanie')),
  polozky jsonb not null default '[]' check (jsonb_typeof(polozky) = 'array'),
  mesto text,
  montaz text,
  meno text not null,
  telefon text,
  email text,
  poznamka text,
  stranka text,
  stav text not null default 'novy' check (stav in ('novy', 'vybavujem', 'vybavene')),
  poznamka_majitela text not null default '' check (length(poznamka_majitela) <= 2000),
  videne boolean not null default false,
  vytvorene timestamptz not null default now()
);
create index dopyty_vytvorene on public.dopyty (vytvorene);

-- Odtlačky zariadení (nie samotné adresy) na obmedzenie zneužitia.
create table interne.pokusy (
  id bigint generated always as identity primary key,
  druh text not null,
  odtlacok text not null,
  kedy timestamptz not null
);
create index pokusy_hladanie on interne.pokusy (druh, odtlacok, kedy);

create table interne.sol (hodnota text not null);
insert into interne.sol values (gen_random_uuid()::text || gen_random_uuid()::text);

-- ---------------------------------------------------------------------------
-- Vnútorné pomôcky
-- ---------------------------------------------------------------------------

-- Jediné miesto, odkiaľ sa berie „teraz“ – skúšky si ho vedia nastaviť.
create function interne.teraz() returns timestamptz
language sql stable set search_path = '' as $$ select now() $$;

create function interne.dnes() returns date
language sql stable set search_path = '' as $$
  select (interne.teraz() at time zone 'Europe/Bratislava')::date
$$;

create function interne.okamih(p_den date, p_cas time) returns timestamptz
language sql immutable set search_path = '' as $$
  select (p_den + p_cas) at time zone 'Europe/Bratislava'
$$;

-- '9:00' namiesto '09:00:00' – tak ako na webe.
create function interne.cas_text(p time) returns text
language sql immutable set search_path = '' as $$ select to_char(p, 'FMHH24:MI') $$;

create function interne.je_spravca() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.spravcovia where user_id = auth.uid())
$$;

create function interne.over_spravcu() returns void
language plpgsql stable set search_path = '' as $$
begin
  if not interne.je_spravca() then
    raise exception 'NIE_SPRAVCA' using errcode = '42501';
  end if;
end $$;

-- Text z formulára: orezaný, bez riadiacich znakov, prázdny = null.
create function interne.text_pola(p jsonb, p_kluc text, p_max int) returns text
language sql immutable set search_path = '' as $$
  select nullif(btrim(left(regexp_replace(p ->> p_kluc, '[\x01-\x08\x0b-\x1f\x7f]', ' ', 'g'), p_max)), '')
$$;

-- Dátum a čas z formulára; nezmysel = null (nie chyba).
create function interne.datum_pola(p jsonb, p_kluc text) returns date
language plpgsql immutable set search_path = '' as $$
begin
  if p ->> p_kluc !~ '^\d{4}-\d{2}-\d{2}$' then return null; end if;
  return (p ->> p_kluc)::date;
exception when others then return null;
end $$;

create function interne.cas_pola(p jsonb, p_kluc text) returns time
language plpgsql immutable set search_path = '' as $$
begin
  if p ->> p_kluc !~ '^\d{1,2}:\d{2}$' then return null; end if;
  return (p ->> p_kluc)::time;
exception when others then return null;
end $$;

create function interne.uuid_pola(p jsonb, p_kluc text) returns uuid
language plpgsql immutable set search_path = '' as $$
begin
  return (p ->> p_kluc)::uuid;
exception when others then return null;
end $$;

-- '0918 729 707', '+421918729707' aj '00421…' → '+421918729707'; nezmysel = null.
create function interne.telefon_cislo(p text) returns text
language plpgsql immutable set search_path = '' as $$
declare
  c text := regexp_replace(coalesce(p, ''), '[^0-9+]', '', 'g');
begin
  if c like '+%' then c := '+' || replace(c, '+', '');
  else
    c := replace(c, '+', '');
    if c like '00%' then c := '+' || substr(c, 3);
    elsif c like '0%' then c := '+421' || substr(c, 2);
    end if;
  end if;
  if length(regexp_replace(c, '[^0-9]', '', 'g')) not between 9 and 15 then return null; end if;
  return c;
end $$;

create function interne.je_email(p text) returns boolean
language sql immutable set search_path = '' as $$
  select p ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:].]{2,}$'
$$;

create function interne.odtlacok(p text) returns text
language sql stable security definer set search_path = '' as $$
  select encode(sha256(convert_to(hodnota || p, 'UTF8')), 'hex') from interne.sol limit 1
$$;

-- Odtlačky toho, kto práve volá: sieťová adresa a náhodné číslo, ktoré si pamätá prehliadač.
create function interne.kto_vola(p_zariadenie text) returns text[]
language plpgsql stable security definer set search_path = '' as $$
declare
  h jsonb;
  ip text;
begin
  begin
    h := nullif(current_setting('request.headers', true), '')::jsonb;
  exception when others then h := null;
  end;
  ip := coalesce(h ->> 'cf-connecting-ip', btrim(split_part(h ->> 'x-forwarded-for', ',', 1)));
  return array[
    case when coalesce(ip, '') <> '' then 'siet:' || interne.odtlacok(ip) end,
    case when coalesce(p_zariadenie, '') <> '' then 'zariadenie:' || interne.odtlacok(left(p_zariadenie, 64)) end
  ];
end $$;

-- Prekročil niekto denný počet? Jednu sieť môže zdieľať viac ľudí (mobilní operátori), preto má voľnejší počet.
create function interne.prekrocil(p_druh text, p_kto text[], p_zariadenie_max int, p_siet_max int) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from unnest(p_kto) k(odtlacok)
    where k.odtlacok is not null
      and (select count(*) from interne.pokusy x
           where x.druh = p_druh and x.odtlacok = k.odtlacok
             and x.kedy > interne.teraz() - interval '24 hours')
          >= case when k.odtlacok like 'siet:%' then p_siet_max else p_zariadenie_max end
  )
$$;

create function interne.zapis_pokus(p_druh text, p_kto text[]) returns void
language sql volatile security definer set search_path = '' as $$
  insert into interne.pokusy (druh, odtlacok, kedy)
  select p_druh, k.odtlacok, interne.teraz() from unnest(p_kto) k(odtlacok) where k.odtlacok is not null
$$;

-- Skryté pole vyplnil robot, alebo bol formulár odoslaný rýchlejšie, než to stihne človek.
create function interne.je_robot(p jsonb) returns boolean
language plpgsql immutable set search_path = '' as $$
begin
  if coalesce(p ->> 'web', '') <> '' then return true; end if;
  return coalesce((p ->> 'trvanie')::numeric, 0) < 3000;
exception when others then return true;
end $$;

-- ---------------------------------------------------------------------------
-- Sviatky – rovnaký zoznam ako src/data/firma.ts (zhodu stráži skúška)
-- ---------------------------------------------------------------------------

create function interne.velkonocna_nedela(p_rok int) returns date
language plpgsql immutable set search_path = '' as $$
declare
  a int := p_rok % 19;
  b int := p_rok / 100;
  c int := p_rok % 100;
  d int; e int; f int; g int; h int; i int; k int; l int; m int; n int;
begin
  d := b / 4; e := b % 4; f := (b + 8) / 25; g := (b - f + 1) / 3;
  h := (19 * a + b - d - g + 15) % 30;
  i := c / 4; k := c % 4;
  l := (32 + 2 * e + 2 * i - h - k) % 7;
  m := (a + 11 * h + 22 * l) / 451;
  n := h + l - 7 * m + 114;
  return make_date(p_rok, n / 31, n % 31 + 1);
end $$;

create function interne.je_sviatok(p_den date) returns boolean
language sql immutable set search_path = '' as $$
  select to_char(p_den, 'MM-DD') in
      ('01-01', '01-06', '05-01', '05-08', '07-05', '08-29', '09-15', '11-01', '12-24', '12-25', '12-26')
    or p_den in (interne.velkonocna_nedela(extract(year from p_den)::int) - 2,
                 interne.velkonocna_nedela(extract(year from p_den)::int) + 1)
$$;

-- ---------------------------------------------------------------------------
-- Voľné termíny
-- ---------------------------------------------------------------------------

-- Časy, ktoré sa v daný deň vôbec ponúkajú (bez ohľadu na obsadenosť).
create function interne.casy_dna(p_den date) returns setof time
language plpgsql stable security definer set search_path = '' as $$
declare
  dlzka int := (select dlzka_min from public.nastavenia);
  v public.vynimky;
begin
  select * into v from public.vynimky x where p_den between x.od and x.do_dna order by x.id desc limit 1;
  if found and not v.otvorene then return; end if;

  return query
  with okno (zaciatok, koniec) as (
    -- výnimočné hodiny, inak bežné hodiny (okrem sviatku)
    select extract(epoch from v.cas_od)::int / 60, extract(epoch from v.cas_do)::int / 60 where v.id is not null
    union all
    select extract(epoch from h.cas_od)::int / 60, extract(epoch from h.cas_do)::int / 60
      from public.hodiny h
      where v.id is null and h.den = extract(isodow from p_den) and h.cas_od is not null
        and not interne.je_sviatok(p_den)
    union all
    select extract(epoch from m.cas_od)::int / 60, extract(epoch from m.cas_do)::int / 60
      from public.mimoriadne m where m.den = p_den
  ), termin (minuta) as (
    select distinct g.minuta from okno, generate_series(okno.zaciatok, okno.koniec - dlzka, dlzka) g(minuta)
  )
  select make_time(t.minuta / 60, t.minuta % 60, 0) from termin t
  where not exists (
    select 1 from public.blokovania b
    where b.den = p_den
      and (b.cas_od is null
           or (extract(epoch from b.cas_od) / 60 < t.minuta + dlzka and extract(epoch from b.cas_do) / 60 > t.minuta))
  )
  order by 1;
end $$;

-- Koľko dohodnutých návštev zasahuje do daného času.
create function interne.obsadenost(p_zaciatok timestamptz, p_dlzka int) returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.rezervacie r
  where r.stav = 'potvrdena'
    and r.zaciatok < p_zaciatok + make_interval(mins => p_dlzka)
    and r.zaciatok + make_interval(mins => r.dlzka_min) > p_zaciatok
$$;

-- Časy, ktoré sa dajú v daný deň rezervovať z webu.
create function interne.volne_casy(p_den date) returns setof time
language sql stable security definer set search_path = '' as $$
  select c.cas
  from public.nastavenia n, interne.casy_dna(p_den) c(cas)
  where p_den between interne.dnes() and interne.dnes() + n.dni_dopredu - 1
    and interne.okamih(p_den, c.cas) >= interne.teraz() + make_interval(mins => n.predstih_min)
    and interne.obsadenost(interne.okamih(p_den, c.cas), n.dlzka_min) < n.kapacita
$$;

-- Databáza sama nepustí viac návštev, než je nastavené – nech zapisuje ktokoľvek.
-- Spoločný zámok zaradí súbežné zápisy za seba, takže druhý už vidí prvý.
create function interne.strazca_kapacity() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.stav = 'potvrdena' and not new.nad_pocet
     and (tg_op = 'INSERT' or old.stav <> new.stav or old.zaciatok <> new.zaciatok or old.dlzka_min <> new.dlzka_min) then
    perform pg_advisory_xact_lock(729707);
    if (select count(*) from public.rezervacie r
        where r.stav = 'potvrdena' and r.id <> new.id
          and r.zaciatok < new.zaciatok + make_interval(mins => new.dlzka_min)
          and r.zaciatok + make_interval(mins => r.dlzka_min) > new.zaciatok)
       >= (select kapacita from public.nastavenia) then
      raise exception 'PLNE' using errcode = 'ABC01';
    end if;
  end if;
  return new;
end $$;

create trigger strazca_kapacity before insert or update on public.rezervacie
for each row execute function interne.strazca_kapacity();

-- ---------------------------------------------------------------------------
-- Funkcie pre návštevníka webu
-- ---------------------------------------------------------------------------

-- Bežné hodiny a výnimky – to isté, čo je aj tak napísané na webe.
create function public.verejne_hodiny() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'hodiny', (
      select jsonb_object_agg(
        (array['pondelok','utorok','streda','stvrtok','piatok','sobota','nedela'])[h.den],
        case when h.cas_od is not null
          then jsonb_build_object('od', interne.cas_text(h.cas_od), 'do', interne.cas_text(h.cas_do)) end)
      from public.hodiny h),
    'vynimky', coalesce((
      select jsonb_agg(jsonb_build_object(
        'od', v.od, 'do', v.do_dna, 'otvorene', v.otvorene, 'oznam', v.oznam,
        'hodiny', case when v.otvorene
          then jsonb_build_object('od', interne.cas_text(v.cas_od), 'do', interne.cas_text(v.cas_do)) end)
        order by v.id)
      from public.vynimky v where v.do_dna >= interne.dnes() - 1), '[]'))
$$;

-- Voľné termíny: len dni a časy, žiadne mená ani počty miest.
create function public.volne_terminy() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  n public.nastavenia;
begin
  select * into n from public.nastavenia;
  if not n.rezervacie_zapnute or n.pozastavene is not null then
    return jsonb_build_object('stav', 'vypnute');
  end if;
  return jsonb_build_object(
    'stav', 'ok',
    'dnes', interne.dnes(),
    'pocetDni', n.dni_dopredu,
    'dlzka', n.dlzka_min,
    'dni', coalesce((
      select jsonb_object_agg(d.den, d.casy)
      from (
        select g::date as den,
               (select jsonb_agg(interne.cas_text(c.cas) order by c.cas) from interne.volne_casy(g::date) c(cas)) as casy
        from generate_series(interne.dnes(), interne.dnes() + n.dni_dopredu - 1, interval '1 day') g
      ) d where d.casy is not null), '{}'));
end $$;

-- Rezervácia z webu. Vráti vysledok: ok | obsadene | vypnute | limit | neplatne.
create function public.rezervuj(p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  n public.nastavenia;
  v_den date := interne.datum_pola(p, 'den');
  v_cas time := interne.cas_pola(p, 'cas');
  v_meno text := interne.text_pola(p, 'meno', 100);
  v_telefon text := interne.text_pola(p, 'telefon', 30);
  v_cislo text := interne.telefon_cislo(v_telefon);
  v_email text := interne.text_pola(p, 'email', 120);
  v_zaujem text := interne.text_pola(p, 'zaujem', 1000);
  -- Číslo rezervácie si vymyslí prehliadač: keď vypadne spojenie a človek klikne znova, nevznikne druhá.
  v_kod uuid := coalesce(interne.uuid_pola(p, 'kod'), gen_random_uuid());
  v_kto text[];
  v_ok jsonb := jsonb_build_object('vysledok', 'ok', 'kod', v_kod, 'zaciatok', interne.okamih(v_den, v_cas));
begin
  if interne.je_robot(p) then return v_ok; end if;
  if v_den is null or v_cas is null then return jsonb_build_object('vysledok', 'neplatne', 'pole', 'cas'); end if;
  if v_meno is null then return jsonb_build_object('vysledok', 'neplatne', 'pole', 'meno'); end if;
  if v_cislo is null then return jsonb_build_object('vysledok', 'neplatne', 'pole', 'telefon'); end if;
  if v_email is not null and not interne.je_email(v_email) then
    return jsonb_build_object('vysledok', 'neplatne', 'pole', 'email');
  end if;
  if p -> 'suhlas' is distinct from 'true'::jsonb then
    return jsonb_build_object('vysledok', 'neplatne', 'pole', 'suhlas');
  end if;

  -- Od tejto chvíle ide vždy len jedna rezervácia naraz, ostatné počkajú.
  perform pg_advisory_xact_lock(729707);
  if exists (select 1 from public.rezervacie r where r.kod = v_kod and r.telefon_cislo = v_cislo and r.stav = 'potvrdena') then
    return v_ok;
  end if;
  select * into n from public.nastavenia;
  if not n.rezervacie_zapnute or n.pozastavene is not null then
    return jsonb_build_object('vysledok', 'vypnute');
  end if;

  v_kto := interne.kto_vola(p ->> 'zariadenie');
  if interne.prekrocil('rezervacia', v_kto, 3, 10)
     or (select count(*) from public.rezervacie r
         where r.zdroj = 'web' and r.telefon_cislo = v_cislo
           and r.vytvorene > interne.teraz() - interval '24 hours') >= 3 then
    return jsonb_build_object('vysledok', 'limit');
  end if;

  if not exists (select 1 from interne.volne_casy(v_den) c(cas) where c.cas = v_cas) then
    return jsonb_build_object('vysledok', 'obsadene');
  end if;

  begin
    insert into public.rezervacie (zaciatok, dlzka_min, meno, telefon, telefon_cislo, email, zaujem, zdroj, kod, vytvorene)
    values (interne.okamih(v_den, v_cas), n.dlzka_min, v_meno, v_telefon, v_cislo, v_email, v_zaujem, 'web', v_kod, interne.teraz());
  exception when sqlstate 'ABC01' then
    return jsonb_build_object('vysledok', 'obsadene');
  end;

  perform interne.zapis_pokus('rezervacia', v_kto);

  -- Nezvyčajne veľa rezervácií za hodinu = asi robot. Ďalšie sa pozastavia, kým sa majiteľ nepozrie.
  if (select count(*) from public.rezervacie r
      where r.zdroj = 'web' and r.vytvorene > greatest(interne.teraz() - interval '1 hour', n.obnovene)) >= n.strop_za_hodinu then
    update public.nastavenia set pozastavene = interne.teraz() where id;
  end if;

  return v_ok;
end $$;

-- Termín podľa kódu na zrušenie (má ho len ten, kto si ho rezervoval). Meno nevracia.
create function public.moj_termin(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  r public.rezervacie;
begin
  select * into r from public.rezervacie x where x.kod = interne.uuid_pola(p, 'kod');
  if not found then return jsonb_build_object('stav', 'nenajdene'); end if;
  return jsonb_build_object(
    'stav', case when r.stav = 'zrusena' then 'zrusena' when r.zaciatok <= interne.teraz() then 'prebehla' else 'plati' end,
    'den', (r.zaciatok at time zone 'Europe/Bratislava')::date,
    'cas', interne.cas_text((r.zaciatok at time zone 'Europe/Bratislava')::time));
end $$;

create function public.zrus_moj_termin(p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  t jsonb := public.moj_termin(p);
begin
  if t ->> 'stav' = 'plati' then
    update public.rezervacie
    set stav = 'zrusena', zrusil = 'zakaznik', zrusene = interne.teraz(), videne = false
    where kod = interne.uuid_pola(p, 'kod') and stav = 'potvrdena';
    t := t || '{"stav": "zrusena"}';
  end if;
  return t;
end $$;

-- Dopyt alebo „Zavolajte mi späť“. Vráti vysledok: ok | limit | neplatne.
create function public.posli_dopyt(p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_druh text := p ->> 'druh';
  v_meno text := interne.text_pola(p, 'meno', 100);
  v_telefon text := interne.text_pola(p, 'telefon', 30);
  v_email text := interne.text_pola(p, 'email', 120);
  v_mesto text := interne.text_pola(p, 'mesto', 100);
  v_polozky jsonb;
  v_kto text[];
begin
  if interne.je_robot(p) then return jsonb_build_object('vysledok', 'ok'); end if;

  if v_druh is null or v_druh not in ('dopyt', 'volanie') then return jsonb_build_object('vysledok', 'neplatne', 'pole', 'druh'); end if;
  if v_meno is null then return jsonb_build_object('vysledok', 'neplatne', 'pole', 'meno'); end if;
  if v_telefon is not null and interne.telefon_cislo(v_telefon) is null then
    return jsonb_build_object('vysledok', 'neplatne', 'pole', 'telefon');
  end if;
  if v_email is not null and not interne.je_email(v_email) then
    return jsonb_build_object('vysledok', 'neplatne', 'pole', 'email');
  end if;
  if v_telefon is null and (v_druh = 'volanie' or v_email is null) then
    return jsonb_build_object('vysledok', 'neplatne', 'pole', 'telefon');
  end if;
  if p -> 'suhlas' is distinct from 'true'::jsonb then
    return jsonb_build_object('vysledok', 'neplatne', 'pole', 'suhlas');
  end if;

  -- Z položiek sa berú len známe polia, nič iné sa do databázy nedostane.
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
    'druh', interne.text_pola(y.x, 'druh', 20),
    'nazov', interne.text_pola(y.x, 'nazov', 200),
    'dekor', interne.text_pola(y.x, 'dekor', 100),
    'popis', interne.text_pola(y.x, 'popis', 300),
    'pocet', interne.text_pola(y.x, 'pocet', 20),
    'sirka', interne.text_pola(y.x, 'sirka', 20),
    'otvaranie', interne.text_pola(y.x, 'otvaranie', 20),
    'poznamka', interne.text_pola(y.x, 'poznamka', 500)))), '[]')
  into v_polozky
  from (
    select x from jsonb_array_elements(case when jsonb_typeof(p -> 'polozky') = 'array' then p -> 'polozky' else '[]' end) x
    where jsonb_typeof(x) = 'object' and interne.text_pola(x, 'nazov', 200) is not null limit 30
  ) y;
  if v_druh = 'dopyt' and v_polozky = '[]' then return jsonb_build_object('vysledok', 'neplatne', 'pole', 'model'); end if;
  if v_druh = 'dopyt' and v_mesto is null then return jsonb_build_object('vysledok', 'neplatne', 'pole', 'mesto'); end if;

  -- Aj tu ide jeden za druhým, aby sa denný počet nedal obísť súbežným odoslaním.
  perform pg_advisory_xact_lock(729708);
  v_kto := interne.kto_vola(p ->> 'zariadenie');
  if interne.prekrocil('dopyt', v_kto, 10, 20)
     or (select count(*) from public.dopyty d where d.vytvorene > interne.teraz() - interval '1 hour') >= 30 then
    return jsonb_build_object('vysledok', 'limit');
  end if;

  insert into public.dopyty (druh, polozky, mesto, montaz, meno, telefon, email, poznamka, stranka, vytvorene)
  values (v_druh, v_polozky, v_mesto, interne.text_pola(p, 'montaz', 20), v_meno, v_telefon, v_email,
          interne.text_pola(p, 'poznamka', 2000), interne.text_pola(p, 'stranka', 300), interne.teraz());
  perform interne.zapis_pokus('dopyt', v_kto);
  return jsonb_build_object('vysledok', 'ok');
end $$;

-- Denná kontrola (volá ju GitHub): nenechá projekt zaspať a zmaže staré údaje.
create function public.denna_kontrola() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
begin
  -- Keby to niekto volal dookola, nič sa nedeje – práca sa urobí najviac raz za hodinu.
  if exists (select 1 from public.nastavenia where posledna_kontrola > interne.teraz() - interval '1 hour') then
    return jsonb_build_object('vysledok', 'ok');
  end if;
  update public.nastavenia set posledna_kontrola = interne.teraz() where id;
  delete from public.rezervacie where zaciatok < interne.teraz() - interval '12 months';
  delete from public.dopyty where vytvorene < interne.teraz() - interval '24 months';
  delete from public.blokovania where den < interne.dnes() - 365;
  delete from public.mimoriadne where den < interne.dnes() - 365;
  delete from public.vynimky where do_dna < interne.dnes() - 365;
  delete from interne.pokusy where kedy < interne.teraz() - interval '48 hours';
  return jsonb_build_object('vysledok', 'ok');
end $$;

-- ---------------------------------------------------------------------------
-- Funkcie správy (len prihlásený správca; bežia s jeho právami, takže platí aj RLS)
-- ---------------------------------------------------------------------------

create function public.sprava_nacitaj() returns jsonb
language plpgsql stable set search_path = '' as $$
begin
  perform interne.over_spravcu();
  return jsonb_build_object(
    'teraz', interne.teraz(),
    'nastavenia', (select to_jsonb(n) - 'id' from public.nastavenia n),
    'verejne', public.verejne_hodiny(),
    'vynimky', coalesce((select jsonb_agg(jsonb_build_object(
        'id', v.id, 'od', v.od, 'do', v.do_dna, 'otvorene', v.otvorene, 'oznam', v.oznam,
        'casOd', interne.cas_text(v.cas_od), 'casDo', interne.cas_text(v.cas_do)) order by v.od, v.id)
      from public.vynimky v where v.do_dna >= interne.dnes()), '[]'),
    'blokovania', coalesce((select jsonb_agg(jsonb_build_object(
        'id', b.id, 'den', b.den, 'od', interne.cas_text(b.cas_od), 'do', interne.cas_text(b.cas_do), 'poznamka', b.poznamka)
        order by b.den, b.cas_od nulls first)
      from public.blokovania b where b.den >= interne.dnes()), '[]'),
    'mimoriadne', coalesce((select jsonb_agg(jsonb_build_object(
        'id', m.id, 'den', m.den, 'od', interne.cas_text(m.cas_od), 'do', interne.cas_text(m.cas_do)) order by m.den, m.cas_od)
      from public.mimoriadne m where m.den >= interne.dnes()), '[]'),
    'rezervacie', coalesce((select jsonb_agg(jsonb_build_object(
        'id', r.id,
        'den', (r.zaciatok at time zone 'Europe/Bratislava')::date,
        'cas', interne.cas_text((r.zaciatok at time zone 'Europe/Bratislava')::time),
        'dlzka', r.dlzka_min, 'meno', r.meno, 'telefon', r.telefon, 'email', r.email, 'zaujem', r.zaujem,
        'zdroj', r.zdroj, 'stav', r.stav, 'zrusil', r.zrusil, 'zrusene', r.zrusene, 'videne', r.videne,
        'vytvorene', r.vytvorene) order by r.zaciatok, r.vytvorene)
      from public.rezervacie r
      where r.zaciatok >= interne.okamih(interne.dnes() - 30, '0:00')), '[]'),
    'dopyty', coalesce((select jsonb_agg(d.x order by d.vytvorene desc) from (
        select q.vytvorene, to_jsonb(q) as x from public.dopyty q order by q.vytvorene desc limit 1000) d), '[]'));
end $$;

-- Ručne pridaná rezervácia. Bez súhlasu nad počet vráti vysledok „plne“ a koľko ich už je.
create function public.sprava_pridaj_rezervaciu(p jsonb) returns jsonb
language plpgsql volatile set search_path = '' as $$
declare
  v_den date := interne.datum_pola(p, 'den');
  v_cas time := interne.cas_pola(p, 'cas');
  v_meno text := interne.text_pola(p, 'meno', 100);
  v_telefon text := interne.text_pola(p, 'telefon', 30);
  v_nad boolean := coalesce(p -> 'nadPocet' = 'true'::jsonb, false);
  n public.nastavenia;
  v_obsadene int;
begin
  perform interne.over_spravcu();
  if v_den is null or v_cas is null then return jsonb_build_object('vysledok', 'neplatne', 'pole', 'cas'); end if;
  if v_meno is null then return jsonb_build_object('vysledok', 'neplatne', 'pole', 'meno'); end if;
  if v_telefon is not null and interne.telefon_cislo(v_telefon) is null then
    return jsonb_build_object('vysledok', 'neplatne', 'pole', 'telefon');
  end if;
  perform pg_advisory_xact_lock(729707);
  select * into n from public.nastavenia;
  v_obsadene := interne.obsadenost(interne.okamih(v_den, v_cas), n.dlzka_min);
  if v_obsadene >= n.kapacita and not v_nad then
    return jsonb_build_object('vysledok', 'plne', 'obsadene', v_obsadene, 'kapacita', n.kapacita);
  end if;
  insert into public.rezervacie (zaciatok, dlzka_min, meno, telefon, telefon_cislo, zaujem, zdroj, nad_pocet, videne, vytvorene)
  values (interne.okamih(v_den, v_cas), n.dlzka_min, v_meno, v_telefon, interne.telefon_cislo(v_telefon),
          interne.text_pola(p, 'zaujem', 1000), 'rucne', v_nad, true, interne.teraz());
  return jsonb_build_object('vysledok', 'ok');
end $$;

-- Zrušenie jednej alebo viacerých rezervácií: {"id": ["…", "…"]}
create function public.sprava_zrus_rezervacie(p jsonb) returns jsonb
language plpgsql volatile set search_path = '' as $$
declare
  v_pocet int;
begin
  perform interne.over_spravcu();
  update public.rezervacie
  set stav = 'zrusena', zrusil = 'majitel', zrusene = interne.teraz(), videne = true
  where stav = 'potvrdena' and id in (select x::uuid from jsonb_array_elements_text(p -> 'id') x);
  get diagnostics v_pocet = row_count;
  return jsonb_build_object('vysledok', 'ok', 'pocet', v_pocet);
end $$;

-- Majiteľ si otvoril rezerváciu alebo dopyt – už nie je „nový, ešte ste nevideli“.
create function public.sprava_videne(p jsonb) returns jsonb
language plpgsql volatile set search_path = '' as $$
begin
  perform interne.over_spravcu();
  update public.rezervacie set videne = true where not videne and id = (p ->> 'id')::uuid;
  update public.dopyty set videne = true where not videne and id = (p ->> 'id')::uuid;
  return jsonb_build_object('vysledok', 'ok');
end $$;

create function public.sprava_blokuj(p jsonb) returns jsonb
language plpgsql volatile set search_path = '' as $$
declare
  v_den date := interne.datum_pola(p, 'den');
  v_od time := interne.cas_pola(p, 'od');
  v_do time := interne.cas_pola(p, 'do');
begin
  perform interne.over_spravcu();
  if v_den is null then return jsonb_build_object('vysledok', 'neplatne', 'pole', 'den'); end if;
  if p -> 'celyDen' = 'true'::jsonb then v_od := null; v_do := null;
  elsif v_od is null or v_do is null or v_od >= v_do then return jsonb_build_object('vysledok', 'neplatne', 'pole', 'cas');
  end if;
  insert into public.blokovania (den, cas_od, cas_do, poznamka)
  values (v_den, v_od, v_do, coalesce(interne.text_pola(p, 'poznamka', 200), ''));
  return jsonb_build_object('vysledok', 'ok');
end $$;

create function public.sprava_odblokuj(p jsonb) returns jsonb
language plpgsql volatile set search_path = '' as $$
begin
  perform interne.over_spravcu();
  delete from public.blokovania where id = (p ->> 'id')::bigint;
  return jsonb_build_object('vysledok', 'ok');
end $$;

create function public.sprava_mimoriadny(p jsonb) returns jsonb
language plpgsql volatile set search_path = '' as $$
declare
  v_den date := interne.datum_pola(p, 'den');
  v_od time := interne.cas_pola(p, 'od');
  v_do time := interne.cas_pola(p, 'do');
begin
  perform interne.over_spravcu();
  if v_den is null then return jsonb_build_object('vysledok', 'neplatne', 'pole', 'den'); end if;
  if v_od is null or v_do is null or v_od >= v_do
     or extract(epoch from v_do - v_od) / 60 < (select dlzka_min from public.nastavenia) then
    return jsonb_build_object('vysledok', 'neplatne', 'pole', 'cas');
  end if;
  insert into public.mimoriadne (den, cas_od, cas_do) values (v_den, v_od, v_do);
  return jsonb_build_object('vysledok', 'ok');
end $$;

create function public.sprava_zrus_mimoriadny(p jsonb) returns jsonb
language plpgsql volatile set search_path = '' as $$
begin
  perform interne.over_spravcu();
  delete from public.mimoriadne where id = (p ->> 'id')::bigint;
  return jsonb_build_object('vysledok', 'ok');
end $$;

-- Nastavenia rezervácií. Mení sa len to, čo prišlo.
create function public.sprava_nastav(p jsonb) returns jsonb
language plpgsql volatile set search_path = '' as $$
begin
  perform interne.over_spravcu();
  perform pg_advisory_xact_lock(729707);
  update public.nastavenia set
    kapacita = coalesce((p ->> 'kapacita')::int, kapacita),
    dlzka_min = coalesce((p ->> 'dlzka_min')::int, dlzka_min),
    predstih_min = coalesce((p ->> 'predstih_min')::int, predstih_min),
    dni_dopredu = coalesce((p ->> 'dni_dopredu')::int, dni_dopredu),
    rezervacie_zapnute = coalesce((p ->> 'rezervacie_zapnute')::boolean, rezervacie_zapnute)
  where id;
  -- Opätovné zapnutie zruší aj automatické pozastavenie.
  if p -> 'rezervacie_zapnute' = 'true'::jsonb then
    update public.nastavenia set pozastavene = null, obnovene = interne.teraz() where id;
  end if;
  return jsonb_build_object('vysledok', 'ok');
exception when check_violation or invalid_text_representation or numeric_value_out_of_range then
  return jsonb_build_object('vysledok', 'neplatne');
end $$;

-- Bežné otváracie hodiny: {"hodiny": [{"den": 1, "od": "10:00", "do": "15:00"}, {"den": 6}, …]}
create function public.sprava_hodiny(p jsonb) returns jsonb
language plpgsql volatile set search_path = '' as $$
begin
  perform interne.over_spravcu();
  update public.hodiny h set cas_od = interne.cas_pola(x, 'od'), cas_do = interne.cas_pola(x, 'do')
  from jsonb_array_elements(p -> 'hodiny') x where h.den = (x ->> 'den')::int;
  return jsonb_build_object('vysledok', 'ok');
exception when check_violation then
  return jsonb_build_object('vysledok', 'neplatne', 'pole', 'cas');
end $$;

-- Nová výnimka, alebo zmena existujúcej (keď príde id).
create function public.sprava_vynimka(p jsonb) returns jsonb
language plpgsql volatile set search_path = '' as $$
declare
  v_od date := interne.datum_pola(p, 'od');
  v_do date := coalesce(interne.datum_pola(p, 'do'), v_od);
  v_otvorene boolean := coalesce(p -> 'otvorene' = 'true'::jsonb, false);
  v_cas_od time;
  v_cas_do time;
  v_oznam text := coalesce(interne.text_pola(p, 'oznam', 240), '');
begin
  perform interne.over_spravcu();
  if v_od is null or v_do < v_od then return jsonb_build_object('vysledok', 'neplatne', 'pole', 'do'); end if;
  if v_otvorene then
    v_cas_od := interne.cas_pola(p, 'casOd');
    v_cas_do := interne.cas_pola(p, 'casDo');
  end if;
  if p ->> 'id' is null then
    insert into public.vynimky (od, do_dna, otvorene, cas_od, cas_do, oznam)
    values (v_od, v_do, v_otvorene, v_cas_od, v_cas_do, v_oznam);
  else
    update public.vynimky set od = v_od, do_dna = v_do, otvorene = v_otvorene,
      cas_od = v_cas_od, cas_do = v_cas_do, oznam = v_oznam
    where id = (p ->> 'id')::bigint;
  end if;
  return jsonb_build_object('vysledok', 'ok');
exception when check_violation then
  return jsonb_build_object('vysledok', 'neplatne', 'pole', 'cas');
end $$;

create function public.sprava_zmaz_vynimku(p jsonb) returns jsonb
language plpgsql volatile set search_path = '' as $$
begin
  perform interne.over_spravcu();
  delete from public.vynimky where id = (p ->> 'id')::bigint;
  return jsonb_build_object('vysledok', 'ok');
end $$;

-- Stav dopytu a poznámka majiteľa.
create function public.sprava_dopyt(p jsonb) returns jsonb
language plpgsql volatile set search_path = '' as $$
begin
  perform interne.over_spravcu();
  update public.dopyty set
    stav = coalesce(p ->> 'stav', stav),
    poznamka_majitela = coalesce(left(p ->> 'poznamka', 2000), poznamka_majitela),
    videne = true
  where id = (p ->> 'id')::uuid;
  return jsonb_build_object('vysledok', 'ok');
exception when check_violation then
  return jsonb_build_object('vysledok', 'neplatne');
end $$;

-- ---------------------------------------------------------------------------
-- Prístupové práva
-- ---------------------------------------------------------------------------

alter table public.spravcovia enable row level security;
alter table public.nastavenia enable row level security;
alter table public.hodiny enable row level security;
alter table public.vynimky enable row level security;
alter table public.blokovania enable row level security;
alter table public.mimoriadne enable row level security;
alter table public.rezervacie enable row level security;
alter table public.dopyty enable row level security;
alter table interne.pokusy enable row level security;
alter table interne.sol enable row level security;

do $$
declare
  t text;
  f regprocedure;
begin
  foreach t in array array['spravcovia', 'nastavenia', 'hodiny', 'vynimky', 'blokovania', 'mimoriadne', 'rezervacie', 'dopyty'] loop
    execute format('revoke all on public.%I from public, anon, authenticated', t);
  end loop;

  -- Správca: čítať a meniť všetko okrem zoznamu správcov.
  foreach t in array array['nastavenia', 'hodiny', 'vynimky', 'blokovania', 'mimoriadne', 'rezervacie', 'dopyty'] loop
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('create policy spravca on public.%I for all to authenticated using ((select interne.je_spravca())) with check ((select interne.je_spravca()))', t);
  end loop;

  -- Predvolene nesmie funkcie volať nikto; povolené sú len tie vymenované nižšie.
  for f in select p.oid::regprocedure from pg_catalog.pg_proc p
           where p.pronamespace in ('public'::regnamespace, 'interne'::regnamespace) loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;

  foreach t in array array['verejne_hodiny()', 'volne_terminy()', 'rezervuj(jsonb)', 'moj_termin(jsonb)',
                           'zrus_moj_termin(jsonb)', 'posli_dopyt(jsonb)', 'denna_kontrola()'] loop
    execute format('grant execute on function public.%s to anon, authenticated', t);
  end loop;

  for f in select p.oid::regprocedure from pg_catalog.pg_proc p
           where p.pronamespace = 'public'::regnamespace and p.proname like 'sprava\_%' loop
    execute format('grant execute on function %s to authenticated', f);
  end loop;

  foreach t in array array['teraz()', 'dnes()', 'okamih(date, time)', 'cas_text(time)', 'je_spravca()', 'over_spravcu()',
                           'text_pola(jsonb, text, int)', 'datum_pola(jsonb, text)', 'cas_pola(jsonb, text)',
                           'telefon_cislo(text)', 'obsadenost(timestamptz, int)'] loop
    execute format('grant execute on function interne.%s to authenticated', t);
  end loop;
end $$;

-- Keby sa niekedy pridala ďalšia tabuľka alebo funkcia, nebude automaticky prístupná z webu.
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
