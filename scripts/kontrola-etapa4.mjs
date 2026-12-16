/**
 * KONTROLA ETAPY 4 – mapa, recenzie, „Zavolajte mi späť“ a výnimky z otváracích hodín
 * (podľa zadania v8: mapa z OpenStreetMap hneď viditeľná, recenzie ako posuvný pás,
 * bez Cal.com a bez Google tabuľky – výnimky posiela zázemie z etapy 5)
 *
 *  1. Výnimky z hodín (kapitola 6.8) na zostavení bez databázy: vzorové výnimky
 *     zo scripts/vzorky-vynimiek.mjs posiela malé falošné zázemie na inej adrese
 *     (s povolením CORS) a stránka dostane jeho adresu. Dátum a čas sa nastaví „naoko“.
 *     Overí sa veta v hlavičke, riadok „Mimoriadne“ v kontakte a pätičke, pás s oznamom –
 *     aj bez výnimiek, pri chybe zázemia a výpadku (> 3 s).
 *     Beží v jadre Safari (telefón) aj v Chrome (počítač).
 *  2. Mapa: viditeľná bez klikania, len dlaždice OpenStreetMap, žiadne cookies,
 *     „Navigovať“ do Google Máp, posúvanie stránky cez mapu, klávesnica.
 *  3. „Zavolajte mi späť“: chybové hlásenia a skúšobný režim; na webe nie je sľub
 *     online kalendára cudzej služby.
 *  4. Recenzie: súhrn 4,6 z 5, šesť recenzií doslova podľa podkladu; vždy jedna ako
 *     veľký citát na čiernom páse (bez kartičky), krátka väčším písmom, pás stále rovnako
 *     vysoký; samé striedanie a zastavenie (kurzor, šípky, čiarky, prst, prefers-reduced-
 *     motion), najdlhšia recenzia na 360 px; v jadre Safari recenzie a mapa.
 *  5. Skúšobné zostavenie (test-vystupy/dist-skuska/, nikdy sa nenasadzuje) bez
 *     textov recenzií: ostane len hodnotenie a tlačidlá.
 *
 * Spustenie:  npm run kontrola-etapa4
 * Výstup:     snímky `etapa4-*.png` a `sprava-etapa4.txt` v test-vystupy/snimky/
 */
import { chromium, webkit } from 'playwright';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { firma } from '../src/data/firma.ts';
import { kontrolaFokusu, kontrolaRozlozenia } from './lib/rozlozenie.mjs';
import { BEZ_ZAZEMIA, zostavBezZazemia } from './lib/bez-zazemia.mjs';
import { spustServer } from './lib/server-dist.mjs';
import { VZORKY } from './vzorky-vynimiek.mjs';

const KOREN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = zostavBezZazemia();
const DIST_SKUSKA = path.join(KOREN, 'test-vystupy', 'dist-skuska');
const CIEL = path.join(KOREN, 'test-vystupy', 'snimky');
const ZAKLAD = '/abcdvere-web/';

const TELEFON = { nazov: '390', viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const POCITAC = { nazov: '1440', viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 };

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
const snimka = (stranka, nazov, moznosti = {}) => stranka.screenshot({ path: path.join(CIEL, `etapa4-${nazov}.png`), ...moznosti });

await mkdir(CIEL, { recursive: true });

// --- Falošné zázemie so vzorovými výnimkami (iná adresa ako web, ako pri Supabase) -----------
const zazemie = http.createServer(async (poziadavka, odpoved) => {
  const [, vzorka, ...cesta] = new URL(poziadavka.url, 'http://x').pathname.split('/');
  odpoved.setHeader('Access-Control-Allow-Origin', '*');
  odpoved.setHeader('Access-Control-Allow-Headers', 'apikey, content-type');
  if (poziadavka.method === 'OPTIONS') return odpoved.end();
  if (cesta.join('/') !== 'rest/v1/rpc/verejne_hodiny' || vzorka === 'chyba') {
    odpoved.statusCode = 500;
    return odpoved.end('Server Error');
  }
  // Výpadok: odpoveď príde až po 6 sekundách – web má čakať najviac 3.
  if (vzorka === 'pomaly') await cakaj(6000);
  const vynimky = vzorka === 'pomaly' ? [{ od: '2026-12-01', do: '2026-12-31', otvorene: false, hodiny: null, oznam: 'Toto sa nesmie ukázať' }] : VZORKY[vzorka];
  odpoved.setHeader('Content-Type', 'application/json');
  odpoved.end(JSON.stringify({ hodiny: firma.otvaracieHodiny, vynimky }));
});
await new Promise((hotovo) => zazemie.listen(0, '127.0.0.1', hotovo));
const ADRESA_ZAZEMIA = `http://127.0.0.1:${zazemie.address().port}/`;

const { server: webServer, adresa: ADRESA } = await spustServer(DIST, ZAKLAD);

/** Nová stránka s nastaveným časom a (voliteľne) zázemím so vzorovými výnimkami. */
async function stranka(prehliadac, obrazovka, { cas, vzorka, cesta = '', cakatNa = 'domcontentloaded' } = {}) {
  const { nazov, ...nastavenie } = obrazovka;
  const kontext = await prehliadac.newContext({ ...nastavenie, locale: 'sk-SK', timezoneId: 'Europe/Bratislava' });
  const s = await kontext.newPage();
  const chyby = [];
  const poziadavky = [];
  s.on('console', (sprava) => sprava.type() === 'error' && chyby.push(sprava.text()));
  s.on('pageerror', (chyba) => chyby.push(chyba.message));
  s.on('request', (p) => poziadavky.push(p.url()));
  if (cas) await s.clock.setFixedTime(new Date(cas));
  if (vzorka) {
    // Adresa zázemia sa podstrčí skôr, než sa spustia skripty stránky (ako keby bola v firma.ts).
    await s.addInitScript((adresa) => {
      document.addEventListener('readystatechange', () => {
        if (document.readyState === 'interactive') Object.assign(document.body.dataset, { zazemie: adresa, zazemieKluc: 'skuska' });
      });
    }, ADRESA_ZAZEMIA + vzorka);
  }
  await s.goto(ADRESA + cesta, { waitUntil: cakatNa });
  return { s, kontext, chyby, poziadavky };
}

const textBez = (t) => (t ?? '').replace(/\s+/g, ' ').trim();
const stavStranky = (s) =>
  s.evaluate(() => {
    const t = (e) => (e?.textContent ?? '').replace(/\s+/g, ' ').trim();
    const pas = document.querySelector('[data-oznam-pas]');
    return {
      hlavicka: t(document.querySelector('[data-stav] .stav__text')),
      riadky: [...document.querySelectorAll('[data-vynimka-hodin]')].map((r) => (r.hidden ? null : t(r))),
      oznam: pas && !pas.hidden ? t(pas) : null,
    };
  });

// =====================================================================================
// 1. Výnimky z otváracích hodín
// =====================================================================================
const SCENARE = [
  {
    popis: 'dovolenka cez prelom roka, 28. 12. dopoludnia',
    vzorka: 'dovolenka',
    cas: '2026-12-28T11:00:00+01:00',
    hlavicka: 'Zatvorené, otvárame vo štvrtok o 9:00',
    riadok: 'Mimoriadne 23. 12. 2026 – 6. 1. 2027: zatvorené',
    oznam: 'Oznam Do 6. januára máme dovolenku. Dopyty vybavujeme e-mailom.',
    snimka: 'dovolenka',
  },
  {
    popis: 'dovolenka, 2. 1. (zvyšok už len zatvorené)',
    vzorka: 'dovolenka',
    cas: '2027-01-02T11:00:00+01:00',
    hlavicka: 'Zatvorené do 6. januára',
    riadok: 'Mimoriadne 23. 12. 2026 – 6. 1. 2027: zatvorené',
    oznam: 'Oznam Do 6. januára máme dovolenku. Dopyty vybavujeme e-mailom.',
  },
  {
    popis: 'Silvester – výnimka otvorené 9:00 – 12:00',
    vzorka: 'dovolenka',
    cas: '2026-12-31T10:00:00+01:00',
    hlavicka: 'Dnes otvorené do 12:00',
    riadok: 'Mimoriadne 31. 12.: otvorené 9:00 – 12:00',
    oznam: null,
  },
  {
    popis: 'otvorené vo sviatok (Traja králi)',
    vzorka: 'sviatok',
    cas: '2027-01-06T10:00:00+01:00',
    hlavicka: 'Dnes otvorené do 12:00',
    riadok: 'Mimoriadne 6. 1.: otvorené 9:00 – 12:00',
    oznam: 'Oznam Na Troch kráľov máme otvorené dopoludnia, do 12:00.',
  },
  {
    popis: 'prekrývajúce sa výnimky (platí novšia)',
    vzorka: 'prekryv',
    cas: '2027-07-12T11:00:00+02:00',
    hlavicka: 'Dnes otvorené do 13:00',
    riadok: 'Mimoriadne 12. 7.: otvorené 10:00 – 13:00',
    oznam: null,
  },
  {
    popis: 'chybné záznamy sa preskočia',
    vzorka: 'chybne',
    cas: '2027-03-15T11:00:00+01:00',
    hlavicka: 'Dnes otvorené do 15:00',
    riadok: 'Mimoriadne 19. 3.: zatvorené',
    oznam: null,
  },
  { popis: 'žiadne výnimky', vzorka: 'prazdne', cas: '2026-12-09T11:30:00+01:00', hlavicka: 'Dnes otvorené do 15:00', riadok: null, oznam: null },
  { popis: 'chyba zázemia', vzorka: 'chyba', cas: '2026-12-09T11:30:00+01:00', hlavicka: 'Dnes otvorené do 15:00', riadok: null, oznam: null },
  {
    popis: 'výpadok – odpoveď nepríde do 3 sekúnd',
    vzorka: 'pomaly',
    cas: '2026-12-09T11:30:00+01:00',
    hlavicka: 'Dnes otvorené do 15:00',
    riadok: null,
    oznam: null,
    pomaly: true,
  },
];

async function vynimky(jadro, obrazovka) {
  const prehliadac = await jadro.launch(jadro === chromium ? { channel: 'chrome' } : {});
  const meno = jadro === chromium ? 'Chrome' : 'Safari (WebKit)';
  console.log(`\nVýnimky z otváracích hodín – ${meno}, ${obrazovka.nazov} px`);
  try {
    for (const sc of SCENARE) {
      const { s, kontext, chyby } = await stranka(prehliadac, obrazovka, { cas: sc.cas, vzorka: sc.vzorka });
      const hned = await stavStranky(s);
      await s.waitForTimeout(sc.pomaly ? 3800 : 1500);
      const stav = await stavStranky(s);
      const kde = `${meno} ${obrazovka.nazov}: ${sc.popis}`;
      over(stav.hlavicka === sc.hlavicka, `${kde} – hlavička „${stav.hlavicka}“`, `čakalo sa „${sc.hlavicka}“`);
      const riadkyOk = stav.riadky.length === 2 && stav.riadky.every((r) => r === sc.riadok);
      over(riadkyOk, `${kde} – riadok pod hodinami v kontakte aj pätičke: ${sc.riadok ? `„${sc.riadok}“` : 'žiadny'}`, JSON.stringify(stav.riadky));
      over(stav.oznam === sc.oznam, `${kde} – pás s oznamom: ${sc.oznam ? `„${sc.oznam}“` : 'žiadny'}`, `je ${JSON.stringify(stav.oznam)}`);
      if (sc.pomaly) over(hned.hlavicka === 'Dnes otvorené do 15:00', `${kde} – stránka hneď ukáže bežné hodiny, nečaká na zázemie`, hned.hlavicka);
      // Pri chybe zázemia zapíše hlásenie „Failed to load resource“ sám prehliadač – web ho nevie potlačiť.
      const skutocneChyby = sc.vzorka === 'chyba' ? chyby.filter((c) => !c.startsWith('Failed to load resource')) : chyby;
      over(skutocneChyby.length === 0, `${kde} – bez chýb v konzole`, skutocneChyby.slice(0, 2).join(' | '));
      if (sc.snimka) {
        const rozlozenie = await s.evaluate(kontrolaRozlozenia, {});
        over(rozlozenie.length === 0, `${kde} – s pásom oznamu sa nič neprekrýva`, rozlozenie.slice(0, 3).join(' | '));
        await snimka(s, `${sc.snimka}-vrch-${jadro.name()}-${obrazovka.nazov}`);
        await s.addStyleTag({ content: '.hlavicka{position:static!important}' });
        await s.locator('#rezervacia .kontakt__udaje').scrollIntoViewIfNeeded();
        await s.locator('#rezervacia .kontakt__udaje').screenshot({ path: path.join(CIEL, `etapa4-${sc.snimka}-kontakt-${jadro.name()}-${obrazovka.nazov}.png`) });
        await s.locator('.paticka').screenshot({ path: path.join(CIEL, `etapa4-${sc.snimka}-paticka-${jadro.name()}-${obrazovka.nazov}.png`) });
      }
      await kontext.close();
    }

    // Podstránka: hlavička, pás aj pätička fungujú aj mimo hlavnej stránky.
    const { s, kontext } = await stranka(prehliadac, obrazovka, { cas: '2026-12-28T11:00:00+01:00', vzorka: 'dovolenka', cesta: 'katalogy/' });
    await s.waitForTimeout(1500);
    const stav = await stavStranky(s);
    over(
      stav.oznam?.includes('dovolenku') && stav.riadky.length === 1 && stav.riadky[0]?.includes('23. 12. 2026'),
      `${meno} ${obrazovka.nazov}: podstránka /katalogy/ – oznam aj riadok v pätičke`,
      JSON.stringify(stav),
    );
    await kontext.close();

    // Bez adresy zázemia (ako teraz na ostrom webe): žiadne sťahovanie, bežné hodiny.
    const bez = await stranka(prehliadac, obrazovka, { cas: '2026-12-09T11:30:00+01:00', cakatNa: 'networkidle' });
    const stavBez = await stavStranky(bez.s);
    const stahovane = bez.poziadavky.some((u) => u.startsWith(ADRESA_ZAZEMIA));
    over(!stahovane && stavBez.oznam === null && stavBez.riadky.every((r) => r === null), `${meno} ${obrazovka.nazov}: bez adresy zázemia sa nič nesťahuje a platia bežné hodiny`);
    await bez.kontext.close();
  } finally {
    await prehliadac.close();
  }
}

// =====================================================================================
// 2. Mapa z OpenStreetMap (bežné zostavenie, Chrome)
// =====================================================================================
const POLOHA_9 = '49.0026169,21.2362747';

async function mapa() {
  const prehliadac = await chromium.launch({ channel: 'chrome' });
  try {
    for (const obrazovka of [POCITAC, TELEFON]) {
      console.log(`\nMapa – Chrome ${obrazovka.nazov} px`);
      const { s, kontext, chyby, poziadavky } = await stranka(prehliadac, obrazovka, { cakatNa: 'networkidle' });
      const odpovede = [];
      s.on('response', (o) => odpovede.push(o));
      over(!poziadavky.some((u) => u.includes('tile.openstreetmap.org')), `${obrazovka.nazov}: na úvodnej obrazovke sa mapa ešte nesťahuje (rýchlosť)`);
      await s.addStyleTag({ content: '.hlavicka{position:static!important}' });
      const plocha = s.locator('.mapa:not([hidden]) [data-mapa]');
      await plocha.scrollIntoViewIfNeeded();
      const zostavena = await s
        .waitForFunction(() => document.querySelectorAll('.mapa:not([hidden]) .leaflet-tile-loaded').length >= 4, null, { timeout: 15000 })
        .then(() => true)
        .catch(() => false);
      over(zostavena, `${obrazovka.nazov}: mapa je viditeľná bez klikania (dlaždice OpenStreetMap načítané)`);
      await s.waitForTimeout(800);
      const cudzie = [...new Set(poziadavky.filter((u) => u.startsWith('http')).map((u) => new URL(u).hostname).filter((h) => h !== '127.0.0.1'))];
      over(cudzie.every((h) => h === 'tile.openstreetmap.org'), `${obrazovka.nazov}: z cudzích adries sa sťahujú len dlaždice OpenStreetMap (knižnica mapy je na webe)`, cudzie.join(', '));
      over(!poziadavky.some((u) => u.includes('google.')), `${obrazovka.nazov}: nič sa nesťahuje z Google`);
      const cookies = await kontext.cookies();
      const nastavujuCookie = [];
      for (const o of odpovede) if ((await o.headerValue('set-cookie').catch(() => null)) !== null) nastavujuCookie.push(new URL(o.url()).hostname);
      over(cookies.length === 0 && nastavujuCookie.length === 0, `${obrazovka.nazov}: mapa neukladá žiadne cookies`, `${cookies.length} cookies; ${[...new Set(nastavujuCookie)].join(', ')}`);
      const znacka = await s.locator('.mapa:not([hidden]) .mapa__znacka').count();
      over(znacka === 1, `${obrazovka.nazov}: značka predajne ABC DVERE na mape`);
      const zdroj = textBez(await s.locator('.mapa:not([hidden]) .leaflet-control-attribution').textContent());
      over(zdroj.includes('prispievatelia OpenStreetMap'), `${obrazovka.nazov}: označenie zdroja „© prispievatelia OpenStreetMap“`, zdroj);
      const navigovat = s.locator('.mapa:not([hidden]) .mapa__navigovat');
      const ciel = await navigovat.getAttribute('href');
      over(
        (await navigovat.textContent())?.trim() === 'Navigovať' && ciel?.startsWith('https://www.google.com/maps/dir/?api=1&destination=') && decodeURIComponent(ciel).includes(POLOHA_9),
        `${obrazovka.nazov}: tlačidlo „Navigovať“ otvára Google Mapy s polohou Čapajevova 9`,
        ciel ?? '',
      );
      const adresa = textBez(await s.locator('.mapa:not([hidden]) .mapa__adresa').textContent());
      over(adresa.includes('Čapajevova 9'), `${obrazovka.nazov}: pod mapou je adresa Čapajevova 9`, adresa);
      const parkovanie = await s.evaluate(() => [...document.querySelectorAll('.mapa:not([hidden]) .mapa__parkovanie')].length);
      over(parkovanie === 0, `${obrazovka.nazov}: pri čísle 9 sa parkovanie pri mape nespomína`);
      const navigovatVPase = await s.locator('#showroom .pas__tlacidla a').allTextContents();
      over(!navigovatVPase.some((t) => t.includes('Navigovať')), `${obrazovka.nazov}: „Navigovať“ je v páse len raz (pri mape)`, navigovatVPase.join(', '));

      // Posúvanie stránky: koliesko myši ani prst na mape stránku nezaseknú.
      const predtym = await s.evaluate(() => window.scrollY);
      const ramec = await plocha.boundingBox();
      if (obrazovka === POCITAC) {
        await s.mouse.move(ramec.x + ramec.width / 2, ramec.y + ramec.height / 2);
        await s.mouse.wheel(0, 400);
        await s.waitForTimeout(500);
        over((await s.evaluate(() => window.scrollY)) > predtym, `${obrazovka.nazov}: koliesko myši nad mapou posúva stránku (mapu nepribližuje)`);
      } else {
        const akcia = await s.evaluate(() => getComputedStyle(document.querySelector('.mapa:not([hidden]) [data-mapa]')).touchAction);
        over(akcia.includes('pan-y') || akcia === 'auto', `${obrazovka.nazov}: prst na mape posúva stránku (mapa sa ťahá len na počítači)`, akcia);
      }

      // Klávesnica: tlačidlá priblíženia a „Navigovať“ sú dostupné.
      await plocha.locator('.leaflet-control-zoom-in').focus();
      await s.keyboard.press('Enter');
      await s.waitForTimeout(700);
      const priblizene = poziadavky.some((u) => u.startsWith('https://tile.openstreetmap.org/17/'));
      over(priblizene, `${obrazovka.nazov}: tlačidlo „Priblížiť“ funguje z klávesnice`);
      await navigovat.focus();
      over((await s.evaluate(() => document.activeElement?.textContent?.trim())) === 'Navigovať', `${obrazovka.nazov}: na „Navigovať“ sa dá prejsť klávesnicou`);

      await plocha.scrollIntoViewIfNeeded();
      await s.waitForTimeout(1500);
      await s.locator('#showroom').screenshot({ path: path.join(CIEL, `etapa4-mapa-${obrazovka.nazov}.png`) });
      over(chyby.length === 0, `${obrazovka.nazov}: bez chýb v konzole`, chyby.slice(0, 2).join(' | '));
      await kontext.close();
    }

    // Bez pohybu (prefers-reduced-motion): mapa je tu tiež, len bez animácií priblíženia.
    const kontext = await prehliadac.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce', locale: 'sk-SK' });
    const s = await kontext.newPage();
    await s.goto(ADRESA, { waitUntil: 'networkidle' });
    await s.locator('.mapa:not([hidden]) [data-mapa]').scrollIntoViewIfNeeded();
    const bezAnimacie = await s
      .waitForFunction(() => {
        const m = document.querySelector('.mapa:not([hidden]) .leaflet-container');
        return m && !m.classList.contains('leaflet-fade-anim') && !m.classList.contains('leaflet-zoom-anim');
      }, null, { timeout: 15000 })
      .then(() => true)
      .catch(() => false);
    over(bezAnimacie, 'prefers-reduced-motion: mapa bez animácií prelínania a priblíženia');
    await kontext.close();
  } finally {
    await prehliadac.close();
  }
}

// =====================================================================================
// 3. „Zavolajte mi späť“ (bežné zostavenie, Chrome)
// =====================================================================================
async function formular() {
  const prehliadac = await chromium.launch({ channel: 'chrome' });
  try {
    console.log('\n„Zavolajte mi späť“ – Chrome 390 px');
    const { s, kontext, chyby } = await stranka(prehliadac, TELEFON, { cakatNa: 'networkidle' });
    const F = '#rezervacia [data-spatne]';
    await s.locator(F).scrollIntoViewIfNeeded();
    over((await s.locator(`${F} [data-spatne-skuska]`).count()) === 1, 'bez zázemia jasne hlási skúšobný režim');
    await s.locator(`${F} [data-spatne-odoslat]`).click();
    await s.waitForTimeout(900);
    const chybyPoli = await s.$$eval(`${F} [data-chyba]:not([hidden])`, (p) => p.map((e) => e.dataset.chyba));
    over(chybyPoli.join(',') === 'meno,telefon,suhlas', 'prázdny formulár: hlásenie pri mene, telefóne aj súhlase', chybyPoli.join(','));
    const fokus = await s.evaluate(kontrolaFokusu);
    over(fokus === '', 'kurzor skočí na meno a jeho nadpis vidno (lepkavá hlavička ho nezakrýva)', fokus);
    await snimka(s, 'zavolajte-chyby-390');
    await s.fill(`${F} [name="meno"]`, 'Skúška Kontroly');
    await s.fill(`${F} [name="telefon"]`, '0900 123');
    await s.locator(`${F} [data-spatne-odoslat]`).click();
    await s.waitForTimeout(300);
    const kratke = await s.locator(`${F} [data-chyba="telefon"]`).textContent();
    over(kratke?.includes('príliš krátke'), 'príliš krátke číslo dostane vlastné hlásenie', kratke ?? '');
    await s.fill(`${F} [name="telefon"]`, '0900 123 456');
    await s.check(`${F} [name="suhlas"]`);
    await s.fill(`${F} [name="zaujem"]`, 'Biele dvere do bytu, 4 kusy');
    await s.waitForTimeout(3100); // ochrana proti robotom: odoslanie hneď po načítaní sa ignoruje
    await s.locator(`${F} [data-spatne-odoslat]`).click();
    await s.waitForTimeout(400);
    const skuska = await s.locator(`${F} [data-spatne-sprava]`).textContent();
    over(skuska?.startsWith('Skúšobný režim') && skuska.includes('neodoslala'), 'skúšobný režim: nič neodošle a povie to', skuska ?? '');
    await snimka(s, 'zavolajte-skuska-390');
    over(chyby.length === 0, 'formulár bez chýb v konzole', chyby.slice(0, 2).join(' | '));
    await kontext.close();

    // Texty o online kalendári cudzej služby na webe nie sú (zadanie v8).
    const k = await prehliadac.newContext();
    const p = await k.newPage();
    await p.goto(ADRESA, { waitUntil: 'domcontentloaded' });
    const text = await p.evaluate(() => document.body.innerText);
    await k.close();
    over(!/cal\.com|online rezerv|Zobraziť voľné termíny/i.test(text ?? ''), 'na hlavnej stránke nie je sľub online kalendára (Cal.com)');
  } finally {
    await prehliadac.close();
  }
}

// =====================================================================================
// 4. Recenzie z Google: súhrn a jedna recenzia ako veľký citát (6.4, zmena 10. 12. 2026)
// =====================================================================================
const RECENZIE = JSON.parse(readFileSync(path.join(KOREN, 'src', 'data', 'recenzie.json'), 'utf8'));
const PODKLAD_RECENZII = path.join(KOREN, 'podklady', 'recenzie-google.md');
const NAJKRATSIA = RECENZIE.recenzie.reduce((a, r, i, v) => (r.text.length < v[a].text.length ? i : a), 0);
const NAJDLHSIA = RECENZIE.recenzie.reduce((a, r, i, v) => (r.text.length > v[a].text.length ? i : a), 0);

/** Stav citátov: ktorá recenzia je na rade, koľko ich vidno, výška pásu a poloha čiarok. */
const stavCitatov = (s) =>
  s.evaluate(() => {
    const citaty = [...document.querySelectorAll('#recenzie [data-snimok]')];
    const viditelne = citaty.filter((c) => getComputedStyle(c).visibility === 'visible' && Number(getComputedStyle(c).opacity) > 0.5);
    const pauza = document.querySelector('#recenzie [data-strieda-pauza]');
    return {
      aktivny: citaty.findIndex((c) => c.hasAttribute('data-aktivny')),
      viditelnych: viditelne.length,
      vyska: Math.round(document.querySelector('#recenzie [data-strieda-javisko]').getBoundingClientRect().height),
      ciarkyHore: Math.round(document.querySelector('#recenzie [data-strieda-ciarky]').getBoundingClientRect().top - document.querySelector('#recenzie [data-strieda-javisko]').getBoundingClientRect().top),
      stlacena: [...document.querySelectorAll('#recenzie [data-ciarka]')].findIndex((c) => c.getAttribute('aria-pressed') === 'true'),
      pauza: pauza.hidden ? 'skryté' : pauza.dataset.stav,
      trvanie: Number(citaty.find((c) => c.hasAttribute('data-aktivny'))?.dataset.trvanie),
    };
  });

async function recenzie() {
  console.log('\nRecenzie z Google – bežné zostavenie');
  // Texty na webe sú doslova tie z podkladu (nič upravené ani opravené).
  if (existsSync(PODKLAD_RECENZII)) {
    const podklad = readFileSync(PODKLAD_RECENZII, 'utf8').replace(/\r\n/g, '\n');
    const zhoda = RECENZIE.recenzie.every((r) => podklad.includes(`## `) && podklad.includes(r.text) && podklad.includes(`– ${r.meno}`));
    over(RECENZIE.recenzie.length === 6 && zhoda, 'dátový súbor: 6 recenzií, texty a mená doslova podľa podklady/recenzie-google.md');
  }
  over(RECENZIE.recenzie.every((r) => r.hviezdicky === 5 && !r.datum), 'dátový súbor: všetky recenzie 5 hviezdičiek, bez dátumu');

  const prehliadac = await chromium.launch({ channel: 'chrome' });
  try {
    for (const obrazovka of [POCITAC, TELEFON]) {
      const { nazov } = obrazovka;
      const { s, kontext, chyby } = await stranka(prehliadac, obrazovka, { cakatNa: 'networkidle' });
      await s.addStyleTag({ content: '.hlavicka{position:static!important}' });
      const sekcia = s.locator('#recenzie');
      await sekcia.scrollIntoViewIfNeeded();
      const text = textBez(await sekcia.textContent());
      over(text.includes('4,6 z 5') && text.includes('32 hodnotení na Google') && text.includes('stav k 10. 12. 2026'), `${nazov}: súhrn „4,6 z 5, 32 hodnotení, stav k 10. 12. 2026“`, text.slice(0, 120));
      const citaty = await s.$$eval('#recenzie [data-snimok]', (k) =>
        k.map((e) => {
          const styl = getComputedStyle(e);
          return {
            text: e.querySelector('blockquote').textContent.trim(),
            meno: e.querySelector('.citat__meno').textContent.trim(),
            hviezdicky: e.querySelector('.hviezdicky').getAttribute('aria-label'),
            odkaz: e.querySelector('a').href,
            datum: !!e.querySelector('time'),
            pozadie: styl.backgroundColor,
            ramik: styl.borderTopWidth !== '0px' || styl.boxShadow !== 'none',
            farba: getComputedStyle(e.querySelector('blockquote')).color,
            uvodzovka: getComputedStyle(e.querySelector('.citat__uvodzovka')).color,
            pismo: parseFloat(getComputedStyle(e.querySelector('blockquote')).fontSize),
          };
        }),
      );
      over(citaty.length === 6, `${nazov}: na stránke je 6 recenzií`, String(citaty.length));
      over(citaty.every((k, i) => k.text === RECENZIE.recenzie[i].text && k.meno === RECENZIE.recenzie[i].meno), `${nazov}: texty a mená na stránke sa zhodujú s dátami (aj emoji a interpunkcia)`);
      over(citaty.every((k) => k.hviezdicky === '5 z 5 hviezdičiek' && !k.datum), `${nazov}: pri každej recenzii 5 hviezdičiek, žiadny dátum`);
      over(citaty.every((k) => k.odkaz.includes('place_id:ChIJN9WEKZzyPkcRN6RnuQTCXMY')), `${nazov}: recenzia vedie na profil firmy na Google`);
      over(
        citaty.every((k) => k.pozadie === 'rgba(0, 0, 0, 0)' && !k.ramik && k.farba === 'rgb(255, 255, 255)' && k.uvodzovka === 'rgb(253, 204, 3)'),
        `${nazov}: recenzia je biely text priamo na čiernom páse so žltou úvodzovkou – bez kartičky a rámčeka`,
        JSON.stringify(citaty[0]),
      );
      over(
        citaty[NAJKRATSIA].pismo > citaty[NAJDLHSIA].pismo * 1.3,
        `${nazov}: krátka recenzia má väčšie písmo (${citaty[NAJKRATSIA].pismo} px) ako najdlhšia (${citaty[NAJDLHSIA].pismo} px)`,
      );
      over(text.includes('Zdroj: Google') && text.includes('Všetky recenzie na Google') && text.includes('Napísať recenziu'), `${nazov}: „Zdroj: Google“ a tlačidlá „Všetky recenzie“ a „Napísať recenziu“`);

      await s.locator('#recenzie [data-strieda-javisko]').evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
      await s.mouse.move(5, 5);
      const zaciatok = await stavCitatov(s);
      over(zaciatok.aktivny === 0 && zaciatok.viditelnych === 1 && zaciatok.stlacena === 0 && zaciatok.pauza === 'bezi', `${nazov}: vidno vždy len jednu recenziu, prvá čiarka je zvýraznená, striedanie beží`, JSON.stringify(zaciatok));
      // Prvá recenzia je dlhšia – na rade je dlhšie ako 7 s.
      over(zaciatok.trvanie > 7000, `${nazov}: dlhšia recenzia je na rade dlhšie (${zaciatok.trvanie / 1000} s)`);
      await s.waitForTimeout(zaciatok.trvanie + 1200);
      const poKroku = await stavCitatov(s);
      over(poKroku.aktivny === 1 && poKroku.viditelnych === 1, `${nazov}: po ${zaciatok.trvanie / 1000} s sa recenzia sama prelnie na ďalšiu`, JSON.stringify(poKroku));
      over(poKroku.vyska === zaciatok.vyska && poKroku.ciarkyHore === zaciatok.ciarkyHore, `${nazov}: pás má stále rovnakú výšku (${zaciatok.vyska} px), čiarky sa neposunú`);

      if (nazov === '1440') {
        await s.locator('#recenzie [data-strieda-javisko]').hover();
        await s.waitForTimeout(poKroku.trvanie + 900);
        over((await stavCitatov(s)).aktivny === 1, `${nazov}: pod kurzorom myši sa recenzie nestriedajú`);
        await s.mouse.move(5, 5);
        await s.locator('#recenzie [data-strieda-dalej]').click();
        await s.waitForTimeout(1100);
        const sipka = await stavCitatov(s);
        over(sipka.aktivny === 2 && sipka.pauza === 'zastavene', `${nazov}: tlačidlo „ďalšia“ ukáže ďalšiu recenziu a striedanie zastaví`, JSON.stringify(sipka));
        await s.locator('#recenzie [data-snimok][data-aktivny] a').focus();
        await s.keyboard.press('ArrowLeft');
        await s.waitForTimeout(1100);
        const klav = await s.evaluate(() => ({
          aktivny: [...document.querySelectorAll('#recenzie [data-snimok]')].findIndex((c) => c.hasAttribute('data-aktivny')),
          fokusVAktivnej: !!document.activeElement?.closest('#recenzie [data-snimok][data-aktivny]'),
          obrys: getComputedStyle(document.activeElement).outlineColor,
        }));
        over(klav.aktivny === 1 && klav.fokusVAktivnej, `${nazov}: šípka na klávesnici prepne recenziu a fokus ostane na nej`, JSON.stringify(klav));
        over(klav.obrys === 'rgb(253, 204, 3)', `${nazov}: odkaz recenzie s fokusom má žltý obrys`, klav.obrys);
        // Čiarky: každá prepne na svoju recenziu a pás sa pritom nehýbe.
        const vysky = new Set();
        const polohy = new Set();
        for (let i = 0; i < 6; i++) {
          await s.locator('#recenzie [data-ciarka]').nth(i).click();
          await s.waitForTimeout(1100);
          const st = await stavCitatov(s);
          if (st.aktivny !== i || st.stlacena !== i || st.viditelnych !== 1) over(false, `${nazov}: čiarka ${i + 1} ukáže recenziu ${i + 1}`, JSON.stringify(st));
          vysky.add(st.vyska);
          polohy.add(st.ciarkyHore);
          if (i === NAJKRATSIA || i === NAJDLHSIA) await sekcia.screenshot({ path: path.join(CIEL, `etapa4-recenzie-${i === NAJKRATSIA ? 'najkratsia' : 'najdlhsia'}-${nazov}.png`) });
        }
        over(vysky.size === 1 && polohy.size === 1, `${nazov}: čiarky prepnú každú zo 6 recenzií, výška pásu sa nemení`, `${[...vysky]} / ${[...polohy]}`);
        await s.locator('#recenzie [data-strieda-pauza]').click();
        await s.mouse.move(5, 5);
        const pred = await stavCitatov(s);
        await s.waitForTimeout(pred.trvanie + 1200);
        const znova = await stavCitatov(s);
        over(znova.pauza === 'bezi' && znova.aktivny === (pred.aktivny + 1) % 6, `${nazov}: „Spustiť striedanie“ – recenzie sa znova striedajú (aj z poslednej na prvú)`, JSON.stringify(znova));
      } else {
        // Prst: potiahnutie doľava ukáže ďalšiu recenziu a striedanie zastaví.
        const javisko = await s.locator('#recenzie [data-strieda-javisko]').boundingBox();
        const y = javisko.y + javisko.height / 2;
        const cdp = await kontext.newCDPSession(s);
        const dotyk = (type, x) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
        await dotyk('touchStart', javisko.x + javisko.width * 0.8);
        for (let k = 1; k <= 8; k++) await dotyk('touchMove', javisko.x + javisko.width * (0.8 - k * 0.07));
        await dotyk('touchEnd');
        await s.waitForTimeout(1200);
        const poDotyku = await stavCitatov(s);
        over(poDotyku.aktivny === 2 && poDotyku.pauza === 'zastavene', `${nazov}: potiahnutie prstom ukáže ďalšiu recenziu a striedanie zastaví`, JSON.stringify(poDotyku));
        over(s.url().startsWith(ADRESA), `${nazov}: potiahnutie prstom neotvorí odkaz na Google`, s.url());
        await s.waitForTimeout(poDotyku.trvanie + 900);
        over((await stavCitatov(s)).aktivny === 2, `${nazov}: po dotyku sa recenzie už samy nestriedajú`);
        for (const i of [NAJKRATSIA, NAJDLHSIA]) {
          await s.locator('#recenzie [data-ciarka]').nth(i).click();
          await s.waitForTimeout(1100);
          await sekcia.screenshot({ path: path.join(CIEL, `etapa4-recenzie-${i === NAJKRATSIA ? 'najkratsia' : 'najdlhsia'}-${nazov}.png`) });
        }
      }
      over(chyby.length === 0, `${nazov}: bez chýb v konzole`, chyby.slice(0, 2).join(' | '));
      await kontext.close();
    }

    // Najdlhšia recenzia na najužšom telefóne: celý text v páse, pás sa zmestí na obrazovku.
    for (const vyska of [640, 800]) {
      const kontext = await prehliadac.newContext({ viewport: { width: 360, height: vyska }, isMobile: true, hasTouch: true, locale: 'sk-SK', reducedMotion: 'reduce' });
      const s = await kontext.newPage();
      await s.goto(ADRESA, { waitUntil: 'networkidle' });
      await s.addStyleTag({ content: '.hlavicka{position:static!important}' });
      const stav = await stavCitatov(s);
      over(stav.pauza === 'skryté', `360 × ${vyska}, prefers-reduced-motion: tlačidlo „Zastaviť“ netreba`);
      await s.locator('#recenzie [data-ciarka]').nth(NAJDLHSIA).scrollIntoViewIfNeeded();
      await s.locator('#recenzie [data-ciarka]').nth(NAJDLHSIA).click();
      await s.waitForTimeout(300);
      const najdlhsia = await s.evaluate((i) => {
        const javisko = document.querySelector('#recenzie [data-strieda-javisko]').getBoundingClientRect();
        const citat = document.querySelectorAll('#recenzie [data-snimok]')[i];
        const b = citat.getBoundingClientRect();
        const pata = citat.querySelector('.citat__pata').getBoundingClientRect();
        return {
          vnutri: b.left >= javisko.left - 1 && b.right <= javisko.right + 1 && b.bottom <= javisko.bottom + 1 && pata.bottom <= javisko.bottom + 1,
          vSirke: b.right <= window.innerWidth,
          vyskaPasu: Math.round(javisko.height),
          vyskaObrazovky: window.innerHeight,
        };
      }, NAJDLHSIA);
      over(najdlhsia.vnutri && najdlhsia.vSirke, `360 × ${vyska}: najdlhšia recenzia (${RECENZIE.recenzie[NAJDLHSIA].meno}) je celá v páse, nič neorezané`, JSON.stringify(najdlhsia));
      over(najdlhsia.vyskaPasu <= najdlhsia.vyskaObrazovky - 60, `360 × ${vyska}: pás s najdlhšou recenziou sa zmestí na obrazovku (${najdlhsia.vyskaPasu} px)`);
      if (vyska === 640) {
        await s.locator('#recenzie [data-strieda-javisko]').evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
        await s.screenshot({ path: path.join(CIEL, 'etapa4-recenzie-najdlhsia-360.png') });
      }
      const pred = await stavCitatov(s);
      await s.waitForTimeout(9000);
      const potom = await stavCitatov(s);
      over(potom.aktivny === pred.aktivny, `360 × ${vyska}, prefers-reduced-motion: recenzie sa samy nestriedajú`, JSON.stringify(potom));
      await kontext.close();
    }
  } finally {
    await prehliadac.close();
  }

  // Jadro Safari (telefón): recenzia sa dá prepnúť tlačidlom, mapa sa ukáže, nič sa neprekrýva.
  const safari = await webkit.launch();
  try {
    const { nazov, ...nastavenie } = TELEFON;
    const kontext = await safari.newContext({ ...nastavenie, locale: 'sk-SK' });
    const s = await kontext.newPage();
    const chyby = [];
    s.on('pageerror', (e) => chyby.push(e.message));
    await s.goto(ADRESA, { waitUntil: 'load' });
    await s.locator('#recenzie [data-strieda-dalej]').scrollIntoViewIfNeeded();
    await s.locator('#recenzie [data-strieda-dalej]').click();
    await s.waitForTimeout(1200);
    const stav = await stavCitatov(s);
    over(stav.aktivny === 1 && stav.viditelnych === 1 && stav.pauza === 'zastavene', `Safari (WebKit) ${nazov}: tlačidlo „ďalšia“ ukáže ďalšiu recenziu`, JSON.stringify(stav));
    await s.locator('.mapa:not([hidden]) [data-mapa]').scrollIntoViewIfNeeded();
    const mapaOk = await s
      .waitForFunction(() => document.querySelectorAll('.mapa:not([hidden]) .leaflet-tile-loaded').length >= 4, null, { timeout: 15000 })
      .then(() => true)
      .catch(() => false);
    over(mapaOk, `Safari (WebKit) ${nazov}: mapa OpenStreetMap sa zobrazí`);
    await s.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    const rozlozenie = await s.evaluate(kontrolaRozlozenia, {});
    over(rozlozenie.length === 0, `Safari (WebKit) ${nazov}: s mapou a recenziami sa nič neprekrýva`, rozlozenie.slice(0, 3).join(' | '));
    over(chyby.length === 0, `Safari (WebKit) ${nazov}: bez chýb skriptu`, chyby.slice(0, 2).join(' | '));
    await kontext.close();
  } finally {
    await safari.close();
  }
}

// =====================================================================================
// Prekrývanie na celej hlavnej stránke v Chrome (Safari kontroluje kontrola-safari.mjs)
// =====================================================================================
const SIRKY = [
  { nazov: '360', viewport: { width: 360, height: 640 }, isMobile: true, hasTouch: true },
  { nazov: '390', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
  { nazov: '768', viewport: { width: 768, height: 1024 }, isMobile: true, hasTouch: true },
  { nazov: '1440', viewport: { width: 1440, height: 900 } },
];

async function prekryvanie(adresa, popis) {
  const prehliadac = await chromium.launch({ channel: 'chrome' });
  try {
    for (const { nazov, ...nastavenie } of SIRKY) {
      const kontext = await prehliadac.newContext({ ...nastavenie, locale: 'sk-SK', reducedMotion: 'reduce' });
      const s = await kontext.newPage();
      await s.goto(adresa, { waitUntil: 'networkidle' });
      // Mapa sa zostaví až pri priblížení – prejdeme k nej, nech sa kontroluje aj ona.
      await s.locator('#showroom').scrollIntoViewIfNeeded().catch(() => {});
      await s.waitForTimeout(800);
      // Lepkavá hlavička pri posunutej stránke leží nad obsahom zámerne – kontroluje sa odhora.
      await s.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
      const vysledok = await s.evaluate(kontrolaRozlozenia, { najviac: 10 });
      over(vysledok.length === 0, `${popis}, Chrome ${nazov} px: na hlavnej stránke sa nič neprekrýva ani nepretŕča`, vysledok.join(' | '));
      await kontext.close();
    }
  } finally {
    await prehliadac.close();
  }
}

// =====================================================================================
// 5. Skúšobné zostavenie bez textov recenzií: len hodnotenie a tlačidlá, žiadny pás
// =====================================================================================
async function bezTextovRecenzii() {
  console.log('\nSkúšobné zostavenie bez textov recenzií (nenasadzuje sa)');
  const skuska = { ...BEZ_ZAZEMIA, hodnotenie: { ...RECENZIE, recenzie: [] } };
  delete skuska.hodnotenie._poznamka;
  const vysledok = spawnSync('npx astro build --outDir test-vystupy/dist-skuska', {
    cwd: KOREN,
    env: { ...process.env, ABC_SKUSKA: JSON.stringify(skuska), ABC_REZIM: 'github' },
    shell: true,
    encoding: 'utf8',
  });
  over(vysledok.status === 0, 'skúšobné zostavenie prebehlo', (vysledok.stderr || vysledok.stdout || '').slice(-300));
  if (vysledok.status !== 0) return;
  const { server, adresa } = await spustServer(DIST_SKUSKA, ZAKLAD);
  const prehliadac = await chromium.launch({ channel: 'chrome' });
  try {
    for (const obrazovka of [POCITAC, TELEFON]) {
      const { nazov, ...nastavenie } = obrazovka;
      const kontext = await prehliadac.newContext({ ...nastavenie, locale: 'sk-SK' });
      const s = await kontext.newPage();
      await s.goto(adresa, { waitUntil: 'networkidle' });
      const text = textBez(await s.locator('#recenzie').textContent());
      over(
        text.includes('4,6 z 5') && text.includes('Všetky recenzie na Google') && (await s.locator('[data-pas]').count()) === 0,
        `${nazov}: bez textov len hodnotenie a tlačidlá, žiadny prázdny pás`,
      );
      await s.addStyleTag({ content: '.hlavicka{position:static!important}' });
      await s.locator('#recenzie').screenshot({ path: path.join(CIEL, `etapa4-skuska-bez-textov-${nazov}.png`) });
      await kontext.close();
    }
  } finally {
    await prehliadac.close();
    server.close();
  }
}

try {
  await vynimky(webkit, TELEFON);
  await vynimky(chromium, POCITAC);
  await mapa();
  await formular();
  await recenzie();
  console.log('\nPrekrývanie – bežné zostavenie');
  await prekryvanie(ADRESA, 'bežné zostavenie');
  await bezTextovRecenzii();
} catch (chyba) {
  over(false, 'kontrola spadla', chyba?.message?.split('\n')[0] ?? String(chyba));
} finally {
  webServer.close();
  zazemie.close();
}

const sprava = [`Kontrola etapy 4 – ${new Date().toLocaleString('sk-SK')}`, '', `V poriadku: ${hotove.length}`, `Problémy: ${problemy.length}`, ...problemy.map((p) => `  ! ${p}`)].join('\n');
await writeFile(path.join(CIEL, 'sprava-etapa4.txt'), sprava);
console.log(`\nV poriadku: ${hotove.length}, problémy: ${problemy.length}`);
process.exit(problemy.length === 0 ? 0 : 1);
