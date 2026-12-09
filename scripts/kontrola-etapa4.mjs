/**
 * KONTROLA ETAPY 4 – rezervácia, mapa, recenzie a výnimky z otváracích hodín
 *
 * Účty majiteľa (Cal.com, Google tabuľka, čísla z Google) ešte nie sú, preto sa
 * všetko overuje na skúšobných údajoch:
 *
 *  1. Výnimky z hodín (kapitola 6.8) na bežnom zostavení (dist/): vzorové tabuľky
 *     zo scripts/vzorky-vynimiek/ servíruje malý server na inej adrese (ako Google,
 *     s povolením CORS) a stránka dostane jeho adresu. Dátum a čas sa nastaví
 *     „naoko“. Overí sa veta v hlavičke, riadok „Mimoriadne“ v kontakte a pätičke,
 *     pás s oznamom – aj pri prázdnej tabuľke, chybe servera a výpadku (> 3 s).
 *     Beží v jadre Safari (telefón) aj v Chrome (počítač).
 *  2. Mapa: pred kliknutím sa nič nesťahuje z Google, po kliknutí je tu mapa.
 *  3. „Zavolajte mi späť“: chybové hlásenia, skúšobný režim a odoslanie (správa
 *     pre službu formulárov sa zachytí, nikam neodíde).
 *  4. Skúšobné zostavenie (test-vystupy/dist-skuska/) s odkazom na verejnú ukážku
 *     Cal.com a so skúšobným hodnotením: kalendár sa načíta až po kliknutí alebo
 *     po príchode cez „Rezervovať“, recenzie sa ukážu so súhrnom. Skúšobné
 *     zostavenie sa nikdy nenasadzuje.
 *
 * Spustenie:  npm run build && npm run kontrola-etapa4
 * Výstup:     snímky `etapa4-*.png` a `sprava-etapa4.txt` v test-vystupy/snimky/
 */
import { chromium, webkit } from 'playwright';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { kontrolaFokusu, kontrolaRozlozenia } from './lib/rozlozenie.mjs';
import { spustServer } from './lib/server-dist.mjs';

const KOREN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(KOREN, 'dist');
const DIST_SKUSKA = path.join(KOREN, 'test-vystupy', 'dist-skuska');
const CIEL = path.join(KOREN, 'test-vystupy', 'snimky');
const VZORKY = path.join(KOREN, 'scripts', 'vzorky-vynimiek');
const ZAKLAD = '/abcdvere-web/';

/** Verejná ukážka Cal.com (účet autorov Cal.com) – len na overenie vloženia. */
const UKAZKA_CAL = 'https://cal.com/rick/get-rick-rolled';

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

if (!existsSync(DIST)) {
  console.error('Chýba zostavený web. Najprv spustite „npm run build“.');
  process.exit(1);
}
await mkdir(CIEL, { recursive: true });

// --- Server so vzorovými tabuľkami (iná adresa ako web, ako pri Google) -----------
const tabulky = http.createServer(async (poziadavka, odpoved) => {
  const subor = new URL(poziadavka.url, 'http://x').pathname.slice(1);
  odpoved.setHeader('Access-Control-Allow-Origin', '*');
  if (subor === 'pomaly.csv') {
    // Výpadok: tabuľka príde až po 6 sekundách – web má čakať najviac 3.
    await cakaj(6000);
    odpoved.end('Od,Do,Stav,Otvorené od,Otvorené do,Oznam\n2026-12-01,2026-12-31,zatvorené,,,Toto sa nesmie ukázať\n');
    return;
  }
  if (subor === 'chyba.csv') {
    odpoved.statusCode = 500;
    odpoved.end('Server Error');
    return;
  }
  try {
    const obsah = readFileSync(path.join(VZORKY, path.basename(subor)));
    odpoved.setHeader('Content-Type', 'text/csv; charset=utf-8');
    odpoved.end(obsah);
  } catch {
    odpoved.statusCode = 404;
    odpoved.end();
  }
});
await new Promise((hotovo) => tabulky.listen(0, '127.0.0.1', hotovo));
const ADRESA_TABULIEK = `http://127.0.0.1:${tabulky.address().port}/`;

const { server: webServer, adresa: ADRESA } = await spustServer(DIST, ZAKLAD);

/** Nová stránka s nastaveným časom a (voliteľne) adresou tabuľky výnimiek. */
async function stranka(prehliadac, obrazovka, { cas, tabulka, cesta = '', cakatNa = 'domcontentloaded' } = {}) {
  const { nazov, ...nastavenie } = obrazovka;
  const kontext = await prehliadac.newContext({ ...nastavenie, locale: 'sk-SK', timezoneId: 'Europe/Bratislava' });
  const s = await kontext.newPage();
  const chyby = [];
  const poziadavky = [];
  s.on('console', (sprava) => sprava.type() === 'error' && chyby.push(sprava.text()));
  s.on('pageerror', (chyba) => chyby.push(chyba.message));
  s.on('request', (p) => poziadavky.push(p.url()));
  if (cas) await s.clock.setFixedTime(new Date(cas));
  if (tabulka !== undefined) {
    // Adresa tabuľky sa podstrčí skôr, než sa spustia skripty stránky (ako keby bola v firma.ts).
    await s.addInitScript((adresa) => {
      document.addEventListener('readystatechange', () => {
        if (document.readyState === 'interactive') document.body.dataset.vynimky = adresa;
      });
    }, tabulka ? ADRESA_TABULIEK + tabulka : '');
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
    tabulka: 'dovolenka.csv',
    cas: '2026-12-28T11:00:00+01:00',
    hlavicka: 'Zatvorené, otvárame vo štvrtok o 9:00',
    riadok: 'Mimoriadne 23. 12. 2026 – 6. 1. 2027: zatvorené',
    oznam: 'Oznam Do 6. januára máme dovolenku. Dopyty vybavujeme e-mailom.',
    snimka: 'dovolenka',
  },
  {
    popis: 'dovolenka, 2. 1. (zvyšok už len zatvorené)',
    tabulka: 'dovolenka.csv',
    cas: '2027-01-02T11:00:00+01:00',
    hlavicka: 'Zatvorené do 6. januára',
    riadok: 'Mimoriadne 23. 12. 2026 – 6. 1. 2027: zatvorené',
    oznam: 'Oznam Do 6. januára máme dovolenku. Dopyty vybavujeme e-mailom.',
  },
  {
    popis: 'Silvester – v tabuľke otvorené 9:00 – 12:00',
    tabulka: 'dovolenka.csv',
    cas: '2026-12-31T10:00:00+01:00',
    hlavicka: 'Dnes otvorené do 12:00',
    riadok: 'Mimoriadne 31. 12.: otvorené 9:00 – 12:00',
    oznam: null,
  },
  {
    popis: 'otvorené vo sviatok (Traja králi)',
    tabulka: 'sviatok.csv',
    cas: '2027-01-06T10:00:00+01:00',
    hlavicka: 'Dnes otvorené do 12:00',
    riadok: 'Mimoriadne 6. 1.: otvorené 9:00 – 12:00',
    oznam: 'Oznam Na Troch kráľov máme otvorené dopoludnia, do 12:00.',
  },
  {
    popis: 'prekrývajúce sa riadky (platí nižší)',
    tabulka: 'prekryv.csv',
    cas: '2027-07-12T11:00:00+02:00',
    hlavicka: 'Dnes otvorené do 13:00',
    riadok: 'Mimoriadne 12. 7.: otvorené 10:00 – 13:00',
    oznam: null,
  },
  {
    popis: 'chybné riadky sa preskočia',
    tabulka: 'chybne.csv',
    cas: '2027-03-15T11:00:00+01:00',
    hlavicka: 'Dnes otvorené do 15:00',
    riadok: 'Mimoriadne 19. 3.: zatvorené',
    oznam: null,
  },
  { popis: 'prázdna tabuľka', tabulka: 'prazdna.csv', cas: '2026-12-09T11:30:00+01:00', hlavicka: 'Dnes otvorené do 15:00', riadok: null, oznam: null },
  { popis: 'chyba servera tabuľky', tabulka: 'chyba.csv', cas: '2026-12-09T11:30:00+01:00', hlavicka: 'Dnes otvorené do 15:00', riadok: null, oznam: null },
  {
    popis: 'výpadok – tabuľka nepríde do 3 sekúnd',
    tabulka: 'pomaly.csv',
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
      const { s, kontext, chyby } = await stranka(prehliadac, obrazovka, { cas: sc.cas, tabulka: sc.tabulka });
      const hned = await stavStranky(s);
      await s.waitForTimeout(sc.pomaly ? 3800 : 1500);
      const stav = await stavStranky(s);
      const kde = `${meno} ${obrazovka.nazov}: ${sc.popis}`;
      over(stav.hlavicka === sc.hlavicka, `${kde} – hlavička „${stav.hlavicka}“`, `čakalo sa „${sc.hlavicka}“`);
      const riadkyOk = stav.riadky.length === 2 && stav.riadky.every((r) => r === sc.riadok);
      over(riadkyOk, `${kde} – riadok pod hodinami v kontakte aj pätičke: ${sc.riadok ? `„${sc.riadok}“` : 'žiadny'}`, JSON.stringify(stav.riadky));
      over(stav.oznam === sc.oznam, `${kde} – pás s oznamom: ${sc.oznam ? `„${sc.oznam}“` : 'žiadny'}`, `je ${JSON.stringify(stav.oznam)}`);
      if (sc.pomaly) over(hned.hlavicka === 'Dnes otvorené do 15:00', `${kde} – stránka hneď ukáže bežné hodiny, nečaká na tabuľku`, hned.hlavicka);
      // Pri chybe servera tabuľky zapíše hlásenie „Failed to load resource“ sám prehliadač – web ho nevie potlačiť.
      const skutocneChyby = sc.tabulka === 'chyba.csv' ? chyby.filter((c) => !c.startsWith('Failed to load resource')) : chyby;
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
    const { s, kontext } = await stranka(prehliadac, obrazovka, { cas: '2026-12-28T11:00:00+01:00', tabulka: 'dovolenka.csv', cesta: 'katalogy/' });
    await s.waitForTimeout(1500);
    const stav = await stavStranky(s);
    over(
      stav.oznam?.includes('dovolenku') && stav.riadky.length === 1 && stav.riadky[0]?.includes('23. 12. 2026'),
      `${meno} ${obrazovka.nazov}: podstránka /katalogy/ – oznam aj riadok v pätičke`,
      JSON.stringify(stav),
    );
    await kontext.close();

    // Bez adresy tabuľky (ako teraz na ostrom webe): žiadne sťahovanie, bežné hodiny.
    const bez = await stranka(prehliadac, obrazovka, { cas: '2026-12-09T11:30:00+01:00', cakatNa: 'networkidle' });
    const stavBez = await stavStranky(bez.s);
    const tabulkaStahovana = bez.poziadavky.some((u) => u.includes('docs.google.com') || u.startsWith(ADRESA_TABULIEK));
    over(!tabulkaStahovana && stavBez.oznam === null && stavBez.riadky.every((r) => r === null), `${meno} ${obrazovka.nazov}: bez adresy tabuľky sa nič nesťahuje a platia bežné hodiny`);
    await bez.kontext.close();
  } finally {
    await prehliadac.close();
  }
}

// =====================================================================================
// 2. Mapa a 3. „Zavolajte mi späť“ (bežné zostavenie, Chrome)
// =====================================================================================
async function mapaAFormular() {
  const prehliadac = await chromium.launch({ channel: 'chrome' });
  try {
    for (const obrazovka of [POCITAC, TELEFON]) {
      console.log(`\nMapa – Chrome ${obrazovka.nazov} px`);
      const { s, kontext, chyby, poziadavky } = await stranka(prehliadac, obrazovka, { cakatNa: 'networkidle' });
      await s.addStyleTag({ content: '.hlavicka{position:static!important}' });
      const ram = s.locator('.mapa:not([hidden]) [data-mapa]');
      await ram.scrollIntoViewIfNeeded();
      await s.waitForTimeout(400);
      over(!poziadavky.some((u) => u.includes('google.com/maps')), `${obrazovka.nazov}: pred kliknutím sa mapa z Google nesťahuje`);
      await s.locator('#showroom').screenshot({ path: path.join(CIEL, `etapa4-mapa-nahlad-${obrazovka.nazov}.png`) });
      // Na počítači myšou, na telefóne klávesnicou (Tab na tlačidlo a Enter).
      if (obrazovka === POCITAC) await ram.locator('[data-mapa-zobraz]').click();
      else {
        await ram.locator('[data-mapa-zobraz]').focus();
        await s.keyboard.press('Enter');
      }
      const mapa = ram.locator('iframe.mapa__google');
      await mapa.waitFor({ timeout: 10000 });
      const src = await mapa.getAttribute('src');
      over(src?.startsWith('https://www.google.com/maps?q=') && src.includes('output=embed'), `${obrazovka.nazov}: po kliknutí je tu mapa Google`, src ?? '');
      over(decodeURIComponent(src ?? '').includes('Čapajevova 9'), `${obrazovka.nazov}: mapa ukazuje súčasnú adresu Čapajevova 9`);
      const fokus = await s.evaluate(() => document.activeElement?.tagName);
      over(fokus === 'IFRAME', `${obrazovka.nazov}: kurzor ostane na mape (nie na začiatku stránky)`, fokus);
      await s.waitForTimeout(3500);
      await s.locator('.mapa:not([hidden])').screenshot({ path: path.join(CIEL, `etapa4-mapa-google-${obrazovka.nazov}.png`) });
      const parkovanie = await s.evaluate(() => [...document.querySelectorAll('.mapa:not([hidden]) .mapa__parkovanie')].length);
      over(parkovanie === 0, `${obrazovka.nazov}: pri čísle 9 sa parkovanie pri mape nespomína`);
      over(chyby.length === 0, `${obrazovka.nazov}: bez chýb v konzole`, chyby.slice(0, 2).join(' | '));
      await kontext.close();
    }

    console.log('\n„Zavolajte mi späť“ – Chrome 390 px');
    const { s, kontext, chyby } = await stranka(prehliadac, TELEFON, { cakatNa: 'networkidle' });
    const F = '#rezervacia [data-spatne]';
    await s.locator(F).scrollIntoViewIfNeeded();
    over((await s.locator(`${F} [data-spatne-skuska]`).count()) === 1, 'bez kľúča formulára jasne hlási skúšobný režim');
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
    over(skuska?.startsWith('Skúšobný režim') && skuska.includes('Zavolajte mi späť – Skúška Kontroly'), 'skúšobný režim: nič neodošle a povie to', skuska ?? '');
    await snimka(s, 'zavolajte-skuska-390');
    await kontext.close();

    // Odoslanie s kľúčom: správa pre službu formulárov sa zachytí a skontroluje.
    const druha = await stranka(prehliadac, POCITAC, { cakatNa: 'networkidle' });
    const poslane = [];
    await druha.s.route('https://api.web3forms.com/submit', (p) => {
      poslane.push(JSON.parse(p.request().postData() ?? '{}'));
      p.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true}' });
    });
    await druha.s.$eval(F, (f) => (f.dataset.kluc = 'skusobny-kluc'));
    await druha.s.fill(`${F} [name="meno"]`, 'Skúška Kontroly');
    await druha.s.fill(`${F} [name="telefon"]`, '0900 123 456');
    await druha.s.check(`${F} [name="suhlas"]`);
    await druha.s.waitForTimeout(3100);
    await druha.s.locator(`${F} [data-spatne-odoslat]`).click();
    await druha.s.waitForTimeout(600);
    const sprava = await druha.s.locator(`${F} [data-spatne-sprava]`).textContent();
    const telo = poslane[0] ?? {};
    over(
      poslane.length === 1 && telo.subject === 'Zavolajte mi späť – Skúška Kontroly' && telo['Telefón'] === '0900 123 456' && telo.access_key === 'skusobny-kluc',
      'odoslanie: službe formulárov ide predmet „Zavolajte mi späť – meno“, telefón a kľúč',
      JSON.stringify(telo).slice(0, 200),
    );
    over(sprava?.startsWith('Ďakujeme.'), 'po odoslaní poďakovanie', sprava ?? '');
    await druha.s.locator('#rezervacia').screenshot({ path: path.join(CIEL, 'etapa4-zavolajte-odoslane-1440.png') });
    over(chyby.length + druha.chyby.length === 0, 'formulár bez chýb v konzole', [...chyby, ...druha.chyby].slice(0, 2).join(' | '));
    await druha.kontext.close();
  } finally {
    await prehliadac.close();
  }
}

// =====================================================================================
// Prekrývanie na celej hlavnej stránke v Chrome (Safari kontroluje kontrola-safari.mjs)
// =====================================================================================
const SIRKY = [
  { nazov: '360', viewport: { width: 360, height: 640 }, isMobile: true, hasTouch: true },
  { nazov: '768', viewport: { width: 768, height: 1024 }, isMobile: true, hasTouch: true },
  { nazov: '1440', viewport: { width: 1440, height: 900 } },
];

async function prekryvanie(adresa, popis, otvorKalendar = false) {
  const prehliadac = await chromium.launch({ channel: 'chrome' });
  try {
    for (const { nazov, ...nastavenie } of SIRKY) {
      const kontext = await prehliadac.newContext({ ...nastavenie, locale: 'sk-SK', reducedMotion: 'reduce' });
      const s = await kontext.newPage();
      await s.goto(adresa, { waitUntil: 'networkidle' });
      if (otvorKalendar) {
        await s.locator('[data-kalendar-otvor]').click();
        await s.waitForFunction(() => !document.querySelector('[data-kalendar-nacitava]'), null, { timeout: 25000 }).catch(() => {});
      }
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
// 4. Skúšobné zostavenie: kalendár Cal.com a recenzie so súhrnom
// =====================================================================================
const SKUSKA = {
  rezervaciaUrl: UKAZKA_CAL,
  hodnotenie: {
    hodnotenie: 4.5,
    pocet: 12,
    stavK: '2026-12-10',
    recenzie: [
      { meno: 'Skúška Prvá', hviezdicky: 5, text: 'SKÚŠOBNÝ TEXT – nie je to skutočná recenzia. Slúži len na kontrolu vzhľadu dlhšieho textu na viac riadkov.', datum: '2026-11-20' },
      { meno: 'Skúška Druhá', hviezdicky: 4, text: 'SKÚŠOBNÝ TEXT – krátka recenzia.', datum: '2026-10-02' },
      { meno: 'Skúška Tretia', hviezdicky: 5, text: 'SKÚŠOBNÝ TEXT – tretia ukážka, aby bolo vidno mriežku kariet.', datum: '2026-09-15' },
    ],
  },
};

async function skusobneZostavenie() {
  console.log('\nSkúšobné zostavenie (odkaz na ukážku Cal.com, skúšobné hodnotenie) – nenasadzuje sa');
  const vysledok = spawnSync('npx astro build --outDir test-vystupy/dist-skuska', {
    cwd: KOREN,
    env: { ...process.env, ABC_SKUSKA: JSON.stringify(SKUSKA) },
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
      const kontext = await prehliadac.newContext({ ...nastavenie, locale: 'sk-SK', timezoneId: 'Europe/Bratislava' });
      const s = await kontext.newPage();
      const poziadavky = [];
      const chyby = [];
      s.on('request', (p) => poziadavky.push(p.url()));
      s.on('pageerror', (e) => chyby.push(e.message));
      await s.goto(adresa, { waitUntil: 'networkidle' });
      await s.addStyleTag({ content: '.hlavicka{position:static!important}' });

      // Recenzie so súhrnom
      const recenzie = s.locator('#recenzie');
      await recenzie.scrollIntoViewIfNeeded();
      const textRecenzii = textBez(await recenzie.textContent());
      over(textRecenzii.includes('4,5 z 5') && textRecenzii.includes('12 hodnotení na Google · stav k 10. 12. 2026'), `${nazov}: súhrn „4,5 z 5, 12 hodnotení, stav k 10. 12. 2026“`, textRecenzii.slice(0, 120));
      over((await s.locator('#recenzie .recenzia').count()) === 3 && textRecenzii.includes('Zdroj: Google'), `${nazov}: tri recenzie a uvedený zdroj Google`);
      const rozlozenie = await s.evaluate(kontrolaRozlozenia, {});
      over(rozlozenie.length === 0, `${nazov}: s recenziami a kalendárom sa nič neprekrýva`, rozlozenie.slice(0, 3).join(' | '));
      await recenzie.screenshot({ path: path.join(CIEL, `etapa4-skuska-recenzie-${nazov}.png`) });

      // Kalendár: pred kliknutím nič z Cal.com
      const sekcia = s.locator('#rezervacia');
      await sekcia.scrollIntoViewIfNeeded();
      await s.waitForTimeout(500);
      over(!poziadavky.some((u) => u.includes('cal.com')), `${nazov}: pred kliknutím sa z Cal.com nič nesťahuje`);
      await sekcia.screenshot({ path: path.join(CIEL, `etapa4-skuska-kalendar-nahlad-${nazov}.png`) });
      await s.locator('[data-kalendar-otvor]').click();
      const pripraveny = await s
        .waitForFunction(() => !document.querySelector('[data-kalendar-nacitava]') && !!document.querySelector('[data-kalendar-miesto] iframe'), null, { timeout: 25000 })
        .then(() => true)
        .catch(() => false);
      over(pripraveny, `${nazov}: po kliknutí sa kalendár Cal.com načíta`);
      await s.waitForTimeout(2500);
      const ramec = s.frames().find((f) => f !== s.mainFrame() && f.url().includes('cal.com'));
      const textKalendara = ramec ? textBez(await ramec.evaluate(() => document.body.innerText)) : '';
      over(/Dostupné|Dnes/.test(textKalendara), `${nazov}: kalendár hovorí po slovensky`, textKalendara.slice(0, 80));
      over(textKalendara.includes('Europe/Bratislava'), `${nazov}: kalendár ukazuje časové pásmo Europe/Bratislava`);
      const sirkaKalendara = await s.$eval('[data-kalendar-miesto] iframe', (r) => Math.round(r.getBoundingClientRect().width));
      if (nazov === '1440') over(sirkaKalendara >= 900, `${nazov}: otvorený kalendár má celú šírku (mesiac a časy vedľa seba)`, `${sirkaKalendara} px`);
      await s.locator('.kontakt__rezervacia').evaluate((e) => e.scrollIntoView());
      await s.waitForTimeout(500);
      await s.screenshot({ path: path.join(CIEL, `etapa4-skuska-kalendar-${nazov}.png`) });
      over(chyby.length === 0, `${nazov}: bez chýb skriptu na stránke`, chyby.slice(0, 2).join(' | '));
      await kontext.close();
    }

    // Príchod cez „Rezervovať“ (adresa s #rezervacia): kalendár sa načíta sám.
    const kontext = await prehliadac.newContext({ viewport: { width: 1440, height: 900 }, locale: 'sk-SK' });
    const s = await kontext.newPage();
    await s.goto(`${adresa}#rezervacia`, { waitUntil: 'domcontentloaded' });
    const sam = await s
      .waitForFunction(() => !!document.querySelector('[data-kalendar-miesto] iframe'), null, { timeout: 25000 })
      .then(() => true)
      .catch(() => false);
    over(sam, 'príchod cez „Rezervovať“ (#rezervacia): kalendár sa načíta bez ďalšieho kliknutia');
    await kontext.close();
  } finally {
    await prehliadac.close();
    server.close();
  }

  const { server: server3, adresa: adresa3 } = await spustServer(DIST_SKUSKA, ZAKLAD);
  await prekryvanie(adresa3, 'skúšobné zostavenie s otvoreným kalendárom', true).finally(() => server3.close());

  // Jadro Safari: náhľad kalendára a recenzie bez prekrývania (kalendár sa tu nenačítava –
  // skúšobné jadro WebKit pre Windows na stránke Cal.com zamŕza).
  const { server: server2, adresa: adresa2 } = await spustServer(DIST_SKUSKA, ZAKLAD);
  const safari = await webkit.launch();
  try {
    const { nazov, ...nastavenie } = TELEFON;
    const kontext = await safari.newContext({ ...nastavenie, locale: 'sk-SK' });
    const s = await kontext.newPage();
    await s.goto(adresa2, { waitUntil: 'load' });
    await s.waitForTimeout(800);
    const rozlozenie = await s.evaluate(kontrolaRozlozenia, {});
    over(rozlozenie.length === 0, `Safari (WebKit) ${nazov}: náhľad kalendára a recenzie – nič sa neprekrýva`, rozlozenie.slice(0, 3).join(' | '));
    await kontext.close();
  } finally {
    await safari.close();
    server2.close();
  }
}

try {
  await vynimky(webkit, TELEFON);
  await vynimky(chromium, POCITAC);
  await mapaAFormular();
  console.log('\nPrekrývanie – bežné zostavenie');
  await prekryvanie(ADRESA, 'bežné zostavenie');
  await skusobneZostavenie();
} catch (chyba) {
  over(false, 'kontrola spadla', chyba?.message?.split('\n')[0] ?? String(chyba));
} finally {
  webServer.close();
  tabulky.close();
}

const sprava = [`Kontrola etapy 4 – ${new Date().toLocaleString('sk-SK')}`, '', `V poriadku: ${hotove.length}`, `Problémy: ${problemy.length}`, ...problemy.map((p) => `  ! ${p}`)].join('\n');
await writeFile(path.join(CIEL, 'sprava-etapa4.txt'), sprava);
console.log(`\nV poriadku: ${hotove.length}, problémy: ${problemy.length}`);
process.exit(problemy.length === 0 ? 0 : 1);
