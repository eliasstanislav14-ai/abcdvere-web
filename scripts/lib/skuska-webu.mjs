/**
 * SPOLOČNÉ PRE SKÚŠKY ZÁLOŽKY WEB (kontrola-ceny.mjs, kontrola-katalogy.mjs) – skúšobná databáza,
 * skúšobný web, prihlásená správa v prehliadači a počítanie výsledkov. Všetko beží v tomto počítači.
 */
import { chromium, webkit } from 'playwright';
import { writeFileSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { kontrolaRozlozenia } from './rozlozenie.mjs';
import { spustServer } from './server-dist.mjs';
import { SPRAVCA } from '../zazemie/databaza.mjs';
import { spustZazemie, UCET } from '../zazemie/server.mjs';
import { DIST, KOREN, zostavSoZazemim } from '../zazemie/zostav.mjs';

const CIEL = path.join(KOREN, 'test-vystupy', 'snimky');
export const POCITAC = { nazov: '1440', viewport: { width: 1440, height: 900 } };
export const TELEFON = { nazov: '390', viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };

await mkdir(CIEL, { recursive: true });
console.log('Zostavujem skúšobnú verziu webu…');
zostavSoZazemim();

const problemy = [];
let vPoriadku = 0;
let kde = '';
export function over(podmienka, popis, podrobnosti = '') {
  if (podmienka) {
    vPoriadku++;
    console.log(`  ✓ ${popis}`);
  } else {
    const detail = typeof podrobnosti === 'string' ? podrobnosti : JSON.stringify(podrobnosti);
    problemy.push(`${kde}: ${popis}${detail ? ` – ${detail}` : ''}`);
    console.log(`  ! ${popis}${detail ? ` – ${detail}` : ''}`);
  }
}
export function cast(nazov) {
  kde = nazov;
  console.log(`\n${nazov}`);
}

export const z = await spustZazemie();
const { server: webServer, adresa } = await spustServer(DIST, '/abcdvere-web/');
export const WEB = adresa;
export const SPRAVA = `${WEB}sprava/`;
export const db = async (sql, ...hodnoty) => (await z.db.pool.query(sql, hodnoty)).rows;
export const sprava = (f, p) => z.db.rpc(`sprava_web${f}`, p, { kto: SPRAVCA });
export const navrh = async () => (await sprava('')).navrh;
/** Odpoveď GitHubu na posledné volanie. */
export const github = (kod) => db('insert into net._http_response (id, status_code, timed_out) select max(id), $1, false from net.volania', kod);
/** Čo hovorí súbor verzia.json na „internete“. */
export const naInternete = (cislo) => writeFileSync(path.join(DIST, 'sprava', 'verzia.json'), JSON.stringify({ cislo, kedy: null, upravy: {} }));

export async function vycisti({ kluc = true } = {}) {
  await db('delete from interne.web_navrh');
  await db('delete from storage.objects');
  await db('delete from interne.web_verzie');
  await db('delete from net._http_response');
  await db('delete from net.volania');
  await db('delete from vault.decrypted_secrets');
  await db("update interne.web_zostavenie set kedy = null, poziadavka = null, bez_kluca = false");
  await db("update public.spravcovia set meno = 'majiteľ'");
  if (kluc) await db("insert into vault.decrypted_secrets values ('github_zostavenie', 'vymysleny-kluc')");
  Object.assign(z.stav, { vypadok: false, meskanie: 0, teraz: '', platnostS: 3600 });
  z.stav.ulozisko.subory.clear();
  Object.assign(z.stav.ulozisko, { prerus: 0, kusMs: 0, kusy: [] });
  naInternete(0);
}

/** Prihlásená správa; zbiera chyby z konzoly. */
export async function otvor(prehliadac, obrazovka, hash = '#web', moznosti = {}) {
  const { nazov, ...nastavenie } = obrazovka;
  const kontext = await prehliadac.newContext({ ...nastavenie, locale: 'sk-SK', timezoneId: 'Europe/Bratislava', ...moznosti });
  const s = await kontext.newPage();
  const chyby = [];
  s.on('console', (m) => m.type() === 'error' && chyby.push(m.text()));
  s.on('pageerror', (e) => chyby.push(e.message));
  await s.goto(SPRAVA + hash, { waitUntil: 'networkidle' });
  await s.fill('[name=email]', UCET.email);
  await s.fill('[name=heslo]', UCET.heslo);
  await s.click('.formular button');
  await s.waitForSelector('.app__nav');
  await s.waitForFunction(() => !document.querySelector('.app__obsah')?.textContent.includes('Načítavam…'));
  return { s, kontext, chyby };
}
export async function na(s, hash) {
  await s.evaluate((h) => (window.location.hash = h), hash);
  await s.waitForTimeout(250);
}
/** Snímka celej obrazovky do test-vystupy/snimky/. */
export const snimka = (s, nazov) => s.screenshot({ path: path.join(CIEL, `${nazov}.png`), fullPage: true });
export const nadpis = (s) => s.locator('h1').textContent();
export const tlacidlo = (s, text) => s.locator(`button:visible, a.tlacidlo:visible`, { hasText: text }).first();
export const cakaj = (s, text, cas = 6000) => s.getByText(text).first().waitFor({ timeout: cas }).then(() => true, () => false);
export const cisty = (text) => (text ?? '').replace(/[ \s]+/g, ' ').replaceAll('⁠', '').trim();
export const textObsahu = async (s) => cisty(await s.locator('.app__obsah').innerText());
export const pretecenie = (s) => s.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
export const bezSietovych = (chyby) => chyby.filter((c) => !/Failed to load resource|access control checks|due to access control|Load failed|net::ERR/.test(c));
/** Uloží návrh a počká, kým sa formulár prekreslí podľa uloženého. */
export async function ulozNavrh(s) {
  const stary = await s.$('.app__obsah form');
  await tlacidlo(s, 'Uložiť návrh').click();
  await s.waitForFunction((f) => !f.isConnected, stary, { timeout: 6000 });
}

/** Rozloženie, veľkosť tlačidiel a nič schované pod spodným menu. */
export async function kontrolaVzhladu(s, nazov) {
  const r = await s.evaluate(kontrolaRozlozenia, { koren: '.app__obsah' });
  over((await pretecenie(s)) <= 0 && r.length === 0, nazov, r.slice(0, 3));
  const nizke = await s.$$eval('.app__obsah :is(a, button, summary, input:not([type=checkbox], [type=radio]), select, label.volba)', (p) =>
    p.filter((e) => e.offsetParent && !e.closest('p') && e.getBoundingClientRect().height < 43.5).map((e) => e.textContent.trim() || e.type));
  over(nizke.length === 0, `${nazov}: všetko je dosť veľké na prst`, nizke.slice(0, 4));
  await s.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const schovane = await s.evaluate(() => {
    const lista = [...document.querySelectorAll('.app__nav, .cakaju')].filter((e) => getComputedStyle(e).position === 'fixed').map((e) => e.getBoundingClientRect().top);
    return document.querySelector('.app__obsah').lastElementChild.getBoundingClientRect().bottom > Math.min(...lista, Infinity);
  });
  over(!schovane, `${nazov}: spodok nie je schovaný pod menu ani pásom`);
  await s.evaluate(() => window.scrollTo(0, 0));
}

/** Spustí časti skúšky (všetky, alebo len tie z príkazového riadka), vypíše výsledok a skončí. */
export async function spustCasti(casti) {
  const chrome = await chromium.launch({ channel: 'chrome' });
  const safari = await webkit.launch();
  const vybrane = process.argv.slice(2);
  try {
    for (const [nazov, spusti] of Object.entries(casti)) {
      if (vybrane.length > 0 && !vybrane.includes(nazov)) continue;
      try {
        await spusti({ chrome, safari });
      } catch (chyba) {
        over(false, 'skúška dobehla do konca', String(chyba.stack).slice(0, 600));
      }
    }
  } finally {
    await chrome.close();
    await safari.close();
    webServer.close();
    await z.zastav();
  }
  console.log(problemy.length === 0 ? `\nVŠETKO V PORIADKU – ${vPoriadku} kontrol.` : `\n${problemy.length} PROBLÉMOV, ${vPoriadku} v poriadku:\n- ${problemy.join('\n- ')}`);
  process.exit(problemy.length === 0 ? 0 : 1);
}
