/**
 * SKÚŠOBNÁ DATABÁZA V POČÍTAČI – skutočný Postgres (rovnaký druh, aký používa Supabase),
 * do ktorého sa nahrajú súbory zo supabase/migrations/. Na internet sa nič neposiela.
 *
 * Postgres je nainštalovaný mimo webu, v priečinku test-vystupy/pgtest:
 *   cd test-vystupy/pgtest && npm i embedded-postgres@17.12.0-beta.19 pg
 */
import { createRequire } from 'node:module';
import { readFileSync, readdirSync, rmSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const KOREN = fileURLToPath(new URL('../../', import.meta.url));
const PRIECINOK = path.join(KOREN, 'test-vystupy', 'pgtest');
const vyzaduj = createRequire(path.join(PRIECINOK, 'package.json'));
const { default: EmbeddedPostgres } = await import(pathToFileURL(path.join(PRIECINOK, 'node_modules/embedded-postgres/dist/index.js')));
const { Pool } = vyzaduj('pg');

/** To, čo v Supabase existuje vopred: roly, prihlásenie a predvolené (široké) práva. */
const AKO_SUPABASE = `
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
-- Namiesto rozšírenia pg_net: volania sa len zapíšu, na internet nič neodíde.
create schema net;
create table net.volania (id bigint generated always as identity, url text, body jsonb, headers jsonb, kedy timestamptz default now());
create table net._http_response (id bigint, status_code int, content_type text, headers jsonb, content text, timed_out bool, error_msg text, created timestamptz default now());
-- Namiesto časovača (pg_cron): úlohy sa len zapíšu, nič sa samo nespúšťa.
create schema cron;
create table cron.job (jobname text primary key, schedule text, command text);
create table cron.job_run_details (start_time timestamptz);
create function cron.schedule(text, text, text) returns bigint language sql as $$
  insert into cron.job values ($1, $2, $3) on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command returning 1::bigint $$;
-- Namiesto trezoru (Vault): kľúče sú len vymyslené.
create schema vault;
create table vault.decrypted_secrets (name text, decrypted_secret text);
create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 5000)
returns bigint language sql as $$ insert into net.volania (url, body, headers) values (url, body, headers) returning id $$;
-- Úložisko súborov (Storage): samotné súbory drží server.mjs, tu sú ich záznamy a pravidlá prístupu.
create schema storage;
create table storage.buckets (id text primary key, name text not null unique, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets (id), name text, created_at timestamptz default now(), unique (bucket_id, name));
alter table storage.objects enable row level security;
grant usage on schema storage to anon, authenticated, service_role;
grant all on storage.objects, storage.buckets to anon, authenticated, service_role;
grant usage on schema auth to anon, authenticated;
create table auth.users (id uuid primary key default gen_random_uuid(), email text unique);
create function auth.uid() returns uuid language sql stable as $$
  select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid
$$;
grant execute on function auth.uid() to anon, authenticated;
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
`;

/** Skúšky si vedia nastaviť „teraz“ (premenná abc.teraz), na ostrom webe je to vždy skutočný čas. */
const HODINY_SKUSKY = `
create or replace function interne.teraz() returns timestamptz language sql stable set search_path = '' as $$
  select coalesce(nullif(current_setting('abc.teraz', true), '')::timestamptz, now())
$$;
`;

export const SPRAVCA = '00000000-0000-4000-8000-000000000001';
export const CUDZI = '00000000-0000-4000-8000-000000000002';

export async function spustDatabazu({ port = 54329, nazov = 'data' } = {}) {
  const priecinok = path.join(PRIECINOK, nazov);
  rmSync(priecinok, { recursive: true, force: true });
  const pg = new EmbeddedPostgres({
    databaseDir: priecinok,
    user: 'postgres',
    password: 'len-skuska',
    port,
    persistent: false,
    // Kódovanie sa nastaví až pri databáze – cesta s diakritikou by inak pri zakladaní prekážala.
    initdbFlags: ['--encoding=SQL_ASCII', '--locale=C'],
    onLog: () => {},
    onError: () => {},
  });
  await pg.initialise();
  await pg.start();
  const spojenie = { host: '127.0.0.1', port, user: 'postgres', password: 'len-skuska' };
  const zaklad = new Pool({ ...spojenie, database: 'postgres', max: 1 });
  await zaklad.query("create database abc encoding 'UTF8' template template0");
  await zaklad.end();

  const pool = new Pool({ ...spojenie, database: 'abc', max: 40 });
  pool.on('error', () => {});
  await pool.query(AKO_SUPABASE);
  const migracie = path.join(KOREN, 'supabase', 'migrations');
  for (const subor of readdirSync(migracie).filter((s) => s.endsWith('.sql')).sort()) {
    await pool.query(readFileSync(path.join(migracie, subor), 'utf8'));
  }
  await pool.query(HODINY_SKUSKY);
  await pool.query('insert into auth.users (id, email) values ($1, $2), ($3, $4)', [SPRAVCA, 'spravca@skuska.test', CUDZI, 'cudzi@skuska.test']);
  await pool.query('insert into public.spravcovia (user_id) values ($1)', [SPRAVCA]);

  /** Vykoná prácu tak, ako keby prišla z internetu od daného človeka (null = neprihlásený návštevník, 'service_role' = funkcia na serveri). */
  async function ako(kto, praca, { teraz = '', ip = '203.0.113.1' } = {}) {
    const server = kto === 'service_role';
    const klient = await pool.connect();
    try {
      await klient.query('begin');
      await klient.query("select set_config('abc.teraz', $1, true), set_config('request.headers', $2, true), set_config('request.jwt.claims', $3, true)", [
        teraz,
        JSON.stringify({ 'cf-connecting-ip': ip }),
        kto && !server ? JSON.stringify({ sub: kto, role: 'authenticated' }) : '',
      ]);
      await klient.query(`set local role ${server ? 'service_role' : kto ? 'authenticated' : 'anon'}`);
      const vysledok = await praca(klient);
      await klient.query('commit');
      return vysledok;
    } catch (chyba) {
      await klient.query('rollback');
      throw chyba;
    } finally {
      klient.release();
    }
  }

  /** Zavolá funkciu zázemia, napr. rpc('rezervuj', {...}). */
  async function rpc(nazov, p, { kto = null, ...dalsie } = {}) {
    if (!/^[a-z_]+$/.test(nazov)) throw Object.assign(new Error('neznáma funkcia'), { code: '42883' });
    return ako(
      kto,
      async (k) => {
        const r = p === undefined ? await k.query(`select public.${nazov}() as v`) : await k.query(`select public.${nazov}($1::jsonb) as v`, [JSON.stringify(p)]);
        return r.rows[0].v;
      },
      dalsie,
    );
  }

  return {
    pool,
    ako,
    rpc,
    async zastav() {
      await pool.end().catch(() => {});
      await pg.stop();
      rmSync(priecinok, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
    },
  };
}
