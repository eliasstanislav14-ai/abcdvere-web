/**
 * SNÍMKY OBRAZOVKY A KONTROLA ÚVODU
 *
 * Otvorí web v prehliadači Chrome „na pozadí“ (bez okna, s prázdnym dočasným
 * profilom – vašich účtov sa nedotkne), odfotí úvod v rôznych veľkostiach
 * obrazovky a skontroluje to, čo sa má pred odovzdaním etapy overiť:
 * či sa úvod zmestí na obrazovku, či nič nepretŕča do strany, ovládanie
 * klávesnicou, vypnuté animácie a chyby v konzole.
 *
 * Výstup ide do `test-vystupy/snimky/` (nezverejňuje sa).
 *
 * Spustenie:
 *   node scripts/snimky.mjs                          proti miestnemu náhľadu
 *   node scripts/snimky.mjs https://…/abcdvere-web/  proti nasadenému webu
 */
import puppeteer from 'puppeteer-core';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KOREN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ADRESA = process.argv[2] ?? 'http://localhost:4321/abcdvere-web/';
const PREDPONA = process.argv[3] ?? '';
const CIEL = path.join(KOREN, 'test-vystupy', 'snimky');

const PREHLIADACE = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
];

/** Veľkosti zo zadania: počítač, dva telefóny a tablet. */
const OBRAZOVKY = [
  { nazov: '1440x900', width: 1440, height: 900, deviceScaleFactor: 1, isMobile: false },
  { nazov: '390x844', width: 390, height: 844, deviceScaleFactor: 2, isMobile: true },
  { nazov: '360x640', width: 360, height: 640, deviceScaleFactor: 2, isMobile: true },
  { nazov: '768x1024', width: 768, height: 1024, deviceScaleFactor: 1, isMobile: true },
  { nazov: '1366x768', width: 1366, height: 768, deviceScaleFactor: 1, isMobile: false },
  { nazov: '1024x768', width: 1024, height: 768, deviceScaleFactor: 1, isMobile: false },
  { nazov: '1920x1080', width: 1920, height: 1080, deviceScaleFactor: 1, isMobile: false },
];

const cakaj = (ms) => new Promise((hotovo) => setTimeout(hotovo, ms));
const subor = (nazov) => path.join(CIEL, `${PREDPONA}${nazov}.png`);

const program = PREHLIADACE.find((cesta) => existsSync(cesta));
if (!program) {
  console.error('Nenašiel som Chrome ani Edge.');
  process.exit(1);
}

await mkdir(CIEL, { recursive: true });
const profil = await mkdtemp(path.join(os.tmpdir(), 'abc-snimky-'));
const prehliadac = await puppeteer.launch({
  executablePath: program,
  headless: true,
  userDataDir: profil,
  args: ['--no-first-run', '--no-default-browser-check', '--hide-scrollbars'],
});

const problemy = [];
const zaznam = (text) => {
  problemy.push(text);
  console.log(`  ! ${text}`);
};

async function novaStranka(obrazovka, { bezPohybu = false } = {}) {
  const stranka = await prehliadac.newPage();
  await stranka.setViewport({ ...obrazovka, hasTouch: obrazovka.isMobile });
  if (bezPohybu) {
    await stranka.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  }
  stranka.on('console', (sprava) => {
    if (sprava.type() === 'error') zaznam(`konzola (${obrazovka.nazov}): ${sprava.text()}`);
  });
  stranka.on('pageerror', (chyba) => zaznam(`chyba skriptu (${obrazovka.nazov}): ${chyba.message}`));
  stranka.on('requestfailed', (poziadavka) =>
    zaznam(`nenačítané (${obrazovka.nazov}): ${poziadavka.url()}`),
  );
  stranka.on('response', (odpoved) => {
    if (odpoved.status() >= 400) zaznam(`odpoveď ${odpoved.status()} (${obrazovka.nazov}): ${odpoved.url()}`);
  });
  await stranka.goto(ADRESA, { waitUntil: 'networkidle0' });
  await stranka.evaluate(() => document.fonts.ready);
  await cakaj(1500); // úvodná sekvencia dverí trvá 1,2 s
  return stranka;
}

/** Zmeria to, čo má platiť na každej šírke. */
function meraj(stranka) {
  return stranka.evaluate(() => {
    const obdlznik = (selektor) => document.querySelector(selektor)?.getBoundingClientRect();
    const uvod = obdlznik('.uvod');
    const dvere = [...document.querySelectorAll('[data-dvere]')].map((prvok) => {
      const o = prvok.getBoundingClientRect();
      const napis = prvok.querySelector('.dvere__stitok').getBoundingClientRect();
      const klucka = prvok.querySelector('.dvere__klucka').getBoundingClientRect();
      const kridlo = prvok.querySelector('.dvere__kridlo');
      return {
        // Pomer strán samotného krídla (šírka k výške); skutočné dvere majú asi 0,40.
        pomerKridla: Math.round((kridlo.offsetWidth / kridlo.offsetHeight) * 100) / 100,
        dlzkaNapisu: Math.round(napis.height),
        vyskaKridla: kridlo.offsetHeight,
        text: prvok.textContent.trim(),
        x: Math.round(o.left),
        y: Math.round(o.top),
        sirka: Math.round(o.width),
        vyska: Math.round(o.height),
        pismo: parseFloat(getComputedStyle(prvok.querySelector('.dvere__napis')).fontSize),
        napisVoDverach: napis.top >= o.top + 2 && napis.bottom <= o.bottom - 2,
        napisMimoKlucky: napis.right <= klucka.left,
      };
    });
    const telefon = obdlznik('.telefon');
    return {
      okno: { sirka: window.innerWidth, vyska: window.innerHeight },
      sirkaStranky: document.documentElement.scrollWidth,
      koniecUvodu: Math.round(uvod.bottom),
      nadpis: {
        pismo: parseFloat(getComputedStyle(document.querySelector('h1')).fontSize),
        riadky: Math.round(
          document.querySelector('h1').getBoundingClientRect().height /
            parseFloat(getComputedStyle(document.querySelector('h1')).lineHeight),
        ),
        rodina: getComputedStyle(document.querySelector('h1')).fontFamily.split(',')[0],
      },
      pismoNacitane: document.fonts.check('850 40px "Archivo Variable"'),
      telefonViditelny: telefon.width > 0 && telefon.top >= 0 && telefon.bottom <= window.innerHeight,
      stav: document.querySelector('[data-stav]').textContent.replace(/\s+/g, ' ').trim(),
      dvere,
    };
  });
}

// --- 1. Snímky a merania na všetkých šírkach --------------------------------
for (const obrazovka of OBRAZOVKY) {
  console.log(`\n${obrazovka.nazov}`);
  const stranka = await novaStranka(obrazovka);
  await stranka.screenshot({ path: subor(`uvod-${obrazovka.nazov}`) });
  await stranka.screenshot({ path: subor(`cela-${obrazovka.nazov}`), fullPage: true });

  const m = await meraj(stranka);
  console.log(
    `  úvod končí vo výške ${m.koniecUvodu} z ${m.okno.vyska} px · nadpis ${m.nadpis.pismo} px, ${m.nadpis.riadky} riadky · stav: „${m.stav}“`,
  );
  console.log(
    `  dvere ${m.dvere[0].sirka}×${m.dvere[0].vyska} · krídlo šírka k výške ${m.dvere[0].pomerKridla} · písmo na dverách ${m.dvere.map((d) => Math.round(d.pismo * 10) / 10).join('/')} px · nápisy ${m.dvere.map((d) => d.dlzkaNapisu).join('/')} px v krídle ${m.dvere[0].vyskaKridla} px`,
  );
  if (new Set(m.dvere.map((d) => `${d.sirka}×${d.vyska}`)).size !== 1) zaznam(`${obrazovka.nazov}: dvere nie sú rovnako veľké`);
  if (m.sirkaStranky > m.okno.sirka) zaznam(`${obrazovka.nazov}: stránka pretŕča do strany (${m.sirkaStranky} px)`);
  if (m.koniecUvodu > m.okno.vyska) zaznam(`${obrazovka.nazov}: úvod sa nezmestí na obrazovku`);
  if (!m.pismoNacitane) zaznam(`${obrazovka.nazov}: písmo Archivo sa nenačítalo`);
  if (!m.telefonViditelny) zaznam(`${obrazovka.nazov}: telefón nie je viditeľný`);
  if (new Set(m.dvere.map((d) => d.y)).size !== 1) zaznam(`${obrazovka.nazov}: dvere nie sú v jednom rade`);
  for (const d of m.dvere) {
    if (!d.napisVoDverach) zaznam(`${obrazovka.nazov}: nápis „${d.text}“ sa nezmestí do dverí`);
    if (!d.napisMimoKlucky) zaznam(`${obrazovka.nazov}: nápis „${d.text}“ zasahuje do kľučky`);
    if (d.pismo < 16) zaznam(`${obrazovka.nazov}: nápis „${d.text}“ je menší ako 16 px`);
  }
  await stranka.close();
}

// --- 2. Počítač: ukázanie myšou, klávesnica, klik ----------------------------
{
  console.log('\nPočítač – myš, klávesnica, klik');
  const stranka = await novaStranka(OBRAZOVKY[0]);
  const druhe = (await stranka.$$('[data-dvere]'))[1];
  await druhe.hover();
  await cakaj(600);
  await stranka.screenshot({ path: subor('pocitac-mys-na-dverach') });

  // Poradie pri ovládaní klávesnicou (Tab).
  await stranka.mouse.move(5, 5);
  const poradie = [];
  for (let i = 0; i < 14; i++) {
    await stranka.keyboard.press('Tab');
    poradie.push(
      await stranka.evaluate(() => {
        const p = document.activeElement;
        const o = p.getBoundingClientRect();
        const styl = getComputedStyle(p);
        return {
          nazov: (p.getAttribute('aria-label') || p.textContent).replace(/\s+/g, ' ').trim(),
          viditelne: o.width > 0 && o.height > 0,
          obrys: styl.outlineStyle !== 'none' && parseFloat(styl.outlineWidth) >= 2,
          dvere: p.matches('[data-dvere]'),
        };
      }),
    );
    if (poradie.at(-1).dvere && poradie.filter((p) => p.dvere).length === 1) {
      await cakaj(600);
      await stranka.screenshot({ path: subor('pocitac-klavesnica-na-dverach') });
    }
  }
  console.log(`  poradie klávesom Tab: ${poradie.map((p) => p.nazov).join(' → ')}`);
  for (const p of poradie) {
    if (!p.viditelne) zaznam(`klávesnica: „${p.nazov}“ dostane fokus, ale nie je vidieť`);
    if (!p.obrys) zaznam(`klávesnica: „${p.nazov}“ nemá viditeľný obrys fokusu`);
  }
  if (poradie.filter((p) => p.dvere).length !== 4) zaznam('klávesnica: nedostal som sa na všetky štyri dvere');

  // Enter na dverách: krídlo sa otvorí a stránka prejde na cieľ.
  await stranka.evaluate(() => document.querySelectorAll('[data-dvere]')[1].focus());
  await stranka.keyboard.press('Enter');
  await cakaj(330);
  await stranka.screenshot({ path: subor('pocitac-dvere-sa-otvaraju') });
  await cakaj(1500);
  const poKliku = await stranka.evaluate(() => ({ posun: window.scrollY, kotva: window.location.hash }));
  console.log(`  po stlačení Enter: adresa ${poKliku.kotva || '(bez zmeny)'}, stránka sa posunula o ${Math.round(poKliku.posun)} px`);
  if (poKliku.kotva !== '#skladom') zaznam('klik na dvere: adresa sa nezmenila na cieľ');
  await stranka.close();
}

// --- 3. Vypnuté animácie ------------------------------------------------------
{
  console.log('\nVypnuté animácie (prefers-reduced-motion)');
  const stranka = await novaStranka(OBRAZOVKY[0], { bezPohybu: true });
  const druhe = (await stranka.$$('[data-dvere]'))[1];
  await druhe.hover();
  await cakaj(200);
  const pohyb = await stranka.evaluate(() =>
    [...document.querySelectorAll('.dvere__kridlo')].map((kridlo) => {
      const styl = getComputedStyle(kridlo);
      return { transform: styl.transform, animacia: styl.animationName };
    }),
  );
  await stranka.screenshot({ path: subor('pocitac-bez-pohybu') });
  const bezRotacie = pohyb.every((p) => p.transform === 'none' && p.animacia === 'none');
  console.log(`  krídla sa neotáčajú: ${bezRotacie ? 'áno' : 'NIE'}`);
  if (!bezRotacie) zaznam('vypnuté animácie: krídlo sa stále otáča');
  await stranka.close();
}

// --- 4. Mobil: rozbalené menu a ťuknutie na dvere -----------------------------
{
  console.log('\nMobil – menu a ťuknutie');
  const stranka = await novaStranka(OBRAZOVKY[1]);
  await stranka.tap('[data-prepinac]');
  await cakaj(200);
  await stranka.screenshot({ path: subor('mobil-menu') });
  const menu = await stranka.evaluate(() => ({
    rozbalene: document.querySelector('[data-prepinac]').getAttribute('aria-expanded'),
    poloziek: [...document.querySelectorAll('#hlavne-menu a')].filter((a) => a.getBoundingClientRect().height > 0).length,
  }));
  console.log(`  menu rozbalené: ${menu.rozbalene}, viditeľných odkazov: ${menu.poloziek}`);
  if (menu.rozbalene !== 'true') zaznam('mobil: menu sa nerozbalilo');
  await stranka.keyboard.press('Escape');

  await stranka.tap('[data-dvere]');
  await cakaj(330);
  await stranka.screenshot({ path: subor('mobil-dvere-sa-otvaraju') });
  await cakaj(1500);
  const posun = await stranka.evaluate(() => Math.round(window.scrollY));
  await stranka.screenshot({ path: subor('mobil-po-tuknuti') });
  const telefon = await stranka.evaluate(() => {
    const o = document.querySelector('.telefon').getBoundingClientRect();
    return o.top >= 0 && o.bottom <= window.innerHeight;
  });
  console.log(`  po ťuknutí sa stránka posunula o ${posun} px, telefón stále viditeľný: ${telefon ? 'áno' : 'NIE'}`);
  if (!telefon) zaznam('mobil: po skrolovaní nie je telefón viditeľný');
  await stranka.close();
}

await prehliadac.close();
await rm(profil, { recursive: true, force: true }).catch(() => {});

console.log(`\nSnímky: ${path.relative(KOREN, CIEL)}`);
if (problemy.length > 0) {
  console.log(`\nNájdené problémy (${problemy.length}):`);
  for (const p of problemy) console.log(`  - ${p}`);
  process.exit(1);
}
console.log('Bez problémov.');
