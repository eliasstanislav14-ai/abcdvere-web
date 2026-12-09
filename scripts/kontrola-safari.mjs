/**
 * KONTROLA V SAFARI (jadro WebKit) NA TELEFÓNE
 *
 * Bežná kontrola (`npm run snimky-podstranky`) beží v Chrome. iPhone má vždy jadro
 * Safari (WebKit) – aj Chrome na iPhone. Niektoré chyby rozloženia sa ukážu len tam,
 * preto táto kontrola otvorí všetky stránky v jadre WebKit na šírkach telefónu
 * 375, 390 a 430 px a na každej overí:
 *   • nič sa neprekrýva (texty, tlačidlá, obrázky) a nič nevyteká z karty,
 *   • nič nepretŕča za okraj obrazovky,
 *   • žiadne chyby v konzole a žiadne nenačítané súbory.
 * Prejde aj otvorené okná: panel filtrov, dopytový formulár (aj s chybovými
 * hláseniami) a veľký náhľad fotky v galérii. Nič sa pritom neodosiela.
 *
 * Výstup: snímky `safari-*.png` a `sprava-safari.txt` v `test-vystupy/snimky/`.
 *
 * Prvé spustenie na novom počítači:  npx playwright install webkit
 * Spustenie:  npm run build && npm run kontrola-safari
 *             npm run kontrola-safari -- https://…/abcdvere-web/   (nasadený web)
 *             LEN=katalogy npm run kontrola-safari                 (len jedna stránka)
 */
import { webkit } from 'playwright';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { kontrolaFokusu, kontrolaRozlozenia } from './lib/rozlozenie.mjs';
import { spustServer } from './lib/server-dist.mjs';

const KOREN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(KOREN, 'dist');
const CIEL = path.join(KOREN, 'test-vystupy', 'snimky');
const ZAKLAD = '/abcdvere-web/';
const VZDIALENA = process.argv[2];
const PREDPONA = process.env.PREDPONA ?? 'safari';

/** Šírky bežných iPhonov: SE / mini, 12 – 16, Plus / Pro Max. */
const TELEFONY = [
  { nazov: '375', width: 375, height: 667 },
  { nazov: '390', width: 390, height: 844 },
  { nazov: '430', width: 430, height: 932 },
];

const cakaj = (ms) => new Promise((hotovo) => setTimeout(hotovo, ms));
const problemy = [];
const hotove = [];
function over(podmienka, popis, podrobnosti = '') {
  if (podmienka) {
    hotove.push(popis);
    console.log(`  ✓ ${popis}`);
  } else {
    const text = `${popis}${podrobnosti ? ` – ${podrobnosti}` : ''}`;
    problemy.push(text);
    console.log(`  ! ${text}`);
  }
}

let prehliadac;
let ADRESA;

async function novaStranka(telefon, cesta) {
  const kontext = await prehliadac.newContext({
    viewport: { width: telefon.width, height: telefon.height },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    locale: 'sk-SK',
    timezoneId: 'Europe/Bratislava',
  });
  const stranka = await kontext.newPage();
  stranka.setDefaultTimeout(20_000);
  const kde = `${cesta || '/'} ${telefon.nazov}`;
  stranka.on('console', (sprava) => {
    if (sprava.type() === 'error') over(false, `konzola (${kde})`, sprava.text());
  });
  stranka.on('pageerror', (chyba) => over(false, `chyba skriptu (${kde})`, chyba.message));
  stranka.on('response', (odpoved) => {
    if (odpoved.status() >= 400) over(false, `odpoveď ${odpoved.status()} (${kde})`, odpoved.url());
  });
  await stranka.goto(ADRESA + cesta, { waitUntil: 'networkidle', timeout: 60_000 });
  return { stranka, kontext, kde };
}

/** Prejde stránku odhora dole, aby sa načítali aj obrázky „až pri posúvaní“, a vráti sa hore. */
async function prejdiStranku(stranka) {
  await stranka.evaluate(async () => {
    const pockaj = (ms) => new Promise((hotovo) => setTimeout(hotovo, ms));
    const krok = window.innerHeight * 0.9;
    for (let y = 0; y < document.documentElement.scrollHeight; y += krok) {
      window.scrollTo({ top: y, behavior: 'instant' });
      await pockaj(100);
      for (let pokus = 0; pokus < 40; pokus += 1) {
        const cakaju = [...document.querySelectorAll('img')].some((img) => {
          const r = img.getBoundingClientRect();
          return r.width > 0 && r.bottom > 0 && r.top < window.innerHeight && !(img.complete && img.naturalWidth > 0);
        });
        if (!cakaju) break;
        await pockaj(100);
      }
    }
    for (const pas of document.querySelectorAll('*')) if (pas.scrollLeft > 0) pas.scrollTo({ left: 0, behavior: 'instant' });
    window.scrollTo({ top: 0, behavior: 'instant' });
  });
  await stranka.waitForLoadState('networkidle').catch(() => {});
  await cakaj(300);
}

async function skontroluj(stranka, kde, koren = null) {
  if (!koren) await stranka.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  const vysledok = await stranka.evaluate(kontrolaRozlozenia, { koren, najviac: 15 });
  over(vysledok.length === 0, `${kde}: nič sa neprekrýva, nevyteká z karty ani nepretŕča`, vysledok.join('\n      '));
}

/**
 * Snímka stránky. Obrázok nesmie byť vyšší ako 32 767 bodov – dlhá hlavná stránka
 * na telefóne (3 body na 1 px) sa preto fotí v jednoduchej hustote.
 */
async function snimka(stranka, nazov, cela = true) {
  const moznosti = { path: path.join(CIEL, `${PREDPONA}-${nazov}.png`), fullPage: cela };
  if (cela) {
    const { vyska, hustota } = await stranka.evaluate(() => ({ vyska: document.documentElement.scrollHeight, hustota: window.devicePixelRatio }));
    if (vyska * hustota > 32000) moznosti.scale = 'css';
  }
  return stranka.screenshot(moznosti);
}

// ---------------------------------------------------------------------------

async function hlavna(telefon) {
  const { stranka, kontext, kde } = await novaStranka(telefon, '');
  await prejdiStranku(stranka);
  await skontroluj(stranka, kde);
  await snimka(stranka, `hlavna-${telefon.nazov}`);
  await kontext.close();
}

async function skladom(telefon) {
  const { stranka, kontext, kde } = await novaStranka(telefon, 'skladom/');
  await prejdiStranku(stranka);
  await skontroluj(stranka, kde);
  await snimka(stranka, `skladom-${telefon.nazov}`, false);

  // Panel filtrov.
  await stranka.click('[data-otvor-filtre]');
  await stranka.waitForSelector('[data-panel][open]');
  await cakaj(400);
  await skontroluj(stranka, `${kde} – panel filtrov`, 'dialog[open]');
  await snimka(stranka, `skladom-filtre-${telefon.nazov}`, false);
  await stranka.click('[data-panel] [data-hodnota="skladom"]');
  await cakaj(200);
  await skontroluj(stranka, `${kde} – panel filtrov so zvoleným filtrom`, 'dialog[open]');
  await stranka.keyboard.press('Escape');
  await cakaj(300);
  await skontroluj(stranka, `${kde} – výsledky s filtrom`);

  // Prepnutie dekoru na prvej karte, ktorá ho má.
  const vzorka = stranka.locator('[data-karta] [data-vzorka="1"]').first();
  if (await vzorka.count()) {
    await vzorka.scrollIntoViewIfNeeded();
    await vzorka.click();
    await cakaj(700);
    await skontroluj(stranka, `${kde} – po prepnutí dekoru`);
  }
  await kontext.close();
}

async function formular(telefon) {
  const { stranka, kontext, kde } = await novaStranka(telefon, 'skladom/');
  const zaujem = stranka.locator('[data-karta] [data-zaujem]').first();
  await zaujem.scrollIntoViewIfNeeded();
  await zaujem.click();
  await stranka.waitForSelector('[data-dopyt-okno][open]');
  await cakaj(400);
  await skontroluj(stranka, `${kde} – okno s dopytom`, 'dialog[open]');
  await snimka(stranka, `formular-${telefon.nazov}`, false);
  // Odoslanie prázdneho formulára ukáže chybové hlásenia (nič sa neodošle).
  await stranka.locator('[data-dopyt-okno] [name="model"]').fill('');
  await stranka.click('[data-dopyt-okno] [data-dopyt-odoslat]');
  await cakaj(300);
  const chyb = await stranka.locator('[data-dopyt-okno] [data-chyba]:not([hidden])').count();
  over(chyb > 0, `${kde} – formulár ukáže chybové hlásenia pri prázdnych poliach (${chyb})`);
  const fokus = await stranka.evaluate(kontrolaFokusu);
  over(fokus === '', `${kde} – kurzor skočí na prvé chybné pole a jeho nadpis vidno`, fokus);
  await skontroluj(stranka, `${kde} – formulár s chybovými hláseniami`, 'dialog[open]');
  await snimka(stranka, `formular-chyby-${telefon.nazov}`, false);
  await kontext.close();
}

async function katalogy(telefon) {
  const { stranka, kontext, kde } = await novaStranka(telefon, 'katalogy/');
  await prejdiStranku(stranka);
  await skontroluj(stranka, kde);
  await snimka(stranka, `katalogy-${telefon.nazov}`);
  await kontext.close();
}

async function realizacie(telefon) {
  const { stranka, kontext, kde } = await novaStranka(telefon, 'realizacie/');
  await prejdiStranku(stranka);
  await skontroluj(stranka, kde);
  await snimka(stranka, `realizacie-${telefon.nazov}`);
  await stranka.locator('.galeria__fotka').first().click();
  await stranka.waitForSelector('[data-nahlad][open]');
  await cakaj(800);
  await skontroluj(stranka, `${kde} – veľký náhľad fotky`, 'dialog[open]');
  await snimka(stranka, `realizacie-nahlad-${telefon.nazov}`, false);
  await kontext.close();
}

// ---------------------------------------------------------------------------

await mkdir(CIEL, { recursive: true });
let server;
if (VZDIALENA) {
  ADRESA = VZDIALENA.replace(/\/?$/, '/');
} else {
  if (!existsSync(path.join(DIST, 'katalogy', 'index.html'))) {
    console.error('Chýba zostavený web – najprv spustite „npm run build“.');
    process.exit(1);
  }
  ({ server, adresa: ADRESA } = await spustServer(DIST, ZAKLAD));
}
console.log(`Adresa: ${ADRESA}`);

try {
  prehliadac = await webkit.launch();
} catch (chyba) {
  console.error(`Jadro Safari (WebKit) sa nespustilo. Nainštalujte ho príkazom „npx playwright install webkit“.\n${chyba.message}`);
  process.exit(2);
}
const limit = setTimeout(async () => {
  console.log('\nSKRIPT UKONČENÝ: prekročený časový limit 15 minút');
  await prehliadac.close();
  process.exit(3);
}, 15 * 60_000);
limit.unref();

const LEN = process.env.LEN?.split(',');
const kroky = { hlavna, skladom, formular, katalogy, realizacie };
try {
  for (const telefon of TELEFONY) {
    console.log(`\nŠírka ${telefon.nazov} px`);
    for (const [nazov, krok] of Object.entries(kroky)) {
      if (LEN && !LEN.includes(nazov)) continue;
      try {
        await krok(telefon);
      } catch (chyba) {
        over(false, `kontrola „${nazov}“ (${telefon.nazov} px) spadla`, chyba?.message?.split('\n')[0] ?? String(chyba));
      }
    }
  }
} finally {
  await prehliadac.close();
  server?.close();
}

const sprava = [
  `Kontrola v Safari (WebKit) – ${new Date().toLocaleString('sk-SK')}`,
  `Adresa: ${ADRESA}`,
  `Šírky: ${TELEFONY.map((t) => `${t.width} px`).join(', ')}`,
  '',
  `V poriadku: ${hotove.length}`,
  ...hotove.map((riadok) => `  ✓ ${riadok}`),
  '',
  `Problémy: ${problemy.length}`,
  ...problemy.map((riadok) => `  ! ${riadok}`),
  '',
].join('\n');
await writeFile(path.join(CIEL, `sprava-${PREDPONA}.txt`), sprava, 'utf8');
console.log(`\nV poriadku: ${hotove.length}, problémy: ${problemy.length}`);
console.log(`Snímky a správa: ${path.relative(KOREN, CIEL)}`);
process.exit(problemy.length === 0 ? 0 : 1);
