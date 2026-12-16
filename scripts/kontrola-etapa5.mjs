/**
 * KONTROLA ETAPY 5 – rezervácia návštevy, zoznam dopytu, formuláre, hodiny a správa webu
 *
 * Zostaví skúšobnú verziu webu napojenú na skúšobné zázemie (skutočný Postgres v tomto
 * počítači, scripts/zazemie/) a prejde ju ako zákazník aj ako majiteľ. Po každom kroku sa
 * pozrie priamo do databázy, či sa stalo to, čo sa malo. Na internet sa nič neposiela,
 * všetky mená sú vymyslené a databáza sa po skúške zmaže.
 *
 * Beží v Chrome (počítač) aj v jadre Safari (telefón).
 *
 * Spustenie:  npm run kontrola-etapa5            (všetko, asi 12 minút)
 *             npm run kontrola-etapa5 -- vzhlad  (len vybrané časti, názvy sú dole v súbore)
 * Výstup:     snímky `etapa5-*.png` v test-vystupy/snimky/
 */
import { chromium, webkit } from 'playwright';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { kontrolaFokusu, kontrolaRozlozenia } from './lib/rozlozenie.mjs';
import { spustServer } from './lib/server-dist.mjs';
import { SPRAVCA } from './zazemie/databaza.mjs';
import { desifruj, spustOdosielatela, vymyslenyTelefon } from './zazemie/odosielatel.mjs';
import { spustZazemie, UCET, UCET_CUDZI, VEREJNY_KLUC } from './zazemie/server.mjs';
import { DIST, KOREN, zostavSoZazemim } from './zazemie/zostav.mjs';

const CIEL = path.join(KOREN, 'test-vystupy', 'snimky');
const POCITAC = { nazov: '1440', viewport: { width: 1440, height: 900 } };
const TELEFON = { nazov: '390', viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
/** Štvrtok 10. 12. 2026 ráno – „dnes“ celej skúšky. */
const TERAZ = '2026-12-10T08:00:00+01:00';

await mkdir(CIEL, { recursive: true });
console.log('Zostavujem skúšobnú verziu webu…');
zostavSoZazemim();

const problemy = [];
let vPoriadku = 0;
let kde = '';
function over(podmienka, popis, podrobnosti = '') {
  if (podmienka) {
    vPoriadku++;
    console.log(`  ✓ ${popis}`);
  } else {
    const detail = typeof podrobnosti === 'string' ? podrobnosti : JSON.stringify(podrobnosti);
    problemy.push(`${kde}: ${popis}${detail ? ` – ${detail}` : ''}`);
    console.log(`  ! ${popis}${detail ? ` – ${detail}` : ''}`);
  }
}
function cast(nazov) {
  kde = nazov;
  console.log(`\n${nazov}`);
}

const z = await spustZazemie();
const { server: webServer, adresa: WEB } = await spustServer(DIST, '/abcdvere-web/');
const SPRAVA = `${WEB}sprava/`;

const db = async (sql, ...hodnoty) => (await z.db.pool.query(sql, hodnoty)).rows;
const jedno = async (sql, ...hodnoty) => Object.values((await db(sql, ...hodnoty))[0] ?? {})[0];
const pocet = async (tabulka, kde = 'true') => Number(await jedno(`select count(*) from ${tabulka} where ${kde}`));
const akoMajitel = (f, p) => z.db.rpc(f, p, { kto: SPRAVCA, teraz: TERAZ });
/** Čakanie na to, kým databáza ukáže očakávanú vec (najviac 5 sekúnd). */
async function kym(podmienka) {
  for (let i = 0; i < 50; i++) {
    if (await podmienka()) return true;
    await new Promise((r) => setTimeout(r, 100));
  }
  return false;
}

/** Vráti databázu do počiatočného stavu. */
async function vycisti({ kapacita = 2 } = {}) {
  await db('truncate public.rezervacie, public.dopyty, public.vynimky, public.blokovania, public.mimoriadne, interne.pokusy, interne.emaily restart identity');
  await db(
    `update public.nastavenia set kapacita = $1, rezervacie_zapnute = true, pozastavene = null, dlzka_min = 45, predstih_min = 180, dni_dopredu = 21,
     obnovene = $2::timestamptz - interval '1 day', posledna_kontrola = $2 where id`,
    kapacita,
    TERAZ,
  );
  await akoMajitel('sprava_hodiny', { hodiny: [{ den: 1, od: '10:00', do: '15:00' }, ...[2, 3, 4, 5].map((den) => ({ den, od: '9:00', do: '15:00' })), { den: 6 }, { den: 7 }] });
  Object.assign(z.stav, { vypadok: false, meskanie: 0, teraz: TERAZ, platnostS: 3600, volania: [], listy: [] });
}

let telefonKolko = 100;
const noveCislo = () => `0900 000 ${telefonKolko++}`;
/** Rezervácia od vymysleného zákazníka, zapísaná rovno do databázy. */
const zakaznik = (p = {}) =>
  z.db.rpc(
    'rezervuj',
    { den: '2026-12-17', cas: '10:30', meno: 'Ján Vzorový', telefon: noveCislo(), zaujem: '', suhlas: true, trvanie: 9000, zariadenie: crypto.randomUUID(), ...p },
    { teraz: TERAZ, ip: `10.0.${telefonKolko % 250}.1` },
  );

let poslednaStranka = null;
/** Nová stránka s nastaveným časom; zbiera chyby z konzoly. */
async function stranka(prehliadac, obrazovka, adresa, { moznosti = {}, cakatNa = 'networkidle' } = {}) {
  const { nazov, ...nastavenie } = obrazovka;
  const kontext = await prehliadac.newContext({ ...nastavenie, locale: 'sk-SK', timezoneId: 'Europe/Bratislava', ...moznosti });
  const s = await kontext.newPage();
  poslednaStranka = s;
  const chyby = [];
  s.on('console', (m) => m.type() === 'error' && chyby.push(m.text()));
  s.on('pageerror', (e) => chyby.push(e.message));
  s.on('dialog', (d) => {
    chyby.push(`okno prehliadača: ${d.message()}`);
    void d.dismiss();
  });
  await s.clock.install({ time: new Date(TERAZ) });
  await s.goto(adresa, { waitUntil: cakatNa });
  return { s, kontext, chyby };
}
const snimka = (s, nazov) => s.screenshot({ path: path.join(CIEL, `etapa5-${nazov}.png`), fullPage: true });
/** Len to, čo je na obrazovke (okno s dopytom je cez celú výšku). */
const snimka2 = async (s, nazov) => {
  await s.waitForTimeout(400);
  await s.screenshot({ path: path.join(CIEL, `etapa5-${nazov}.png`) });
};
const pretecenie = (s) => s.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const bezSietovych = (chyby) => chyby.filter((c) => !/Failed to load resource|access control checks|due to access control|Load failed|net::ERR/.test(c));

// --- Pomôcky rezervácie ----------------------------------------------------------------------
const panel = (s, nazov) => s.locator(`[data-panel="${nazov}"]`);
const cakajPanel = (s, nazov) => panel(s, nazov).waitFor({ state: 'visible', timeout: 6000 });
const U = '[data-panel="udaje"]';

async function vyberTermin(s, den = '2026-12-17', cas = '10:30') {
  await s.click(`[data-den="${den}"]`);
  await s.click(`[data-casy] [data-cas="${cas}"]`);
  await cakajPanel(s, 'udaje');
}
async function vyplnUdaje(s, { meno = 'Ján Vzorový', telefon = noveCislo() } = {}) {
  await s.fill(`${U} [name=meno]`, meno);
  await s.fill(`${U} [name=telefon]`, telefon);
  await s.check(`${U} [name=suhlas]`);
  await s.clock.fastForward(4000); // človek formulár vypĺňa dlhšie než 3 sekundy
}
const odosli = (s) => s.click('[data-odoslat]');

// =====================================================================================
// 1. Rezervácia očami zákazníka
// =====================================================================================
async function rezervacia(prehliadac, obrazovka, meno) {
  cast(`Rezervácia – ${meno}, ${obrazovka.nazov} px`);
  await vycisti();
  {
    const { s, kontext, chyby } = await stranka(prehliadac, obrazovka, WEB);
    over(!z.stav.volania.includes('/rest/v1/rpc/volne_terminy'), 'na úvodnej obrazovke sa termíny ešte nesťahujú (rýchlosť)');
    await s.locator('[data-rezervacia]').scrollIntoViewIfNeeded();
    await cakajPanel(s, 'den');
    over((await s.locator('[data-den]').count()) === 21, 'ukáže sa 21 dní');
    over((await s.locator('[data-den]:enabled').count()) === 13, 'voľných je 13 dní (bez víkendov a sviatkov)', await s.locator('[data-den]:enabled').count());
    for (const den of ['2026-12-12', '2026-12-24', '2026-12-25']) over(await s.locator(`[data-den="${den}"]`).isDisabled(), `${den} sa nedá vybrať (víkend alebo sviatok)`);
    over((await s.locator('[data-den="2026-12-17"]').getAttribute('aria-label')) === 'štvrtok 17. decembra', 'čítačka prečíta celý dátum');

    // Len klávesnicou.
    await s.locator('[data-den="2026-12-17"]').focus();
    await s.keyboard.press('Enter');
    await cakajPanel(s, 'cas');
    over((await s.evaluate(() => document.activeElement?.hasAttribute('data-zvoleny-den'))) === true, 'po výbere dňa pokračuje ovládanie na časoch');
    over((await s.locator('[data-casy] [data-cas]').allTextContents()).join(' ') === '9:00 9:45 10:30 11:15 12:00 12:45 13:30 14:15', 'ponúka časy podľa hodín a dĺžky návštevy');
    await s.locator('[data-casy] [data-cas="10:30"]').focus();
    await s.keyboard.press('Enter');
    await cakajPanel(s, 'udaje');

    await odosli(s);
    const hlasenia = await s.$$eval(`${U} [data-chyba]:not([hidden])`, (p) => p.map((e) => e.dataset.chyba).join(','));
    over(hlasenia === 'meno,telefon,suhlas', 'prázdny formulár: hlásenia pri mene, telefóne a súhlase', hlasenia);
    await s.waitForTimeout(600);
    const fokus = await s.evaluate(kontrolaFokusu);
    over(fokus === '', 'kurzor skočí na prvé chybné pole a nič ho nezakrýva', fokus);

    await s.click('[data-panel="udaje"] [data-spat="cas"]');
    await s.click('[data-casy] [data-cas="11:15"]');
    over((await s.locator('[data-zvoleny-termin]').textContent()) === 'Štvrtok 17. decembra o 11:15', 'termín sa dá zmeniť');
    await vyplnUdaje(s, { meno: 'Ján Vzorový', telefon: '+421 900 123 456' });
    await s.fill(`${U} [name=zaujem]`, 'Biele dvere, 4 kusy');
    await odosli(s);
    await cakajPanel(s, 'hotovo');
    const veta = (await s.locator('.rez__veta').textContent()).replace(/\s+/g, ' ').trim();
    over(veta === 'Termín je rezervovaný: štvrtok 17. decembra o 11:15. Tešíme sa na vás na Čapajevovej 9.', 'potvrdenie s dňom, časom a adresou', veta);
    const [r] = await db('select * from public.rezervacie');
    over((await pocet('public.rezervacie')) === 1 && r.meno === 'Ján Vzorový' && r.telefon_cislo === '+421900123456' && r.zaciatok.toISOString() === '2026-12-17T10:15:00.000Z', 'v databáze je presne táto rezervácia', r);

    const ics = await s.evaluate(async () => (await fetch(document.querySelector('[data-kalendar]').href)).text());
    const riadky = ics.replaceAll('\r\n ', '').split('\r\n');
    over(
      riadky.includes('DTSTART:20261217T101500Z') && riadky.includes('DTEND:20261217T110000Z') && riadky.includes('LOCATION:Čapajevova 9\\, 080 01 Prešov') && ics.includes('END:VCALENDAR\r\n'),
      'súbor do kalendára má správny čas, koniec aj miesto',
      riadky,
    );
    const zrusovaci = riadky.find((x) => x.startsWith('DESCRIPTION:Tel'))?.match(/#zrusit=[\w-]+/)?.[0];
    over(zrusovaci === `#zrusit=${r.kod}`, 'v kalendári je odkaz na zrušenie', zrusovaci ?? '');
    over(ics.split('\r\n').every((x) => Buffer.byteLength(x) <= 75), 'riadky súboru nie sú dlhšie, než kalendáre dovolia');
    over((await s.getAttribute('[data-navigovat]', 'href'))?.startsWith('https://www.google.com/maps/dir/'), '„Navigovať“ vedie do máp');
    over(bezSietovych(chyby).length === 0 && chyby.length === 0, 'bez chýb v konzole', chyby.slice(0, 2));
    await snimka(s, `rezervacia-hotovo-${obrazovka.nazov}`);

    // Návrat na web: pripomenutie a zrušenie.
    await s.goto(`${WEB}#rezervacia`, { waitUntil: 'networkidle' });
    await s.reload({ waitUntil: 'networkidle' });
    await cakajPanel(s, 'den');
    over((await s.locator('[data-moj]').isVisible()) && (await s.locator('[data-moj-kedy]').textContent()).includes('11:15'), 'pri ďalšej návšteve web pripomenie rezervovaný termín');
    await s.click('[data-moj-zrusit]');
    await cakajPanel(s, 'zrusit');
    await s.click('[data-zrusit-nie]');
    await cakajPanel(s, 'den');
    over((await jedno('select stav from public.rezervacie')) === 'potvrdena', '„Nechať tak“ termín nezruší');
    await s.click('[data-moj-zrusit]');
    await s.click('[data-zrusit-ano]');
    await s.locator('[data-zrusit-nadpis]', { hasText: 'Termín je zrušený' }).waitFor();
    const [po] = await db('select * from public.rezervacie');
    over(po.stav === 'zrusena' && po.zrusil === 'zakaznik' && po.videne === false, 'zrušenie sa zapíše a majiteľ ho uvidí ako novinku');
    await kontext.close();
  }

  // Odkaz na zrušenie z kalendára, otvorený v inom zariadení.
  {
    const { kod } = await zakaznik();
    const { s, kontext } = await stranka(prehliadac, obrazovka, `${WEB}#zrusit=${kod}`);
    await cakajPanel(s, 'zrusit');
    over((await s.locator('[data-zrusit-nadpis]').textContent()).includes('štvrtok 17. decembra o 10:30') && !s.url().includes(kod), 'odkaz z kalendára nájde termín a kód zmizne z adresy', s.url());
    await s.click('[data-zrusit-ano]');
    over(await kym(async () => (await pocet('public.rezervacie', `kod = '${kod}' and stav = 'zrusena'`)) === 1), 'termín sa dá zrušiť aj z iného zariadenia');
    await s.goto(`${WEB}?x#zrusit=11111111-1111-4111-8111-111111111111`, { waitUntil: 'networkidle' });
    await cakajPanel(s, 'zrusit');
    over((await s.locator('[data-zrusit-nadpis]').textContent()) === 'Takýto termín sme nenašli.', 'vymyslený kód nič nenájde');
    await kontext.close();
  }

  // Niekto bol rýchlejší.
  {
    await vycisti({ kapacita: 1 });
    const { s, kontext } = await stranka(prehliadac, obrazovka, `${WEB}#rezervacia`);
    await cakajPanel(s, 'den');
    await vyberTermin(s);
    await vyplnUdaje(s, { meno: 'Pomalý Zákazník' });
    await zakaznik();
    await odosli(s);
    await s.locator('[data-hlasenie]').waitFor({ state: 'visible' });
    over((await s.locator('[data-hlasenie-text]').textContent()) === 'Tento termín si práve niekto rezervoval. Vyberte si, prosím, iný.', 'obsadený termín: zrozumiteľné hlásenie');
    over((await s.inputValue(`${U} [name=meno]`)) === 'Pomalý Zákazník', 'vyplnené údaje ostanú');
    over((await s.locator('[data-ine-casy] [data-cas="10:30"]').count()) === 0 && (await s.locator('[data-ine-casy] [data-cas]').count()) === 7, 'hneď ponúkne ostatné časy toho dňa');
    await snimka(s, `rezervacia-obsadene-${obrazovka.nazov}`);
    await s.click('[data-ine-casy] [data-cas="12:00"]');
    await odosli(s);
    await cakajPanel(s, 'hotovo');
    over((await pocet('public.rezervacie', "stav = 'potvrdena'")) === 2, 'iný čas sa dá rezervovať na dve kliknutia');
    await kontext.close();
  }

  // Výpadky.
  {
    await vycisti();
    z.stav.vypadok = true;
    const { s, kontext } = await stranka(prehliadac, obrazovka, `${WEB}#rezervacia`);
    await cakajPanel(s, 'vypadok');
    over((await panel(s, 'vypadok').textContent()).includes('Zavolajte nám na 0918 729 707') && (await s.locator('[data-nahrada] [data-spatne]').isVisible()), 'výpadok: telefón a formulár „Zavolajte mi späť“');
    over((await s.locator('[data-panel="den"]').isHidden()) && (await s.locator('.kontakt__hodiny').isVisible()), 'výpadok: zvyšok stránky funguje ďalej');
    await snimka(s, `rezervacia-vypadok-${obrazovka.nazov}`);
    z.stav.vypadok = false;
    await s.click('[data-znova]');
    await cakajPanel(s, 'den');
    over(true, '„Skúsiť znova“ po výpadku načíta termíny');

    // Odpoveď sa stratí po ceste: zákazník klikne znova, druhá rezervácia nesmie vzniknúť.
    await vyberTermin(s);
    await vyplnUdaje(s, { meno: 'Slabý Signál' });
    let prvy = true;
    await s.route('**/rpc/rezervuj', async (cesta) => {
      if (!prvy || cesta.request().method() !== 'POST') return cesta.continue();
      prvy = false;
      await cesta.fetch();
      await cesta.abort();
    });
    await odosli(s);
    await s.locator('[data-hlasenie-text]', { hasText: 'nepodarilo odoslať' }).waitFor();
    over((await pocet('public.rezervacie')) === 1, '(stratená odpoveď: rezervácia v databáze už je)');
    await odosli(s);
    await cakajPanel(s, 'hotovo');
    over((await pocet('public.rezervacie')) === 1, 'opakované kliknutie po výpadku nevyrobí druhú rezerváciu');
    await kontext.close();
  }

  // Vypnuté rezervácie, limit, robot.
  {
    await vycisti();
    const { s, kontext } = await stranka(prehliadac, obrazovka, `${WEB}#rezervacia`);
    await cakajPanel(s, 'den');
    for (const cas of ['9:00', '9:45', '10:30']) {
      await vyberTermin(s, '2026-12-18', cas);
      await vyplnUdaje(s);
      await odosli(s);
      await cakajPanel(s, 'hotovo');
      await s.reload({ waitUntil: 'networkidle' });
      await cakajPanel(s, 'den');
    }
    await vyberTermin(s, '2026-12-18', '12:00');
    await vyplnUdaje(s);
    await odosli(s);
    await s.locator('[data-hlasenie-text]', { hasText: 'už viac termínov' }).waitFor();
    over((await pocet('public.rezervacie')) === 3, 'štvrtú rezerváciu v ten istý deň z toho istého prehliadača odmietne');

    await s.reload({ waitUntil: 'networkidle' });
    await cakajPanel(s, 'den');
    await vyberTermin(s, '2026-12-18', '12:00');
    await vyplnUdaje(s, { meno: 'Robot' });
    await s.evaluate(() => (document.querySelector('#rez-web').value = 'http://spam'));
    await odosli(s);
    await cakajPanel(s, 'hotovo');
    over((await pocet('public.rezervacie', "meno = 'Robot'")) === 0, 'robot (vyplnené skryté pole) si myslí, že uspel, ale nič nevzniklo');

    await akoMajitel('sprava_nastav', { rezervacie_zapnute: false });
    await s.reload({ waitUntil: 'networkidle' });
    await cakajPanel(s, 'vypnute');
    over(await s.locator('[data-nahrada] [data-spatne]').isVisible(), 'vypnuté rezervácie: telefón a „Zavolajte mi späť“');
    await kontext.close();
  }
}

/** Viac ľudí naraz v skutočných oknách prehliadača. */
async function subeznost(prehliadac) {
  cast('Súbeh – 6 ľudí klikne naraz na ten istý čas, voľné sú 2 miesta');
  await vycisti({ kapacita: 2 });
  const okna = await Promise.all(
    Array.from({ length: 6 }, async (_, i) => {
      const o = await stranka(prehliadac, { nazov: '390', viewport: { width: 390, height: 844 } }, `${WEB}#rezervacia`);
      await cakajPanel(o.s, 'den');
      await vyberTermin(o.s);
      await vyplnUdaje(o.s, { meno: `Človek ${i + 1}` });
      return o;
    }),
  );
  await Promise.all(okna.map(({ s }) => odosli(s)));
  const vysledky = await Promise.all(
    okna.map(async ({ s }) => {
      await s.locator('[data-panel="hotovo"]:visible, [data-hlasenie]:visible').first().waitFor();
      return panel(s, 'hotovo').isVisible();
    }),
  );
  over(vysledky.filter(Boolean).length === 2 && (await pocet('public.rezervacie')) === 2, 'termín dostanú práve dvaja, ostatní slušné hlásenie', vysledky);
  await Promise.all(okna.map(({ kontext }) => kontext.close()));
}

// =====================================================================================
// 2. Zoznam dopytu
// =====================================================================================
const rovnake = (a, b) => {
  const zorad = (x) => JSON.stringify(x, (k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v));
  return zorad(a) === zorad(b);
};

/** Údaje zákazníka v dopyte; okrem odoslania vyplní všetko. */
async function vyplnDopyt(s, udaje = {}, montaz = 'áno') {
  const vsetky = { mesto: 'Prešov', meno: 'Ján Vzorový', telefon: noveCislo(), ...udaje };
  for (const [pole, hodnota] of Object.entries(vsetky)) await s.fill(`[data-cast="udaje"] [name="${pole}"]`, hodnota);
  await s.click(`label:has([name="montaz"][value="${montaz}"])`);
  await s.check('[data-cast="udaje"] [name="suhlas"]');
  await s.clock.fastForward(4000);
}

const cisloDopytu = async (s) => ((await s.locator('[data-dopyt-pocitadlo] [data-dopyt-pocet]').isVisible()) ? s.locator('[data-dopyt-pocitadlo] [data-dopyt-pocet]').textContent() : '');
const ulozenyZoznam = (s) => s.evaluate(() => localStorage.getItem('abc-dopyt'));

async function zoznamDopytu(prehliadac, obrazovka, meno) {
  cast(`Zoznam dopytu, pridávanie – ${meno}, ${obrazovka.nazov} px`);
  await vycisti();
  const naPocitaci = obrazovka === POCITAC;
  const { s, kontext, chyby } = await stranka(prehliadac, obrazovka, `${WEB}skladom/`);
  const okno = s.locator('[data-dopyt-okno]');
  const jeOtvorene = () => okno.evaluate((e) => e.open);
  const karta = (model) => s.locator(`[data-karta][data-model="${model}"]`);
  const pridat = (model) => karta(model).locator('[data-pridat]');
  const napis = (model) => karta(model).locator('[data-pridat-text]').textContent();
  const riadky = () => s.locator('[data-polozky] > li');
  const zavri = async () => {
    await s.keyboard.press('Escape');
    await s.waitForFunction(() => !document.querySelector('[data-dopyt-okno]').open);
  };

  over((await cisloDopytu(s)) === '' && (await napis('Negra pokoj')) === 'Pridať do dopytu', 'prázdny dopyt: v hlavičke bez čísla');
  await pridat('Negra pokoj').click();
  await okno.waitFor({ state: 'visible' });
  over((await riadky().count()) === 1 && (await riadky().first().textContent()).includes('Negra pokoj'), 'prvé dvere otvoria dopyt hneď');
  over(naPocitaci ? (await s.evaluate(() => document.activeElement.name)) === 'mesto' : (await s.evaluate(() => document.activeElement.tagName)) === 'H2', naPocitaci ? 'kurzor je v prvom poli' : 'na telefóne nevyskočí klávesnica');
  over(await riadky().first().locator('img').evaluate((i) => i.complete && i.naturalWidth > 0), 'pri dverách je ich obrázok');
  over((await s.locator('[data-dopyt-okno] [data-dopyt]').count()) === 1, 'formulár je v okne');
  await snimka2(s, `dopyt-jedny-${obrazovka.nazov}`);
  await zavri();
  over((await cisloDopytu(s)) === '1' && (await s.getAttribute('[data-dopyt-pocitadlo]', 'aria-label')) === 'Dopyt, 1 položka', 'v hlavičke je číslo 1');
  over((await napis('Negra pokoj')) === 'V dopyte', 'na karte je „V dopyte“');
  over(await pridat('Negra pokoj').evaluate((e) => e === document.activeElement), 'po zatvorení sa kurzor vráti na kartu');
  over((await s.locator('.sekcia__dopyt [data-dopyt]').count()) === 1, 'formulár sa vráti na stránku');

  // Iný dekor sú iné dvere.
  const vzorky = karta('Negra pokoj').locator('[data-vzorka]');
  await vzorky.nth(1).click();
  over((await napis('Negra pokoj')) === 'Pridať do dopytu', 'iný dekor sa dá pridať zvlášť');
  await vzorky.nth(0).click();
  over((await napis('Negra pokoj')) === 'V dopyte', 'pôvodný dekor je stále v dopyte');

  const dekor = await pridat('Kleopatra').getAttribute('data-dekor');
  await pridat('Kleopatra').click();
  await s.locator('[data-pridane]').waitFor({ state: 'visible' });
  over(!(await jeOtvorene()) && (await s.locator('[data-pridane-text]').textContent()) === `Kleopatra, ${dekor}`, 'ďalšie dvere len potvrdí, vyberá sa ďalej', await s.locator('[data-pridane-text]').textContent());
  over((await cisloDopytu(s)) === '2', 'v hlavičke je číslo 2');
  await snimka2(s, `dopyt-pridane-${obrazovka.nazov}`);
  await s.mouse.move(5, 5);
  await s.clock.fastForward(7000);
  await s.locator('[data-pridane]').waitFor({ state: 'hidden' });
  over(true, 'potvrdenie samo zmizne');
  await pridat('Kleopatra').click();
  over((await jeOtvorene()) && (await riadky().count()) === 2, '„V dopyte“ otvorí dopyt a nič nepridá');

  cast(`Zoznam dopytu, úpravy – ${meno}, ${obrazovka.nazov} px`);
  const prvy = riadky().nth(0);
  await prvy.locator('[data-krok="1"]').click();
  await prvy.locator('[data-krok="1"]').click();
  over((await prvy.locator('.kusy input').inputValue()) === '3', 'tlačidlo + pridá kusy');
  const druhyPocet = riadky().nth(1).locator('.kusy input');
  for (const [napisane, caka] of [['0', '1'], ['abc', '1'], ['12', '12']]) {
    await druhyPocet.fill(napisane);
    await druhyPocet.press('Enter');
    over((await druhyPocet.inputValue()) === caka, `počet „${napisane}“ → ${caka}`);
  }
  over((await pocet('public.dopyty')) === 0, 'Enter pri počte dopyt neodošle');
  await prvy.locator('.vec__odkaz').first().click();
  await prvy.locator('button', { hasText: '80' }).click();
  await prvy.locator('button', { hasText: 'Pravé' }).click();
  await prvy.locator('textarea').fill('Do troch izieb');
  over((await prvy.locator('.vec__pod').textContent()).replaceAll('\u00a0', ' ').endsWith(', 80 cm, pravé'), 'rozmer a otváranie sú hneď v riadku', await prvy.locator('.vec__pod').textContent());
  await prvy.locator('button', { hasText: 'Pravé' }).click();
  over(!(await prvy.locator('.vec__pod').textContent()).includes('pravé'), 'druhé ťuknutie voľbu zruší');
  await prvy.locator('button', { hasText: 'Pravé' }).click();
  await snimka2(s, `dopyt-uprava-${obrazovka.nazov}`);
  await prvy.locator('button', { hasText: 'v inej šírke' }).click();
  over((await riadky().count()) === 3 && (await riadky().nth(1).textContent()).includes('Negra pokoj'), 'tie isté dvere v inej šírke sú hneď pod nimi');
  await riadky().nth(1).locator('button', { hasText: '90' }).click();
  await riadky().nth(2).locator('.vec__odkaz').first().click();
  await riadky().nth(2).locator('button', { hasText: 'Odstrániť' }).click();
  over((await riadky().count()) === 2 && (await cisloDopytu(s)) === '2' && (await s.evaluate(() => Boolean(document.activeElement.closest('[data-dopyt-okno]')))), 'odstránenie: kurzor ostane v okne');

  // Vlastná položka
  await s.click('[data-otvor-vlastnu]');
  over((await s.locator('[data-okno-spat]').isVisible()) && !(await s.locator('[data-cast="udaje"]').isVisible()), 'vlastná položka: len jej údaje a „Späť na dopyt“');
  await s.click('[data-pridaj-vlastnu]');
  over(await s.locator('[data-chyba="popis"]').isVisible(), 'dvere z katalógu bez modelu: povie, čo chýba');
  await s.locator('[name="katalog"]').selectOption({ index: 1 });
  const katalog = await s.locator('[name="katalog"]').inputValue();
  await s.fill('[name="popis"]', 'strana 42');
  await s.click('[data-cast="vlastna"] [data-krok="1"]');
  await snimka2(s, `dopyt-vlastna-${obrazovka.nazov}`);
  await s.click('[data-pridaj-vlastnu]');
  over((await riadky().count()) === 3 && (await riadky().nth(2).textContent()).includes('strana 42'), 'dvere z katalógu pribudnú do dopytu');
  await s.click('[data-otvor-vlastnu]');
  await s.click('[data-okno-spat]');
  over((await riadky().count()) === 3 && (await s.locator('[data-cast="udaje"]').isVisible()), '„Späť na dopyt“ nič nepridá');

  cast(`Zoznam dopytu, odoslanie – ${meno}, ${obrazovka.nazov} px`);
  await s.click('[data-dopyt-odoslat]');
  over((await s.locator('[data-cast="udaje"] [data-chyba]:visible').count()) === 5 && (await s.evaluate(() => document.activeElement.name)) === 'mesto', 'bez údajov ukáže, čo chýba', String(await s.locator('[data-cast="udaje"] [data-chyba]:visible').count()));
  await vyplnDopyt(s);
  over((await s.locator('[data-chyba]:visible').count()) === 0, 'po doplnení chyby zmiznú');
  await zavri();
  over(!/Vzorový|0900/.test(await ulozenyZoznam(s)), 'meno a telefón sa v prehliadači neukladajú');

  // Iná stránka a iná karta prehliadača: zoznam ostáva.
  await s.goto(`${WEB}realizacie/`, { waitUntil: 'networkidle' });
  over((await cisloDopytu(s)) === '3', 'na inej stránke je dopyt stále plný');
  const ina = await kontext.newPage();
  await ina.goto(`${WEB}katalogy/`, { waitUntil: 'networkidle' });
  await s.click('[data-dopyt-pocitadlo]');
  await riadky().nth(2).locator('[data-krok="1"]').click();
  over(await kym(async () => (await ina.locator('[data-polozky] > li').nth(2).locator('.kusy input').inputValue()) === '3'), 'zmena sa ukáže aj v druhej karte prehliadača');
  await ina.close();

  await vyplnDopyt(s);
  z.stav.vypadok = true;
  await s.click('[data-dopyt-odoslat]');
  await s.locator('[data-dopyt-sprava]:visible').waitFor();
  over((await s.locator('[data-dopyt-sprava]').textContent()).includes('nepodarilo') && (await riadky().count()) === 3 && (await s.locator('[name="meno"]').inputValue()) === 'Ján Vzorový', 'pri výpadku sa nič nestratí');
  z.stav.vypadok = false;
  await s.click('[data-dopyt-odoslat]');
  await s.locator('[data-hotovo-nadpis]').waitFor();
  await snimka2(s, `dopyt-odoslane-${obrazovka.nazov}`);
  const odoslane = await db('select * from public.dopyty');
  over(odoslane.length === 1, 'dopyt prišiel práve raz', String(odoslane.length));
  const negra = { druh: 'dvere', nazov: 'Negra pokoj', dekor: 'colum tmavý', otvaranie: 'pravé' };
  const caka = [{ ...negra, pocet: '3', sirka: '80', poznamka: 'Do troch izieb' }, { ...negra, pocet: '1', sirka: '90' }, { druh: 'katalog', nazov: `Dvere z katalógu ${katalog}`, popis: 'strana 42', pocet: '3' }];
  over(rovnake(odoslane[0]?.polozky, caka), 'v databáze je celý zoznam tak, ako ho zákazník poskladal', odoslane[0]?.polozky);
  over((await s.locator('[data-sucet] li').count()) === 3 && (await cisloDopytu(s)) === '' && (await ulozenyZoznam(s)) === null, 'potvrdenie so súhrnom, dopyt je znova prázdny');
  await zavri();
  await s.click('[data-dopyt-pocitadlo]');
  over((await s.locator('[data-cast="vlastna"]').isVisible()) && (await s.locator('[name="meno"]').inputValue()) === '', 'nový dopyt je čistý');
  over(bezSietovych(chyby).length === 0, 'bez chýb v konzole', bezSietovych(chyby).slice(0, 2));

  cast(`Zoznam dopytu, zvláštne prípady – ${meno}, ${obrazovka.nazov} px`);
  // Poškodená alebo podvrhnutá pamäť prehliadača
  const sPamatou = async (obsah, kam = 'skladom/') => {
    await s.evaluate((o) => localStorage.setItem('abc-dopyt', o), typeof obsah === 'string' ? obsah : JSON.stringify(obsah));
    chyby.length = 0;
    await s.goto(`${WEB}${kam}`, { waitUntil: 'networkidle' });
    await s.reload({ waitUntil: 'networkidle' });
  };
  for (const zle of ['{', '"x"', '[null, 5, {"nazov": 7}]']) {
    await sPamatou(zle);
    over((await cisloDopytu(s)) === '' && chyby.length === 0, `poškodená pamäť ${zle}: web funguje ďalej`, chyby);
  }
  const cudzie = [];
  s.on('request', (r) => r.url().includes('zlo.sk') && cudzie.push(r.url()));
  await sPamatou([{ id: 'a"]<b>', druh: 'dvere', nazov: '<img src=x onerror=alert(1)>', dekor: '<b>x</b>', pocet: 1e9, obrazok: 'https://zlo.sk/x.png' }, { id: 'b', nazov: 'Okná', obrazok: 'javascript:alert(2)' }, { id: 'c', nazov: 'Iné', obrazok: '//zlo.sk/y.png' }]);
  await s.click('[data-dopyt-pocitadlo]');
  await riadky().first().locator('.vec__odkaz').first().click();
  over((await s.locator('[data-polozky] :is(img, b)').count()) === 0 && cudzie.length === 0 && chyby.length === 0 && (await riadky().first().locator('h3').textContent()).startsWith('<img'), 'text z pamäte sa ukáže ako obyčajný text, cudzí obrázok sa nenačíta', { cudzie, chyby });
  over((await riadky().first().locator('.kusy input').inputValue()) === '999', 'nezmyselný počet sa obmedzí');
  await zavri();

  await sPamatou(Array.from({ length: 30 }, (_, i) => ({ id: `p${i}`, nazov: `Vec ${i}` })));
  await pridat('Kleopatra').click();
  over((await s.locator('[data-pridane-nadpis]').textContent()) === 'Dopyt je plný' && (await cisloDopytu(s)) === '30', '31. položka sa nepridá a web povie prečo');

  // Pasca na roboty: vyplnené skryté pole – tvári sa ako odoslané, ale nič neprišlo.
  await sPamatou([{ id: 'a', druh: 'okna', nazov: 'Okná' }]);
  await s.click('[data-dopyt-pocitadlo]');
  await vyplnDopyt(s);
  await s.evaluate(() => (document.querySelector('[data-dopyt] [name="web"]').value = 'http://spam.example'));
  await s.click('[data-dopyt-odoslat]');
  await s.locator('[data-hotovo-nadpis]').waitFor();
  over((await pocet('public.dopyty')) === 1, 'dopyt od robota sa neuloží');
  await zavri();

  // Zväčšené dvere
  await sPamatou([{ id: 'a', druh: 'dvere', nazov: 'Negra pokoj', dekor: 'colum tmavý', pocet: 1 }]);
  await karta('Kleopatra').locator('[data-zvacsit]').click();
  const zv = s.locator('dialog[data-zvacsenie]');
  const zvTlacidlo = zv.locator('[data-zv-pridat]:visible');
  await s.waitForTimeout(700);
  over((await zvTlacidlo.textContent()) === 'Pridať do dopytu', 'zväčšené dvere majú rovnaké tlačidlo');
  await zvTlacidlo.click();
  over((await zv.evaluate((e) => e.open)) && (await zvTlacidlo.textContent()) === 'V dopyte' && (await cisloDopytu(s)) === '2', 'pridanie zo zväčšenia: prezerá sa ďalej');
  await zvTlacidlo.click();
  over(!(await zv.evaluate((e) => e.open)) && (await jeOtvorene()), 'druhé ťuknutie otvorí dopyt');
  await zavri();
  await s.evaluate(() => localStorage.clear());
  await s.reload({ waitUntil: 'networkidle' });
  await karta('Kleopatra').locator('[data-zvacsit]').click();
  await s.waitForTimeout(700);
  await zvTlacidlo.click();
  over((await jeOtvorene()) && (await riadky().count()) === 1, 'prvé dvere zo zväčšenia otvoria dopyt');

  // „Ďalšie dvere“ a odkazy z iných stránok
  await s.click('[data-cast="zoznam"] [data-dalsie-dvere]');
  over(!(await jeOtvorene()) && s.url().includes('/skladom/'), '„Ďalšie dvere“ vráti k ponuke');
  await s.goto(WEB, { waitUntil: 'networkidle' });
  await s.locator('#sortiment [data-otvor-dopyt]').first().click();
  over((await riadky().count()) === 2 && (await riadky().nth(1).textContent()).includes('SOFIA'), 'odkaz pri dverách SOFIA ich pridá do dopytu', await riadky().allTextContents());
  await zavri();
  await s.goto(`${WEB}realizacie/`, { waitUntil: 'networkidle' });
  await s.locator('main [data-otvor-dopyt]').click();
  await s.click('[data-cast="zoznam"] [data-dalsie-dvere]');
  await s.waitForURL('**/skladom/');
  over((await cisloDopytu(s)) === '2', 'z inej stránky vedie „Ďalšie dvere“ na ponuku');

  // Len klávesnicou
  if (naPocitaci) {
    await s.evaluate(() => localStorage.clear());
    await s.reload({ waitUntil: 'networkidle' });
    await pridat('Negra pokoj').focus();
    await s.keyboard.press('Enter');
    await okno.waitFor({ state: 'visible' });
    const mimo = [];
    for (let i = 0; i < 30; i++) {
      await s.keyboard.press('Tab');
      const kde = await s.evaluate(() => (document.activeElement === document.body ? 'prehliadač' : document.activeElement.closest('[data-dopyt-okno]') ? '' : document.activeElement.outerHTML.slice(0, 80)));
      if (kde && kde !== 'prehliadač') mimo.push(kde);
    }
    over(mimo.length === 0, 'klávesom Tab sa z okna neodíde', mimo.slice(0, 2));
    await zavri();
  }
  over(bezSietovych(chyby).length === 0, 'bez chýb v konzole', bezSietovych(chyby).slice(0, 2));
  await kontext.close();
}

// =====================================================================================
// 3. Formuláre a hodiny na webe
// =====================================================================================
async function formulareAHodiny(prehliadac, obrazovka, meno) {
  cast(`Formuláre a hodiny na webe – ${meno}, ${obrazovka.nazov} px`);
  await vycisti();
  const { s, kontext, chyby } = await stranka(prehliadac, obrazovka, `${WEB}katalogy/`);
  over((await s.locator('[data-dopyt-skuska]').count()) === 0, 'pripojený formulár nehlási skúšobný režim');
  over((await s.locator('[data-dopyt]').count()) === 1, 'formulár je na stránke len raz');
  await s.locator('[data-dopyt]').scrollIntoViewIfNeeded();
  // Jedna vec bez zoznamu: napíše ju rovno do formulára a odošle.
  await s.click('label:has([name="druh"][value="okna"])');
  over(!(await s.locator('[name="katalog"]').isVisible()), 'pri oknách sa na katalóg nepýta');
  await s.fill('[name="popis"]', 'Biele, do obývačky');
  await s.click('[data-cast="vlastna"] [data-krok="1"]');
  await vyplnDopyt(s, { mesto: 'Košice', meno: 'Eva Testová', telefon: '0900 000 003', poznamka: 'Aj parapety' }, 'nie');
  await s.click('[data-dopyt-odoslat]');
  await s.locator('[data-hotovo-nadpis]').waitFor();
  over((await s.locator('[data-sucet] li').allTextContents()).join('|') === '2 ksOkná, Biele, do obývačky', 'jedna vec bez zoznamu sa odošle', await s.locator('[data-sucet] li').allTextContents());
  const [d] = await db('select * from public.dopyty');
  over(d?.druh === 'dopyt' && rovnake(d.polozky, [{ druh: 'okna', nazov: 'Okná', popis: 'Biele, do obývačky', pocet: '2' }]) && d.mesto === 'Košice' && d.montaz === 'nie' && d.poznamka === 'Aj parapety', 'dopyt je v databáze so všetkými údajmi', d);
  await s.click('[data-dopyt-novy]');
  over((await s.locator('[name="meno"]').inputValue()) === '' && (await s.locator('[data-cast="vlastna"]').isVisible()), '„Poslať ďalší dopyt“ ukáže čistý formulár');
  over(chyby.length === 0, 'bez chýb v konzole', chyby.slice(0, 2));
  await kontext.close();

  // Zavolajte mi späť popri rezervácii.
  {
    const o = await stranka(prehliadac, obrazovka, `${WEB}#rezervacia`);
    await cakajPanel(o.s, 'den');
    await o.s.click('[data-ukaz-nahradu]');
    const F = '[data-nahrada] [data-spatne]';
    await o.s.fill(`${F} [name=meno]`, 'Tomáš Príkladný');
    await o.s.fill(`${F} [name=telefon]`, '0900 000 009');
    await o.s.check(`${F} [name=suhlas]`);
    await o.s.clock.fastForward(4000);
    await o.s.click(`${F} [data-spatne-odoslat]`);
    over(await kym(async () => (await pocet('public.dopyty', "druh = 'volanie'")) === 1), '„Zavolajte mi späť“ sa uloží');
    z.stav.vypadok = true;
    await o.kontext.close();
  }

  // Hodiny zmenené v správe.
  await vycisti();
  await akoMajitel('sprava_hodiny', { hodiny: [{ den: 4, od: '8:00', do: '17:00' }] });
  await akoMajitel('sprava_vynimka', { od: '2026-12-28', do: '2026-12-30', otvorene: false, oznam: 'Medzi sviatkami dovolenka.' });
  {
    const o = await stranka(prehliadac, obrazovka, WEB);
    const zoznamy = await o.s.$$eval('[data-hodiny-zoznam]', (p) => p.map((e) => e.textContent.replace(/\s+/g, ' ').trim()));
    over(zoznamy.length === 3 && zoznamy.every((t) => /Štvrtok\s*8:00 – 17:00/.test(t)), 'nové hodiny vidno v kontakte, pri showroome aj v pätičke', zoznamy);
    const hlavicka = (await o.s.locator('[data-stav] .stav__text').textContent()).trim();
    over(hlavicka === 'Dnes otvorené do 17:00', 'hlavička ukazuje stav podľa nových hodín', hlavicka);
    over((await o.s.$$eval('[data-vynimka-hodin]', (p) => p.filter((e) => !e.hidden && e.textContent.includes('28. 12. – 30. 12.')).length)) === 2, 'pod hodinami je riadok o dovolenke');
    await o.kontext.close();
  }
  z.stav.meskanie = 4000;
  {
    const o = await stranka(prehliadac, obrazovka, WEB, { cakatNa: 'load' });
    await o.s.waitForTimeout(300);
    await o.s.clock.fastForward(3500);
    await o.s.waitForTimeout(300);
    const hlavicka = (await o.s.locator('[data-stav] .stav__text').textContent()).trim();
    over(hlavicka.includes('9:00'), 'pomalé zázemie: web po 3 sekundách ostane pri zostavených hodinách', hlavicka);
    await o.kontext.close();
  }
  z.stav.meskanie = 0;
}

// =====================================================================================
// 4. Správa
// =====================================================================================
async function prihlasSa(s, ucet = UCET) {
  await s.fill('[name=email]', ucet.email);
  await s.fill('[name=heslo]', ucet.heslo);
  await s.click('button.tlacidlo--zlte');
}
async function na(s, hash) {
  await s.evaluate((h) => (window.location.hash = h), hash);
  await s.waitForTimeout(250);
}
/** Počká na hlásenie a hneď ho skryje, aby sa nepomýlilo s ďalším rovnakým. */
const hlasenie = async (s, text) => {
  const okno = s.locator('[data-hlasenie]', { hasText: text });
  const prislo = await okno.waitFor({ state: 'visible', timeout: 5000 }).then(() => true, () => false);
  if (prislo) await okno.evaluate((e) => ((e.hidden = true), (e.textContent = '')));
  return prislo;
};
const aplikacia = (s) => s.locator('.app').waitFor({ timeout: 6000 });

async function sprava(prehliadac, obrazovka, meno) {
  cast(`Správa, prihlásenie – ${meno}, ${obrazovka.nazov} px`);
  await vycisti({ kapacita: 3 });
  await zakaznik({ den: '2026-12-10', cas: '12:00', meno: 'Karol Náhodný', zaujem: 'Biele dvere' });
  await zakaznik({ den: '2026-12-14', cas: '12:15', meno: '<img src=x onerror=alert(1)>', zaujem: '<b>hrubé</b><script>alert(2)</script>' });
  await z.db.rpc('posli_dopyt', {
    druh: 'dopyt', mesto: 'Prešov', montaz: 'áno', meno: '=HYPERLINK("http://zlo")', email: 'eva@priklad.sk', suhlas: true, trvanie: 9000,
    polozky: [{ nazov: 'Nida 2', dekor: 'biela', pocet: '5', sirka: '80', otvaranie: 'ľavé', poznamka: '<b>pozor</b>' }, { nazov: 'Okná', popis: 'asi 120 × 140', pocet: '4' }],
  }, { teraz: TERAZ });
  z.stav.volania = [];

  const { s, kontext, chyby } = await stranka(prehliadac, obrazovka, SPRAVA);
  over(z.stav.volania.length === 0, 'bez prihlásenia sa na nič nepýta');
  over((await s.getAttribute('meta[name=robots]', 'content')) === 'noindex, nofollow' && (await s.locator('meta[http-equiv="Content-Security-Policy"]').count()) === 1, 'skrytá pred vyhľadávačmi, s ochranou proti cudziemu kódu');
  over((await s.evaluate(() => document.querySelectorAll('script:not([src])').length)) === 0, 'v stránke nie je vložený kód');
  await prihlasSa(s, { email: UCET.email, heslo: 'zle-heslo-123' });
  await s.locator('.chyba', { hasText: 'E-mail alebo heslo nesedí' }).waitFor();
  over(true, 'zlé heslo: zrozumiteľné hlásenie');
  await prihlasSa(s, UCET_CUDZI);
  await s.locator('h1', { hasText: 'Tento účet nemá prístup' }).waitFor();
  over(!(await s.content()).includes('Karol Náhodný'), 'cudzí účet nič neuvidí');
  await s.click('button.odkaz');
  await s.locator('h1', { hasText: 'Prihlásenie' }).waitFor();
  chyby.length = 0; // hlásenia prehliadača o odmietnutom prihlásení sú tu v poriadku
  await prihlasSa(s);
  await aplikacia(s);
  over((await s.locator('h1').textContent()) === 'Dnes' && (await s.evaluate(() => document.activeElement?.tagName)) === 'H1', 'správne heslo: úvodná obrazovka Dnes');
  over((await s.title()).startsWith('(3)'), 'v názve záložky prehliadača je počet nových vecí', await s.title());

  cast(`Správa, dnes a rezervácie – ${meno}, ${obrazovka.nazov} px`);
  over((await s.locator('.karta', { hasText: 'Karol Náhodný' }).count()) === 1 && (await s.locator('.riadok', { hasText: 'Dopyt, 2 položky, 9 kusov' }).count()) === 1, 'vidno dnešnú návštevu aj nový dopyt');
  await snimka(s, `sprava-dnes-${obrazovka.nazov}`);
  await na(s, '#rezervacie');
  over((await s.locator('.app__obsah img, .app__obsah b > *, .app__obsah script').count()) === 0 && (await s.locator('.obs__clovek', { hasText: '<img src=x' }).count()) === 1, 'meno od zákazníka sa ukáže ako obyčajný text, nikdy ako kód');
  over((await s.locator('.obs__pocet').first().textContent()) === '1 z 3', 'obsadenosť „1 z 3“');
  await s.click('.obs__clovek >> nth=0');
  over(await kym(async () => (await pocet('public.rezervacie', "videne and meno = 'Karol Náhodný'")) === 1), 'otvorená rezervácia prestane byť „nová“');
  over((await s.getAttribute('.zavolat', 'href'))?.startsWith('tel:0900'), 'tlačidlo na zavolanie má číslo zákazníka');
  await s.click('.tlacidlo--nebezpecne');
  over((await s.evaluate(() => document.activeElement?.textContent)) === 'Nechať tak', 'pri otázke je nachystaná bezpečná odpoveď');
  await s.keyboard.press('Escape');
  over((await pocet('public.rezervacie', "stav = 'zrusena'")) === 0, 'Escape nič nezruší');
  await s.click('.tlacidlo--nebezpecne');
  await s.click('.tlacidlo--cervene');
  over((await hlasenie(s, 'Návšteva je zrušená')) && (await pocet('public.rezervacie', "stav = 'zrusena' and zrusil = 'majitel'")) === 1, 'zrušenie po potvrdení');

  const pridaj = async (cas, clovek) => {
    await na(s, '#pridat');
    await s.fill('[name=den]', '2026-12-18');
    await s.selectOption('[name=cas]', cas);
    await s.fill('[name=meno]', clovek);
    await s.click('button.tlacidlo--zlte');
  };
  await pridaj('12:45', 'Ručne Jeden');
  over((await hlasenie(s, 'Rezervácia je pridaná')) && (await pocet('public.rezervacie', "zdroj = 'rucne'")) === 1, 'ručne pridaná rezervácia');
  await zakaznik({ den: '2026-12-18', cas: '12:45' });
  await zakaznik({ den: '2026-12-18', cas: '12:45' });
  await pridaj('12:45', 'Ručne Nad Počet');
  await s.locator('dialog[open]', { hasText: 'O 12:45 už máte 3 z 3' }).waitFor();
  await snimka(s, `sprava-nadpocet-${obrazovka.nazov}`);
  await s.click('dialog .tlacidlo--tiche');
  over((await pocet('public.rezervacie', "meno = 'Ručne Nad Počet'")) === 0, 'plný čas: bez súhlasu sa nič nepridá');
  await s.click('button.tlacidlo--zlte');
  await s.click('dialog .tlacidlo--zlte');
  over((await hlasenie(s, 'Rezervácia je pridaná')) && (await pocet('public.rezervacie', "meno = 'Ručne Nad Počet' and nad_pocet")) === 1, 'po súhlase sa pridá aj nad počet');
  await na(s, '#rezervacie');
  over((await s.locator('.obs__pocet', { hasText: '4 z 3 – plné' }).count()) === 1, 'obsadenosť ukazuje „4 z 3 – plné“');
  await snimka(s, `sprava-rezervacie-${obrazovka.nazov}`);

  // Zablokovanie a mimoriadny termín – a čo na to web.
  const terminy = () => z.db.rpc('volne_terminy', undefined, { teraz: TERAZ });
  await na(s, '#blokovat');
  await s.fill('[name=den]', '2026-12-18');
  await s.fill('[name=od]', '12:00');
  await s.fill('[name=do]', '14:00');
  over((await s.locator('.varovanie').textContent()).includes('V tom čase už máte: 4 návštevy'), 'pri blokovaní upozorní na dohodnuté návštevy');
  await s.click('button.tlacidlo--zlte');
  await hlasenie(s, 'Čas je zablokovaný');
  over((await terminy()).dni['2026-12-18'].join(' ') === '9:00 9:45 10:30 11:15 14:15', 'zablokovaný čas sa na webe neponúka', (await terminy()).dni['2026-12-18']);
  await s.click('.riadok--blok button');
  await hlasenie(s, 'Čas je znova voľný');
  over((await terminy()).dni['2026-12-18'].includes('12:00'), 'odblokovaný čas je na webe späť');
  await na(s, '#blokovat');
  await s.fill('[name=den]', '2026-12-21');
  await s.locator('.prepinac__volby label', { hasText: 'Celý deň' }).click();
  await s.click('button.tlacidlo--zlte');
  await hlasenie(s, 'Čas je zablokovaný');
  over(!(await terminy()).dni['2026-12-21'], 'zablokovaný celý deň');
  await na(s, '#mimoriadny');
  await s.fill('[name=den]', '2026-12-12');
  await s.fill('[name=od]', '09:00');
  await s.fill('[name=do]', '09:30');
  await s.click('button.tlacidlo--zlte');
  over(await hlasenie(s, 'nezmestí'), 'príliš krátky mimoriadny termín odmietne');
  await s.fill('[name=do]', '10:30');
  await s.click('button.tlacidlo--zlte');
  await hlasenie(s, 'Mimoriadny termín je pridaný');
  over((await terminy()).dni['2026-12-12']?.join(' ') === '9:00 9:45', 'mimoriadny termín v sobotu sa na webe ponúka', (await terminy()).dni['2026-12-12']);

  // Nastavenia.
  await na(s, '#nastavenia');
  await s.locator('.prepinac__volby label', { hasText: '1' }).first().click();
  await s.selectOption('[name=dlzka]', '60');
  await s.selectOption('[name=predstih]', '1440');
  await s.selectOption('[name=dni]', '14');
  await s.click('button.tlacidlo--zlte');
  await hlasenie(s, 'Nastavenia sú uložené');
  const [n] = await db('select * from public.nastavenia');
  over(n.kapacita === 1 && n.dlzka_min === 60 && n.predstih_min === 1440 && n.dni_dopredu === 14, 'nastavenia sa uložia', n);
  await s.click('#spinac');
  await hlasenie(s, 'sú vypnuté');
  over((await terminy()).stav === 'vypnute', 'vypínač hneď zastaví rezervácie z webu');
  await s.click('#spinac');
  await hlasenie(s, 'sú zapnuté');
  over((await terminy()).stav === 'ok', 'a znova ich zapne');
  over(chyby.length === 0, 'bez chýb v konzole', chyby.slice(0, 3));

  cast(`Správa, dopyty – ${meno}, ${obrazovka.nazov} px`);
  await na(s, '#dopyty');
  over((await s.locator('.karta--odkaz').first().textContent()).includes('2 položky, 9 kusovNida 2, Okná'), 'v zozname je rozsah dopytu a čo v ňom je', await s.locator('.karta--odkaz').first().textContent());
  await s.click('.karta--odkaz');
  await s.locator('.polozky li').first().waitFor();
  over((await s.locator('.polozky li').allTextContents()).join('|') === '5×Nida 2, bielašírka 80 cm, ľavé<b>pozor</b>|4×Oknáasi 120 × 140', 'dopyt ukáže všetky položky s počtom, rozmerom a poznámkou', await s.locator('.polozky li').allTextContents());
  await s.fill('#poznamka-majitela', 'Poslaná ponuka');
  await s.locator('.detail .prepinac__volby label', { hasText: 'Vybavujem' }).click();
  over((await hlasenie(s, 'Stav je uložený')) && (await pocet('public.dopyty', "stav = 'vybavujem' and poznamka_majitela = 'Poslaná ponuka'")) === 1, 'zmena stavu uloží aj rozpísanú poznámku');
  await snimka(s, `sprava-dopyt-${obrazovka.nazov}`);
  await na(s, '#dopyty/vsetky');
  const [stiahnute] = await Promise.all([s.waitForEvent('download'), s.click('button.odkaz:has-text("Stiahnuť")')]);
  const csv = readFileSync(await stiahnute.path(), 'utf8');
  over(stiahnute.suggestedFilename() === 'dopyty-2026-12-10.csv' && csv.startsWith('﻿"Prijaté";') && csv.includes(`"'=HYPERLINK(""http://zlo"")"`) && csv.includes('"5× Nida 2, biela – šírka 80 cm, ľavé – <b>pozor</b> | 4× Okná – asi 120 × 140"'), 'tabuľka pre Excel: diakritika a zneškodnené vzorce', csv);

  cast(`Správa, hodiny a dovolenka – ${meno}, ${obrazovka.nazov} px`);
  await akoMajitel('sprava_nastav', { kapacita: 3, dlzka_min: 45, predstih_min: 180, dni_dopredu: 21 });
  await zakaznik({ den: '2026-12-28', cas: '10:45', meno: 'Anna Vymyslená' });
  await s.reload({ waitUntil: 'networkidle' });
  await aplikacia(s);
  await na(s, '#hodiny');
  const datumy = s.locator('input[type=date]');
  await datumy.nth(0).fill('2026-12-28');
  over((await datumy.nth(1).inputValue()) === '2026-12-28', 'posledný deň sa predvyplní podľa prvého');
  await datumy.nth(1).fill('2026-12-30');
  await s.fill('input[maxlength="240"]', 'Medzi sviatkami dovolenka.');
  const nahlad = (await s.locator('.nahlad').textContent()).replace(/\s+/g, ' ');
  over(nahlad.includes('Medzi sviatkami dovolenka.') && nahlad.includes('Zatvorené do 30. decembra') && nahlad.includes('28. 12. – 30. 12.: zatvorené'), 'náhľad hneď ukáže, čo uvidí zákazník', nahlad);
  over((await s.locator('.varovanie:visible').textContent()).includes('Na tieto dni už máte: 1 návšteva'), 'upozorní na rezerváciu počas dovolenky');
  await snimka(s, `sprava-hodiny-${obrazovka.nazov}`);
  await s.locator('form', { hasText: 'Pridať dovolenku' }).locator('.tlacidlo--zlte').click();
  over((await hlasenie(s, 'Výnimka je uložená')) && (await pocet('public.vynimky', "od = '2026-12-28' and do_dna = '2026-12-30' and not otvorene")) === 1, 'výnimka sa uloží');
  over(!(await terminy()).dni['2026-12-29'], 'počas dovolenky web neponúka žiadny čas');
  await s.locator('.riadok', { hasText: '28. 12.' }).locator('a').click();
  await s.locator('h2', { hasText: 'Zmeniť výnimku' }).waitFor();
  await s.locator('.varovanie:visible .tlacidlo--nebezpecne').click();
  await s.click('dialog .tlacidlo--cervene');
  over((await hlasenie(s, 'Nezabudnite zákazníkom zavolať')) && (await pocet('public.rezervacie', "meno = 'Anna Vymyslená' and stav = 'zrusena'")) === 1, 'návštevy počas dovolenky sa dajú zrušiť naraz');
  await s.locator('.prepinac__volby label', { hasText: 'Otvorené inak' }).click();
  await s.locator('form >> nth=0').locator('input[type=time]').nth(0).fill('09:00');
  await s.locator('form >> nth=0').locator('input[type=time]').nth(1).fill('12:00');
  await s.locator('form >> nth=0').locator('.tlacidlo--zlte').click();
  await hlasenie(s, 'Výnimka je uložená');
  over((await pocet('public.vynimky')) === 1 && (await terminy()).dni['2026-12-29']?.at(-1) === '11:15', 'výnimka sa dá zmeniť na skrátené hodiny', (await terminy()).dni['2026-12-29']);
  await s.locator('.riadok', { hasText: '28. 12.' }).locator('button').click();
  await s.click('dialog .tlacidlo--cervene');
  await hlasenie(s, 'Výnimka je zmazaná');
  over((await pocet('public.vynimky')) === 0, 'výnimka sa dá zmazať');
  const sobota = s.locator('.hodiny-riadok', { hasText: 'Sobota' });
  await sobota.locator('input[type=checkbox]').check();
  await sobota.locator('input[type=time]').nth(0).fill('08:30');
  await sobota.locator('input[type=time]').nth(1).fill('12:00');
  await s.click('button:has-text("Uložiť hodiny")');
  await hlasenie(s, 'Otváracie hodiny sú uložené');
  over((await terminy()).dni['2026-12-19']?.[0] === '8:30' && (await z.db.rpc('verejne_hodiny')).hodiny.sobota.od === '8:30', 'zmenené hodiny platia na webe aj v rezervácii');
  await sobota.locator('input[type=time]').nth(0).fill('13:00');
  await s.click('button:has-text("Uložiť hodiny")');
  over(await hlasenie(s, 'začiatok musí byť pred koncom'), 'nezmyselné hodiny odmietne');

  cast(`Správa, spoľahlivosť – ${meno}, ${obrazovka.nazov} px`);
  await na(s, '#dnes');
  await zakaznik({ den: '2026-12-22', cas: '9:00', meno: 'Nová Cez Minútu' });
  await s.clock.fastForward(61_000);
  over(await s.locator('.riadok', { hasText: 'Nová Cez Minútu' }).waitFor({ timeout: 4000 }).then(() => true, () => false), 'nová rezervácia sa ukáže sama, bez obnovenia stránky');
  await na(s, '#pridat');
  await s.fill('[name=meno]', 'Rozpísané meno');
  await zakaznik({ den: '2026-12-22', cas: '9:45' });
  await s.clock.fastForward(61_000);
  await s.waitForTimeout(800);
  over((await s.inputValue('[name=meno]')) === 'Rozpísané meno', 'samočinné obnovenie nezmaže rozpísaný formulár');
  z.stav.vypadok = true;
  await s.click('button.tlacidlo--zlte');
  over((await hlasenie(s, 'Nepodarilo sa uložiť')) && (await s.inputValue('[name=meno]')) === 'Rozpísané meno', 'výpadok pri ukladaní: hlásenie a nič sa nestratí');
  await s.clock.fastForward(61_000);
  over(await s.locator('[data-spojenie]', { hasText: 'Bez spojenia' }).waitFor({ timeout: 4000 }).then(() => true, () => false), 'výpadok: pás „Bez spojenia“');
  z.stav.vypadok = false;
  await s.clock.fastForward(61_000);
  over(await s.locator('[data-spojenie]').waitFor({ state: 'hidden', timeout: 4000 }).then(() => true, () => false), 'po obnovení spojenia pás zmizne');

  // Vypršané prihlásenie sa obnoví samo; zrušené pošle na prihlásenie.
  z.stav.volania = [];
  await s.clock.fastForward(3_700_000);
  await s.waitForTimeout(800);
  await na(s, '#rezervacie');
  over(z.stav.volania.includes('/auth/v1/token') && (await s.locator('.app h1').textContent()) === 'Rezervácie', 'po hodine sa prihlásenie obnoví samo', z.stav.volania);
  await s.reload({ waitUntil: 'networkidle' });
  over((await s.locator('.app').count()) === 1, 'po znovuotvorení netreba heslo');
  await s.evaluate(() => {
    const p = JSON.parse(localStorage.getItem('abc-sprava'));
    localStorage.setItem('abc-sprava', JSON.stringify({ ...p, pristup: 'x.y.z', obnova: 'neplatne' }));
  });
  await s.clock.fastForward(61_000);
  over(await s.locator('.varovanie', { hasText: 'Prihláste sa' }).waitFor({ timeout: 4000 }).then(() => true, () => false), 'neplatné prihlásenie vráti na prihlasovaciu obrazovku');

  // Zabudnuté heslo.
  await s.click('button.odkaz:has-text("Zabudol")');
  await s.fill('[name=email]', 'neexistuje@skuska.test');
  await s.click('button.tlacidlo--zlte');
  await s.locator('h1', { hasText: 'Pozrite si e-mail' }).waitFor();
  over(z.stav.listy.length === 0, 'zabudnuté heslo neprezradí, či účet existuje');
  await s.click('button.odkaz');
  await s.click('button.odkaz:has-text("Zabudol")');
  await s.fill('[name=email]', UCET.email);
  await s.click('button.tlacidlo--zlte');
  await s.locator('h1', { hasText: 'Pozrite si e-mail' }).waitFor();
  over(z.stav.listy.length === 1 && z.stav.listy[0].odkaz.startsWith(SPRAVA), 'odkaz z e-mailu vedie do správy', z.stav.listy[0]?.odkaz.slice(0, 60));
  await s.goto('about:blank');
  await s.goto(z.stav.listy[0].odkaz, { waitUntil: 'networkidle' });
  await s.locator('h1', { hasText: 'Nové heslo' }).waitFor();
  over(!s.url().includes('access_token'), 'prihlasovací kód z e-mailu zmizne z adresy');
  await s.fill('[name=heslo]', 'ine-skusobne-heslo');
  await s.fill('[name=znova]', 'preklep-v-hesle-x');
  await s.click('button.tlacidlo--zlte');
  await s.locator('.chyba', { hasText: 'nezhodujú' }).waitFor();
  await s.fill('[name=znova]', 'ine-skusobne-heslo');
  await s.click('button.tlacidlo--zlte');
  await aplikacia(s);
  await s.click('a[href="#odhlasit"]');
  await s.locator('h1', { hasText: 'Prihlásenie' }).waitFor();
  over((await s.evaluate(() => localStorage.getItem('abc-sprava'))) === null, 'odhlásenie zmaže prihlásenie z prehliadača');
  await prihlasSa(s, { email: UCET.email, heslo: 'ine-skusobne-heslo' });
  await aplikacia(s);
  over(true, 'nové heslo funguje');
  await s.goto(`${SPRAVA}#error=access_denied&error_code=otp_expired`, { waitUntil: 'networkidle' });
  over((await s.locator('.varovanie').textContent()).includes('už neplatí'), 'starý odkaz z e-mailu: zrozumiteľné hlásenie');
  z.nastavHeslo(UCET.email, UCET.heslo);
  await kontext.close();
}

/** Zaplavenie rezerváciami: databáza ich sama zastaví a majiteľ ich naraz zruší. */
async function zaplavenie(prehliadac) {
  cast('Správa – hromadné falošné rezervácie');
  await vycisti({ kapacita: 5 });
  let odmietnute = 0;
  for (let i = 0; i < 12; i++) if ((await zakaznik({ den: '2026-12-17', cas: ['9:00', '9:45', '10:30'][i % 3], meno: `Falošný ${i}` })).vysledok !== 'ok') odmietnute++;
  over(odmietnute > 0 && (await pocet('public.nastavenia', 'pozastavene is not null')) === 1, 'po desiatich za hodinu sa rezervácie samy pozastavia', odmietnute);
  const { s, kontext, chyby } = await stranka(prehliadac, TELEFON, SPRAVA);
  await prihlasSa(s);
  await aplikacia(s);
  await s.click('.varovanie a');
  await s.locator('h1', { hasText: 'Kontrola rezervácií' }).waitFor();
  await snimka(s, 'sprava-kontrola-390');
  for (const policko of await s.locator('[name=id]').all()) await policko.check();
  await s.click('.tlacidlo--nebezpecne');
  await s.click('dialog .tlacidlo--cervene');
  over((await hlasenie(s, 'Zrušené')) && (await pocet('public.rezervacie', "stav = 'potvrdena'")) === 0, 'označené sa dajú zrušiť naraz');
  await s.click('button:has-text("Znova zapnúť")');
  await hlasenie(s, 'sú zapnuté');
  over((await zakaznik()).vysledok === 'ok', 'po zapnutí sa dá znova rezervovať');
  over(chyby.length === 0, 'bez chýb v konzole', chyby.slice(0, 2));
  await kontext.close();
}

// =====================================================================================
// 5. Vzhľad na všetkých šírkach, bez pohybu, bez skriptov
// =====================================================================================
async function vzhlad(prehliadac) {
  cast('Rozloženie na šírkach 360, 390, 768 a 1440 px');
  await vycisti({ kapacita: 5 });
  for (let i = 0; i < 5; i++) await zakaznik({ den: '2026-12-11', cas: '12:00', meno: i === 0 ? 'Veľmidlhémenobezmedzierktorésanezmestídojednohoriadka Vzorová' : `Zákazník ${i}`, zaujem: 'Dvere '.repeat(40), email: 'velmi.dlha.adresa.na.skusku.rozlozenia@priklad-dlhej-domeny.sk' });
  await z.db.rpc('posli_dopyt', { druh: 'dopyt', mesto: 'Prešov', montaz: 'ešte neviem', meno: 'Eva Testová', telefon: '0900 000 003', email: 'eva@priklad.sk', poznamka: 'Text '.repeat(80), suhlas: true, trvanie: 9000, polozky: [{ nazov: 'Vchodové dvere z katalógu, model s dlhým názvom', dekor: 'dub zlatý', pocet: '12', sirka: '80', otvaranie: 'pravé', poznamka: 'aj kľučka' }] }, { teraz: TERAZ });
  await z.db.rpc('posli_dopyt', { druh: 'volanie', meno: 'Tomáš Príkladný', telefon: '0900 000 009', poznamka: 'Posuvné dvere', suhlas: true, trvanie: 9000 }, { teraz: TERAZ });
  await akoMajitel('sprava_blokuj', { den: '2026-12-14', od: '10:00', do: '11:30', poznamka: 'u dodávateľa' });
  await akoMajitel('sprava_mimoriadny', { den: '2026-12-12', od: '9:00', do: '12:00' });
  await akoMajitel('sprava_vynimka', { od: '2026-12-28', do: '2027-01-04', otvorene: false, oznam: 'Medzi sviatkami máme dovolenku, od 5. januára sme tu znova pre vás.' });

  for (const [sirka, vyska] of [[360, 740], [390, 844], [768, 1024], [1440, 900]]) {
    const obrazovka = { nazov: String(sirka), viewport: { width: sirka, height: vyska } };
    {
      const { s, kontext } = await stranka(prehliadac, obrazovka, `${WEB}#rezervacia`);
      const skontroluj = async (nazov) => {
        // Lepkavá hlavička je pri posúvaní nad obsahom zámerne.
        await s.addStyleTag({ content: '.hlavicka{position:static!important}' });
        await s.waitForTimeout(500);
        const r = await s.evaluate(kontrolaRozlozenia, {});
        over((await pretecenie(s)) <= 0 && r.length === 0, `${sirka}: rezervácia – ${nazov}`, r.slice(0, 2));
      };
      await cakajPanel(s, 'den');
      await skontroluj('deň');
      const male = await s.$$eval('[data-den]:enabled', (p) => p.filter((e) => e.getBoundingClientRect().height < 44 || e.getBoundingClientRect().width < 36).length);
      over(male === 0, `${sirka}: tlačidlá dní sú dosť veľké na prst`);
      await s.click('[data-den="2026-12-17"]');
      await skontroluj('čas');
      await s.click('[data-casy] [data-cas="10:30"]');
      await odosli(s);
      await skontroluj('údaje s chybami');
      await s.click('[data-ukaz-nahradu]');
      await skontroluj('zavolajte mi späť');
      await s.goto(`${WEB}ochrana-osobnych-udajov/`, { waitUntil: 'networkidle' });
      await skontroluj('stránka o osobných údajoch');
      await snimka(s, `ochrana-${sirka}`);
      await kontext.close();
    }
    {
      const { s, kontext, chyby } = await stranka(prehliadac, obrazovka, `${WEB}skladom/`);
      const skontroluj = async (nazov) => {
        await s.waitForTimeout(500);
        const r = await s.evaluate(kontrolaRozlozenia, { koren: 'dialog[open]' });
        const vOkne = await s.$eval('[data-okno-miesto]', (e) => e.scrollWidth - e.clientWidth);
        over((await pretecenie(s)) <= 0 && vOkne <= 0 && r.length === 0, `${sirka}: dopyt – ${nazov}`, r.slice(0, 2));
        const nizke = await s.$$eval('[data-dopyt-okno] :is(a, button, input:not([type=checkbox], [type=radio]), select)', (p) =>
          p.filter((e) => e.offsetParent && !e.closest('p, .vec__odkaz, .kusy') && e.getBoundingClientRect().height < 43.5).map((e) => e.textContent.trim() || e.type));
        over(nizke.length === 0, `${sirka}: dopyt – ${nazov}: tlačidlá a políčka sú dosť veľké na prst`, nizke.slice(0, 4));
      };
      over((await pretecenie(s)) <= 0, `${sirka}: hlavička s počítadlom sa zmestí`);
      await s.click('[data-dopyt-pocitadlo]');
      await skontroluj('prázdny');
      await s.click('[data-dopyt-odoslat]');
      await skontroluj('prázdny s chybami');
      await s.evaluate(() =>
        localStorage.setItem(
          'abc-dopyt',
          JSON.stringify([
            { id: 'a', druh: 'dvere', nazov: 'Negra pokoj', dekor: 'colum tmavý', pocet: 3, sirka: '80', otvaranie: 'pravé', poznamka: 'Do troch izieb na poschodí.' },
            { id: 'b', druh: 'katalog', nazov: 'Dvere z katalógu', katalog: 'Erkado – vnútorné dvere 2026/2027', popis: 'strana 42', pocet: 999 },
            { id: 'c', druh: 'okna', nazov: 'Okná', popis: 'Veľmidlhéslovobezmedzierktorésanezmestídojednohoriadkaanidodvochriadkov '.repeat(3), pocet: 2, poznamka: 'x' },
          ]),
        ),
      );
      await s.reload({ waitUntil: 'networkidle' });
      over((await pretecenie(s)) <= 0, `${sirka}: hlavička s číslom sa zmestí`);
      await s.click('[data-dopyt-pocitadlo]');
      await s.click('[data-f="viac-a"]');
      await skontroluj('zoznam s rozbalenou položkou');
      await s.click('[data-f="viac-c"]');
      await skontroluj('zoznam s dlhým textom');
      await s.click('[data-otvor-vlastnu]');
      await skontroluj('vlastná položka');
      await s.keyboard.press('Escape');
      await s.locator('[data-karta][data-model="Kleopatra"] [data-pridat]').click();
      await s.waitForTimeout(400);
      const potvrdenie = await s.evaluate(kontrolaRozlozenia, { koren: '[data-pridane]' });
      over(potvrdenie.length === 0, `${sirka}: dopyt – potvrdenie po pridaní`, potvrdenie.slice(0, 2));
      over(bezSietovych(chyby).length === 0, `${sirka}: dopyt bez chýb v konzole`, bezSietovych(chyby).slice(0, 2));
      await kontext.close();
    }
    {
      const { s, kontext, chyby } = await stranka(prehliadac, obrazovka, SPRAVA);
      await snimka(s, `sprava-prihlasenie-${sirka}`);
      await prihlasSa(s);
      await aplikacia(s);
      const rezervacia = await jedno('select id from public.rezervacie order by vytvorene, meno desc limit 1');
      const dopyt = await jedno("select id from public.dopyty where druh = 'dopyt'");
      for (const hash of ['dnes', 'rezervacie', `rezervacia/${rezervacia}`, 'pridat', 'blokovat', 'mimoriadny', 'nastavenia', 'kontrola', 'dopyty', `dopyt/${dopyt}`, 'hodiny', 'vynimka/1']) {
        await na(s, `#${hash}`);
        const nazov = hash.split('/')[0];
        // Spodná lišta je zámerne nad obsahom – obsah sa pod ňou posúva.
        const r = await s.evaluate(kontrolaRozlozenia, { koren: '.app__obsah' });
        over((await pretecenie(s)) <= 0 && r.length === 0, `${sirka}: správa – ${nazov}`, r.slice(0, 2));
        const nizke = await s.$$eval('.app__obsah :is(a, button, input:not([type=checkbox], [type=radio]), select)', (p) =>
          p.filter((e) => e.offsetParent && !e.closest('p, .karta__odkaz, .varovanie') && e.getBoundingClientRect().height < 43.5).map((e) => e.textContent.trim() || e.type));
        over(nizke.length === 0, `${sirka}: správa – ${nazov}: tlačidlá a políčka sú dosť veľké na prst`, nizke.slice(0, 4));
        // Posledný prvok nesmie ostať schovaný pod spodnou lištou.
        await s.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
        const schovane = await s.evaluate(() => {
          const lista = document.querySelector('.app__nav').getBoundingClientRect();
          const obsah = document.querySelector('.app__obsah').lastElementChild.getBoundingClientRect();
          return getComputedStyle(document.querySelector('.app__nav')).position === 'fixed' && obsah.bottom > lista.top;
        });
        over(!schovane, `${sirka}: správa – ${nazov}: spodok obrazovky nie je schovaný pod menu`);
      }
      over(chyby.length === 0, `${sirka}: správa bez chýb v konzole`, chyby.slice(0, 2));
      await kontext.close();
    }
  }

  cast('Bez pohybu a bez skriptov');
  {
    const { s, kontext } = await stranka(prehliadac, TELEFON, `${WEB}#rezervacia`, { moznosti: { reducedMotion: 'reduce' } });
    await cakajPanel(s, 'den');
    await s.click('[data-den="2026-12-17"]');
    const trvaju = await s.evaluate(() => document.getAnimations().filter((a) => a.effect.getComputedTiming().duration > 50).length);
    over(trvaju === 0, 'pri vypnutých animáciách sa kroky nehýbu', trvaju);
    await s.click('[data-dopyt-pocitadlo]');
    const okno = await s.evaluate(() => document.getAnimations().filter((a) => a.effect.getComputedTiming().duration > 50).length);
    over(okno === 0, 'pri vypnutých animáciách sa okno s dopytom nezasúva', okno);
    await kontext.close();
  }
  {
    const kontext = await prehliadac.newContext({ javaScriptEnabled: false });
    const s = await kontext.newPage();
    await s.goto(WEB);
    over((await s.locator('#rezervacia noscript, #rezervacia :text("dohodnite telefonicky")').count()) > 0, 'bez JavaScriptu odkáže na telefón');
    await kontext.close();
  }
}

/**
 * Upozornenia: majiteľ si ich zapne v telefóne, zákazník si rezervuje, telefón pípne a ťuknutie
 * otvorí správu. Skutočné je všetko okrem doručovacej služby – tú hrá skúška.
 */
const VYMYSLENY_PREHLIADAC = (telefon) => {
  const b = (t) => Uint8Array.from(atob(t.replaceAll('-', '+').replaceAll('_', '/')), (x) => x.charCodeAt(0)).buffer;
  const pamat = localStorage;
  Object.defineProperty(Notification, 'permission', { get: () => pamat.getItem('skuska-povolenie') ?? 'default' });
  Notification.requestPermission = async () => {
    const odpoved = pamat.getItem('skuska-odpoved') ?? 'granted';
    if (odpoved !== 'default') pamat.setItem('skuska-povolenie', odpoved);
    return odpoved;
  };
  const odber = () =>
    pamat.getItem('skuska-odber') && {
      endpoint: telefon.adresa,
      options: { applicationServerKey: b(pamat.getItem('skuska-odber')) },
      getKey: (co) => b(co === 'auth' ? telefon.tajomstvo : telefon.kluc),
      unsubscribe: async () => (pamat.removeItem('skuska-odber'), true),
    };
  PushManager.prototype.getSubscription = async () => odber() || null;
  PushManager.prototype.subscribe = async ({ applicationServerKey: k, userVisibleOnly }) => {
    if (!userVisibleOnly || Notification.permission !== 'granted') throw new DOMException('zakázané', 'NotAllowedError');
    pamat.setItem('skuska-odber', btoa(String.fromCharCode(...new Uint8Array(k.buffer ?? k))));
    return odber();
  };
};
const ANDROID = { ...TELEFON, userAgent: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36' };

async function upozornenia(prehliadac) {
  cast('Upozornenia na telefón – kým nie sú pripravené');
  await vycisti();
  const o = await spustOdosielatela(z.adresa);
  const telefon = vymyslenyTelefon();
  const { s, kontext, chyby } = await stranka(prehliadac, ANDROID, SPRAVA);
  await kontext.grantPermissions(['notifications'], { origin: new URL(WEB).origin });
  await s.addInitScript(VYMYSLENY_PREHLIADAC, telefon);
  await s.reload({ waitUntil: 'networkidle' });
  await prihlasSa(s);
  await aplikacia(s);
  await s.waitForTimeout(400);
  over((await s.locator('.vyzva, .varovanie').count()) === 0, 'bez kľúča odosielateľa správa nič neponúka');
  await na(s, '#nastavenia');
  over((await s.locator('a[href="#upozornenia"]').count()) === 0, 'ani v nastaveniach');

  cast('Upozornenia na telefón – zapnutie');
  await o.zavolaj();
  await na(s, '#dnes');
  await s.reload({ waitUntil: 'networkidle' });
  await s.locator('.vyzva h2', { hasText: 'Majte správu na ploche' }).waitFor();
  over((await s.locator('.vyzva', { hasText: 'tri bodky' }).count()) === 1, 'najprv radí uložiť správu na plochu, aj keď prehliadač tlačidlo neponúkol');
  const ponukni = (vysledok) =>
    s.evaluate((v) => window.dispatchEvent(Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt: async () => ((window.ponuknute = true), { outcome: v }) })), vysledok);
  await ponukni('accepted');
  await snimka2(s, 'upozornenia-plocha');
  await s.click('text=Uložiť na plochu');
  over(await s.evaluate(() => window.ponuknute === true), 'tlačidlo otvorí ponuku prehliadača');
  await s.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
  over(await hlasenie(s, 'Správa je na ploche'), 'po uložení na plochu to povie');
  over((await s.locator('.vyzva h2').textContent()) === 'Upozornenia na tomto telefóne', 'potom ponúkne upozornenia');
  await snimka2(s, 'upozornenia-zapnut');
  await s.evaluate(() => localStorage.setItem('skuska-odpoved', 'default'));
  await s.click('text=Zapnúť upozornenia');
  over(await hlasenie(s, 'Upozornenia ostali vypnuté'), 'zavretá otázka telefónu: nič sa nezapne, dá sa skúsiť znova');
  await s.evaluate(() => localStorage.removeItem('skuska-odpoved'));
  await s.click('text=Zapnúť upozornenia');
  over((await hlasenie(s, 'Upozornenia na tomto telefóne sú zapnuté')) && (await pocet('interne.telefony', `adresa = '${telefon.adresa}'`)) === 1, 'zapnutie: telefón je zapísaný');
  over((await s.locator('.vyzva').count()) === 0, 'výzva zmizne');
  await na(s, '#nastavenia');
  await s.click('a[href="#upozornenia"]');
  await s.locator('h1', { hasText: 'Upozornenia' }).waitFor();
  over((await s.getAttribute('#spinac', 'aria-checked')) === 'true', 'v nastaveniach je prepínač zapnutý');
  await snimka(s, 'upozornenia-nastavenia');

  cast('Upozornenia na telefón – príde a otvorí');
  const cdp = await kontext.newCDPSession(s);
  let registrationId = null;
  cdp.on('ServiceWorker.workerRegistrationUpdated', ({ registrations }) => (registrationId = registrations.find((r) => r.scopeURL === SPRAVA)?.registrationId ?? registrationId));
  await cdp.send('ServiceWorker.enable');
  over(await kym(() => registrationId !== null), 'telefón má nainštalovanú obsluhu upozornení');
  /** Funkcia odošle, čo čaká; telefón zásielky prečíta a ukáže. Vráti ukázané upozornenia. */
  const dorucit = async () => {
    o.stav.zasielky.length = 0;
    await o.zavolaj();
    for (const { telo } of o.stav.zasielky) await cdp.send('ServiceWorker.deliverPushMessage', { origin: new URL(WEB).origin, registrationId, data: desifruj(telo, telefon) });
    await s.waitForTimeout(300);
    return s.evaluate(async () => (await (await navigator.serviceWorker.getRegistration()).getNotifications()).map((n) => ({ nadpis: n.title, text: n.body, odkaz: n.data.odkaz, ikona: n.icon, znacka: n.badge, kedy: n.timestamp })));
  };
  const obsluha = kontext.serviceWorkers()[0];
  const tukni = (nadpis, jeOkno = true) =>
    obsluha.evaluate(
      async ([n, okno]) => {
        // Prehliadač dovolí prepnúť okno len po skutočnom ťuknutí prstom, to sa v skúške nedá.
        WindowClient.prototype.focus = async function () {
          return this;
        };
        if (!okno) Clients.prototype.matchAll = async () => [];
        Clients.prototype.openWindow = async (adresa) => void (self.otvorene = adresa);
        const [notification] = (await self.registration.getNotifications()).filter((x) => x.title === n);
        self.dispatchEvent(new NotificationEvent('notificationclick', { notification }));
        await new Promise((r) => setTimeout(r, 100));
        return self.otvorene;
      },
      [nadpis, jeOkno],
    );

  await s.click('text=Poslať skúšobné upozornenie');
  over(await hlasenie(s, 'Skúšobné upozornenie je na ceste'), 'skúšobné upozornenie sa pošle');
  over((await dorucit()).map((n) => n.nadpis).join() === 'Skúšobné upozornenie', 'a príde');
  await tukni('Skúšobné upozornenie');

  await zakaznik({ den: '2026-12-15', cas: '10:30', meno: 'Tajné Meno', telefon: '0911 222 333' });
  const prisli = await dorucit();
  over(prisli.length === 1 && prisli[0].nadpis === 'Nová rezervácia' && prisli[0].text === 'Utorok 15. 12. o 10:30', 'nová rezervácia: telefón ukáže deň a čas', prisli);
  over(!JSON.stringify(prisli).includes('Tajné') && !o.stav.zasielky.some((x) => x.telo.includes('Tajné')), 'bez mena zákazníka');
  for (const obrazok of [prisli[0].ikona, prisli[0].znacka]) over((await s.evaluate(async (a) => (await fetch(a)).headers.get('content-type'), obrazok)) === 'image/png', `obrázok upozornenia existuje: ${path.basename(obrazok)}`);
  await tukni('Nová rezervácia');
  over(await s.locator('.detail dd', { hasText: 'Tajné Meno' }).waitFor({ timeout: 4000 }).then(() => true, () => false), 'ťuknutie otvorí práve tú rezerváciu, aj keď ju správa ešte nemala načítanú', s.url());
  over((await s.evaluate(async () => (await (await navigator.serviceWorker.getRegistration()).getNotifications()).length)) === 0, 'upozornenie po ťuknutí zmizne');

  await z.db.rpc('posli_dopyt', { druh: 'dopyt', mesto: 'Prešov', meno: 'Eva Tajná', telefon: noveCislo(), suhlas: true, trvanie: 9000, polozky: [{ nazov: 'Nida 2', pocet: '5' }, { nazov: 'Okná', pocet: '3' }] }, { teraz: TERAZ });
  await z.db.rpc('posli_dopyt', { druh: 'volanie', meno: 'Ivan Tajný', telefon: noveCislo(), suhlas: true, trvanie: 9000 }, { teraz: TERAZ });
  const dopyty = await dorucit();
  over(dopyty.some((n) => n.nadpis === 'Nový dopyt' && n.text === '2 položky, 8 kusov') && dopyty.some((n) => n.nadpis === 'Zavolajte mi späť'), 'nový dopyt aj „Zavolajte mi späť“', dopyty);
  const otvorene = await tukni('Nový dopyt', false);
  over(otvorene?.startsWith(`${SPRAVA}#dopyt/`), 'keď je správa zavretá, ťuknutie ju otvorí na tom dopyte', otvorene);

  // Odhlásený telefón po ťuknutí: po prihlásení sa ukáže to, na čo ťukol.
  const druha = await kontext.newPage();
  await druha.clock.install({ time: new Date(TERAZ) });
  const prihlasenie = await s.evaluate(() => localStorage.getItem('abc-sprava'));
  await s.evaluate(() => localStorage.removeItem('abc-sprava'));
  await druha.goto(otvorene, { waitUntil: 'networkidle' });
  await prihlasSa(druha);
  over(await druha.locator('h2', { hasText: 'Eva Tajná' }).waitFor({ timeout: 4000 }).then(() => true, () => false), 'po vypršanom prihlásení sa dopyt ukáže hneď po zadaní hesla');
  await druha.close();
  await s.evaluate((p) => localStorage.setItem('abc-sprava', p), prihlasenie);

  cast('Upozornenia na telefón – vypnutie, zákaz, odhlásenie');
  // Databáza o telefóne nevie (napríklad ho služba vyradila) – správa ho pri otvorení prihlási znova.
  await db('delete from interne.telefony');
  await na(s, '#dnes');
  await s.reload({ waitUntil: 'networkidle' });
  over(await kym(async () => (await pocet('interne.telefony')) === 1), 'stratené prihlásenie telefónu sa obnoví samo');
  await na(s, '#upozornenia');
  await s.focus('#spinac');
  await s.keyboard.press('Space');
  over((await hlasenie(s, 'sú vypnuté')) && (await pocet('interne.telefony')) === 0 && (await s.getAttribute('#spinac', 'aria-checked')) === 'false', 'vypnutie prepínačom (klávesnicou)');
  await na(s, '#dnes');
  over((await s.locator('.vyzva').count()) === 0, 'kto si ich vypol, toho výzva neotravuje');
  await na(s, '#upozornenia');
  await s.click('#spinac');
  over((await hlasenie(s, 'sú zapnuté')) && (await pocet('interne.telefony')) === 1, 'a znova zapnutie');

  await s.evaluate(() => localStorage.setItem('skuska-povolenie', 'denied'));
  await na(s, '#dnes');
  await s.reload({ waitUntil: 'networkidle' });
  over(await s.locator('.varovanie', { hasText: 'Podržte prst na ikone ABC DVERE' }).waitFor({ timeout: 4000 }).then(() => true, () => false), 'keď ich telefón zakáže, správa povie, čo spraviť');
  await snimka2(s, 'upozornenia-zakazane');
  await s.click('text=Skúsiť znova');
  over(await hlasenie(s, 'stále zakázané'), '„Skúsiť znova“ pri trvajúcom zákaze');
  await s.evaluate(() => localStorage.setItem('skuska-povolenie', 'granted'));
  await s.click('text=Skúsiť znova');
  await s.locator('.varovanie').waitFor({ state: 'detached', timeout: 4000 }).catch(() => {});
  over((await s.locator('.varovanie').count()) === 0, 'po povolení varovanie zmizne');
  await na(s, '#upozornenia');
  await s.evaluate(() => localStorage.setItem('skuska-povolenie', 'denied'));
  await s.reload({ waitUntil: 'networkidle' });
  await s.locator('.varovanie').waitFor();
  over((await s.locator('#spinac, #skusobne').count()) === 0, 'na obrazovke Upozornenia pri zákaze nie je prepínač, ktorý by nič nerobil');
  await s.evaluate(() => localStorage.setItem('skuska-povolenie', 'granted'));
  await s.click('text=Skúsiť znova');
  await s.locator('#spinac').waitFor();

  await na(s, '#odhlasit');
  await s.locator('h1', { hasText: 'Prihlásenie' }).waitFor();
  over((await pocet('interne.telefony')) === 0 && (await s.evaluate(() => localStorage.getItem('skuska-odber'))) === null, 'odhlásením sa upozornenia na telefóne vypnú');
  over(bezSietovych(chyby).length === 0, 'bez chýb v konzole', bezSietovych(chyby).slice(0, 3));
  await kontext.close();

  cast('Upozornenia – počítač a iPhone');
  {
    const { s: p, kontext: k } = await stranka(prehliadac, POCITAC, SPRAVA);
    await p.addInitScript(VYMYSLENY_PREHLIADAC, vymyslenyTelefon('https://wns2-par02p.notify.windows.com/w/?token=skuska'));
    await p.reload({ waitUntil: 'networkidle' });
    await prihlasSa(p);
    await aplikacia(p);
    await p.waitForTimeout(400);
    over((await p.locator('.vyzva').count()) === 0, 'na počítači sa nič nevnucuje');
    await na(p, '#upozornenia');
    over((await p.locator('#spinac-nazov').textContent()) === 'Upozornenia v tomto počítači', 'ale zapnúť sa dajú aj tam');
    await p.click('#spinac');
    over((await hlasenie(p, 'Upozornenia v tomto počítači sú zapnuté')) && (await pocet('interne.telefony')) === 1, 'zapnutie v počítači');
    await snimka(p, 'upozornenia-pocitac');
    await k.close();
  }
  {
    const iphone = { ...TELEFON, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1' };
    const { s: p, kontext: k } = await stranka(prehliadac, iphone, SPRAVA);
    await p.addInitScript(() => delete window.PushManager);
    await p.reload({ waitUntil: 'networkidle' });
    await prihlasSa(p);
    over(await p.locator('.vyzva', { hasText: 'Zdieľať' }).waitFor({ timeout: 4000 }).then(() => true, () => false), 'iPhone: poradí, ako správu uložiť na plochu');
    await p.click('text=Teraz nie');
    over((await p.locator('.vyzva').count()) === 0, '„Teraz nie“ výzvu schová');
    await p.reload({ waitUntil: 'networkidle' });
    await p.waitForTimeout(300);
    over((await p.locator('.vyzva').count()) === 0, 'a ostane schovaná');
    await na(p, '#upozornenia');
    over((await p.locator('.varovanie', { hasText: 'iPhone' }).count()) === 1 && (await p.locator('#spinac').count()) === 0, 'iPhone: vysvetlí, prečo sa zatiaľ nedajú zapnúť');
    await k.close();
  }

  cast('Upozornenia – ikona na plochu a vzhľad');
  {
    const { s: p, kontext: k } = await stranka(prehliadac, ANDROID, SPRAVA);
    const manifest = await p.evaluate(async () => {
      const odkaz = document.querySelector('link[rel=manifest]').href;
      const m = await (await fetch(odkaz)).json();
      const rozmery = await Promise.all(m.icons.map(async (i) => { const o = await createImageBitmap(await (await fetch(new URL(i.src, odkaz))).blob()); return `${o.width}x${o.height}` === i.sizes; }));
      return { ...m, rozmery, start: new URL(m.start_url, odkaz).href };
    });
    over(manifest.name === 'ABC DVERE' && manifest.start === SPRAVA && manifest.rozmery.every(Boolean), 'ikona a názov pre plochu sú v poriadku', manifest);
    const kontrola = await (await k.newCDPSession(p)).send('Page.getInstallabilityErrors');
    over(kontrola.installabilityErrors.filter((e) => e.errorId !== 'in-incognito').length === 0, 'Chrome nemá výhrady k uloženiu na plochu', kontrola.installabilityErrors);
    await p.goto(WEB);
    over((await p.locator('link[rel=manifest]').count()) === 0, 'verejný web sa na plochu neponúka');
    await k.close();
  }
  for (const sirka of [360, 390, 768, 1440]) {
    const { s: p, kontext: k } = await stranka(prehliadac, { ...ANDROID, nazov: String(sirka), viewport: { width: sirka, height: 844 } }, SPRAVA);
    await p.addInitScript(VYMYSLENY_PREHLIADAC, vymyslenyTelefon());
    await p.reload({ waitUntil: 'networkidle' });
    await prihlasSa(p);
    const pozri = async (nazov) => {
      const r = await p.evaluate(kontrolaRozlozenia, { koren: '.app__obsah' });
      const nizke = await p.$$eval('.app__obsah :is(a, button)', (x) => x.filter((e) => e.offsetParent && !e.closest('p, .karta__odkaz') && e.getBoundingClientRect().height < 43.5).map((e) => e.textContent.trim()));
      over((await pretecenie(p)) <= 0 && r.length === 0 && nizke.length === 0, `${sirka}: ${nazov}`, [...r.slice(0, 2), ...nizke]);
      await snimka(p, `upozornenia-${nazov.normalize('NFD').replace(/\p{M}/gu, '').replaceAll(' ', '-')}-${sirka}`);
    };
    await p.locator('.vyzva').waitFor();
    await pozri('výzva na plochu bez tlačidla');
    await p.click('text=Teraz nie');
    await pozri('výzva na upozornenia');
    await p.click('text=Zapnúť upozornenia');
    await hlasenie(p, 'zapnuté');
    await na(p, '#upozornenia');
    await pozri('nastavenie zapnuté');
    await p.evaluate(() => localStorage.setItem('skuska-povolenie', 'denied'));
    await na(p, '#dnes');
    await p.reload({ waitUntil: 'networkidle' });
    await p.locator('.varovanie').waitFor();
    await pozri('zákaz');
    await k.close();
  }
  o.zastav();
  await db('truncate interne.telefony, interne.upozornenia; update interne.upozornenia_nastavenia set verejny_kluc = null, sukromny_kluc = null');
}

/** Správa sa z webu nedá náhodou nájsť; osobné údaje sa nedostanú von. */
async function utajenie(prehliadac) {
  cast('Utajenie');
  await vycisti();
  await zakaznik({ meno: 'Tajné Meno', telefon: '0911 222 333', zaujem: 'tajný záujem' });
  const { s, kontext } = await stranka(prehliadac, POCITAC, `${WEB}#rezervacia`);
  const odpovede = [];
  s.on('response', async (o) => o.url().includes('/rpc/') && odpovede.push(await o.text().catch(() => '')));
  await s.reload({ waitUntil: 'networkidle' });
  await cakajPanel(s, 'den');
  over(odpovede.length >= 2 && !odpovede.some((t) => /Tajné|0911|tajný|kapacita|obsaden/i.test(t)), 'návštevník nedostane žiadne mená, čísla ani počty miest', odpovede);
  for (const podstranka of ['', 'katalogy/', 'skladom/', 'ochrana-osobnych-udajov/']) {
    await s.goto(WEB + podstranka);
    over((await s.locator('a[href*="/sprava"]').count()) === 0, `na stránke /${podstranka} nie je odkaz na správu`);
  }
  // Neprihlásený nesmie zavolať funkcie správy, ani keď pozná ich mená.
  for (const funkcia of ['sprava_nacitaj', 'sprava_zrus_rezervacie', 'sprava_nastav', 'sprava_dopyt']) {
    const stav = await s.evaluate(
      async ([adresa, f]) => (await fetch(`${adresa}/rest/v1/rpc/${f}`, { method: 'POST', headers: { apikey: document.body.dataset.zazemieKluc, 'content-type': 'application/json' }, body: f === 'sprava_nacitaj' ? '{}' : '{"p":{}}' })).status,
      [z.adresa, funkcia],
    );
    over(stav === 401 || stav === 403, `neprihlásený: ${funkcia} odmietnutá`, String(stav));
  }
  await kontext.close();
}

/** Denná kontrola, ktorú spúšťa GitHub. */
async function dennaKontrola() {
  cast('Denná kontrola zázemia');
  await vycisti();
  await db("update public.nastavenia set posledna_kontrola = null where id");
  await zakaznik({ meno: 'Dávna Návšteva' });
  await db("update public.rezervacie set zaciatok = $1::timestamptz - interval '13 months'", TERAZ);
  await zakaznik({ meno: 'Nová Návšteva' });
  const spusti = (zazemie) =>
    new Promise((hotovo) =>
      spawn(process.execPath, ['scripts/denna-kontrola.mjs'], { cwd: KOREN, stdio: 'ignore', env: { ...process.env, ABC_PAUZA_MS: '10', ABC_WEB: WEB, ABC_ZAZEMIE: JSON.stringify(zazemie) } }).on('exit', hotovo),
    );
  const pripojene = { adresa: z.adresa, verejnyKluc: VEREJNY_KLUC };
  over((await spusti(pripojene)) === 0 && (await jedno('select posledna_kontrola is not null from public.nastavenia')), 'zavolá databázu a tá si zapíše dátum');
  over((await jedno("select string_agg(meno, ',') from public.rezervacie")) === 'Nová Návšteva', 'rezervácia staršia než 12 mesiacov sa zmaže, nová ostane');
  z.stav.vypadok = true;
  over((await spusti(pripojene)) === 1, 'pri výpadku skončí chybou (GitHub vtedy pošle e-mail)');
  z.stav.vypadok = false;
  over((await spusti({ adresa: '', verejnyKluc: '' })) === 0, 'kým zázemie nie je pripojené, nerobí nič');
}

try {
  // Upozornenia si prehliadač nechá u seba, do Windowsu ich neposiela.
  const chrome = await chromium.launch({ channel: 'chrome', args: ['--disable-features=NativeNotifications,SystemNotifications'] });
  const safari = await webkit.launch();
  const casti = {
    denna: () => dennaKontrola(),
    'chrome-rezervacia': () => rezervacia(chrome, POCITAC, 'Chrome'),
    subeznost: () => subeznost(chrome),
    'chrome-dopyt': () => zoznamDopytu(chrome, POCITAC, 'Chrome'),
    'chrome-formulare': () => formulareAHodiny(chrome, POCITAC, 'Chrome'),
    'chrome-sprava': () => sprava(chrome, POCITAC, 'Chrome'),
    zaplavenie: () => zaplavenie(chrome),
    utajenie: () => utajenie(chrome),
    upozornenia: () => upozornenia(chrome),
    'safari-rezervacia': () => rezervacia(safari, TELEFON, 'Safari (WebKit)'),
    'safari-dopyt': () => zoznamDopytu(safari, TELEFON, 'Safari (WebKit)'),
    'safari-formulare': () => formulareAHodiny(safari, TELEFON, 'Safari (WebKit)'),
    'safari-sprava': () => sprava(safari, TELEFON, 'Safari (WebKit)'),
    vzhlad: () => vzhlad(chrome),
  };
  const vybrane = process.argv.slice(2);
  for (const [nazov, spusti] of Object.entries(casti)) if (!vybrane.length || vybrane.includes(nazov)) await spusti();
  await chrome.close();
  await safari.close();
} catch (chyba) {
  problemy.push(`${kde}: skúška sa zastavila – ${chyba.message.split('\n')[0]}`);
  console.error(chyba);
  await poslednaStranka?.screenshot({ path: path.join(CIEL, 'etapa5-ZASTAVENE.png') }).catch(() => {});
}

console.log(`\n${problemy.length === 0 ? 'VŠETKO V PORIADKU' : 'PROBLÉMY'}: v poriadku ${vPoriadku}, problémy ${problemy.length}`);
for (const p of problemy) console.log(`  ! ${p}`);
webServer.close();
await z.zastav();
process.exit(problemy.length === 0 ? 0 : 1);
