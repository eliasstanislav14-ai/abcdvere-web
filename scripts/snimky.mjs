/**
 * SNÍMKY OBRAZOVKY A KONTROLA ÚVODU
 *
 * Otvorí web v prehliadači Chrome „na pozadí“ (bez okna, s prázdnym dočasným
 * profilom – vašich účtov sa nedotkne), odfotí úvod v rôznych veľkostiach
 * obrazovky a skontroluje to, čo sa má pred odovzdaním etapy overiť:
 * či sa úvod zmestí na obrazovku, či nič nepretŕča do strany, označenie dverí
 * (nálepka, slovo, dovetok, kontrast písma), ovládanie klávesnicou, vypnuté
 * animácie a chyby v konzole.
 *
 * Výstup ide do `test-vystupy/snimky/` (nezverejňuje sa).
 *
 * Spustenie:
 *   node scripts/snimky.mjs                          proti miestnemu náhľadu
 *   node scripts/snimky.mjs https://…/abcdvere-web/  proti nasadenému webu
 */
import puppeteer from 'puppeteer-core';
import sharp from 'sharp';
import { appendFileSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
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

/** Veľkosti zo zadania (počítač, dva telefóny, tablet) a pár ďalších na istotu. */
const OBRAZOVKY = [
  { nazov: '1440x900', width: 1440, height: 900, deviceScaleFactor: 1, isMobile: false },
  { nazov: '390x844', width: 390, height: 844, deviceScaleFactor: 2, isMobile: true },
  { nazov: '360x640', width: 360, height: 640, deviceScaleFactor: 2, isMobile: true },
  { nazov: '768x1024', width: 768, height: 1024, deviceScaleFactor: 1, isMobile: true },
  { nazov: '1366x768', width: 1366, height: 768, deviceScaleFactor: 1, isMobile: false },
  { nazov: '1024x768', width: 1024, height: 768, deviceScaleFactor: 1, isMobile: false },
  { nazov: '1920x1080', width: 1920, height: 1080, deviceScaleFactor: 1, isMobile: false },
];

/**
 * Označenie dverí presne podľa tabuľky v zadaní (kapitola 3.4):
 * celý názov pre čítačky → slovo a dva riadky dovetku na mobile.
 */
const OZNACENIE = {
  'Rezervovať návštevu showroomu': { slovo: 'Rezervácia', riadky: ['návštevy', 'showroomu'] },
  'Najpredávanejšie modely skladom': { slovo: 'Skladom', riadky: ['dvere', 'do 7 dní'] },
  'Katalógy na stiahnutie': { slovo: 'Katalógy', riadky: ['a letáky na', 'stiahnutie'] },
  'Produkty a služby': { slovo: 'Sortiment', riadky: ['produkty', 'a služby'] },
};
const NAJMENSI_KONTRAST = 4.5;

const cakaj = (ms) => new Promise((hotovo) => setTimeout(hotovo, ms));
const subor = (nazov) => path.join(CIEL, `${PREDPONA}${nazov}.png`);
const na1 = (cislo) => Math.round(cislo * 10) / 10;

const program = PREHLIADACE.find((cesta) => existsSync(cesta));
if (!program) {
  console.error('Nenašiel som Chrome ani Edge.');
  process.exit(1);
}

await mkdir(CIEL, { recursive: true });

// --- Poistky proti zaseknutiu -------------------------------------------------
// 1. Všetko, čo skript vypíše, ide s časom aj do súboru priebeh.log – dá sa doň
//    pozrieť počas behu a hneď je vidno, či skript pracuje a kde práve je.
// 2. Celý beh má časový limit (predvolene 6 minút, dá sa zmeniť: LIMIT_MIN=10).
//    Po jeho prekročení skript zatvorí prehliadač a skončí s chybou.
// 3. Jednotlivé úkony v prehliadači majú vlastný limit 45 sekúnd.
const PRIEBEH = path.join(CIEL, `${PREDPONA}priebeh.log`);
const LIMIT_MIN = Number(process.env.LIMIT_MIN ?? 6);
const zaciatok = Date.now();
mkdirSync(CIEL, { recursive: true });
writeFileSync(PRIEBEH, `Adresa: ${ADRESA}\n`);
const povodnyVypis = console.log.bind(console);
let poslednyVypis = '';
console.log = (...casti) => {
  const text = casti.join(' ');
  if (text.trim()) poslednyVypis = text.trim().split('\n').at(-1);
  appendFileSync(PRIEBEH, `[${String(Math.round((Date.now() - zaciatok) / 1000)).padStart(3)} s] ${text}\n`);
  povodnyVypis(...casti);
};

const profil = await mkdtemp(path.join(os.tmpdir(), 'abc-snimky-'));
const prehliadac = await puppeteer.launch({
  executablePath: program,
  headless: true,
  userDataDir: profil,
  protocolTimeout: 45_000,
  args: ['--no-first-run', '--no-default-browser-check', '--hide-scrollbars'],
});

/** Núdzové ukončenie: zabije prehliadač, uprace dočasný profil a skončí. */
function ukonci(dovod, kod) {
  console.log(`\nSKRIPT UKONČENÝ: ${dovod}\n  naposledy vypísal: „${poslednyVypis}“`);
  try {
    prehliadac.process()?.kill();
  } catch {}
  try {
    rmSync(profil, { recursive: true, force: true });
  } catch {}
  process.exit(kod);
}
setTimeout(() => ukonci(`prekročený časový limit ${LIMIT_MIN} min`, 3), LIMIT_MIN * 60_000).unref();
process.on('unhandledRejection', (chyba) => ukonci(`chyba – ${chyba?.message ?? chyba}`, 1));
process.on('uncaughtException', (chyba) => ukonci(`chyba – ${chyba?.message ?? chyba}`, 1));

const problemy = [];
const zaznam = (text) => {
  problemy.push(text);
  console.log(`  ! ${text}`);
};

async function novaStranka(obrazovka, { bezPohybu = false } = {}) {
  const stranka = await prehliadac.newPage();
  stranka.setDefaultTimeout(20_000);
  stranka.setDefaultNavigationTimeout(45_000);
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

/** Sekcie hlavnej stránky (etapa 2) a šírky, na ktorých sa fotia jednotlivo. */
const SEKCIE = ['skladom', 'showroom', 'sortiment', 'realizacie', 'spolupraca', 'recenzie', 'otazky', 'rezervacia'];
const SEKCIE_NA_SIRKACH = [1440, 768, 390];

/** Prejde stránku odhora dole, aby sa načítali obrázky, ktoré sa načítavajú až pri skrolovaní. */
async function prejdiStranku(stranka) {
  await stranka.evaluate(async () => {
    const krok = window.innerHeight * 0.8;
    for (let y = 0; y < document.documentElement.scrollHeight; y += krok) {
      window.scrollTo({ top: y, behavior: 'instant' }); // stránka má plynulé skrolovanie – tu ho nechceme
      await new Promise((hotovo) => setTimeout(hotovo, 120));
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
    // Počká na rozbehnuté obrázky, najviac však 3 sekundy.
    await Promise.race([
      Promise.all(
        [...document.images]
          .filter((o) => !o.complete)
          .map((o) => new Promise((hotovo) => o.addEventListener('load', hotovo, { once: true }))),
      ),
      new Promise((hotovo) => setTimeout(hotovo, 3000)),
    ]);
  });
  await cakaj(400);
}

/**
 * Zmeria to, čo má platiť na každej šírke. Krídla pred meraním narovná
 * (žlté je pootvorené o pár stupňov), aby boli rozmery presné, a narovnané
 * ich nechá – nasleduje meranie kontrastu.
 */
function meraj(stranka) {
  return stranka.evaluate(() => {
    const styl = document.createElement('style');
    styl.textContent =
      '.dvere__kridlo{transform:none!important;animation:none!important;transition:none!important}';
    document.head.appendChild(styl);

    const obdlznik = (selektor) => document.querySelector(selektor)?.getBoundingClientRect();
    /** Obdĺžnik samotného textu (nie celého riadku). */
    const obdlznikTextu = (prvok) => {
      const rozsah = document.createRange();
      rozsah.selectNodeContents(prvok);
      return rozsah.getBoundingClientRect();
    };
    const jednoduchy = (o) => ({ x: o.left, y: o.top, sirka: o.width, vyska: o.height });

    const uvod = obdlznik('.uvod');
    const dvere = [...document.querySelectorAll('[data-dvere]')].map((prvok) => {
      const o = prvok.getBoundingClientRect();
      const kridlo = prvok.querySelector('.dvere__kridlo');
      const k = kridlo.getBoundingClientRect();
      const nalepka = prvok.querySelector('.dvere__nalepka').getBoundingClientRect();
      const ikona = prvok.querySelector('.dvere__nalepka svg').getBoundingClientRect();
      const slovoPrvok = prvok.querySelector('.dvere__slovo');
      const dovetokPrvok = prvok.querySelector('.dvere__dovetok');
      const slovo = obdlznikTextu(slovoPrvok);
      const casti = [...dovetokPrvok.querySelectorAll('span')].map((cast) => ({
        text: cast.textContent.replace(/\s+/g, ' ').trim(),
        o: obdlznikTextu(cast),
      }));
      // Časti dovetku, ktoré sú v rovnakej výške, tvoria jeden riadok.
      const riadky = [];
      for (const cast of casti) {
        const posledny = riadky.at(-1);
        if (posledny && Math.abs(posledny.y - cast.o.top) < 3) posledny.text += ` ${cast.text}`;
        else riadky.push({ y: cast.o.top, text: cast.text });
      }
      const klucka = prvok.querySelector('.dvere__klucka').getBoundingClientRect();
      const vKridle = (r) =>
        r.left >= k.left + 1.5 && r.right <= k.right - 1.5 && r.top >= k.top + 1.5 && r.bottom <= k.bottom - 1.5;
      const spodokNapisu = Math.max(...casti.map((cast) => cast.o.bottom));
      const farba = getComputedStyle(slovoPrvok).color;

      return {
        nazov: prvok.querySelector('.len-pre-citacky').textContent.trim(),
        x: Math.round(o.left),
        y: Math.round(o.top),
        sirka: Math.round(o.width),
        vyska: Math.round(o.height),
        // Pomer strán samotného krídla (šírka k výške); skutočné dvere majú asi 0,40.
        pomerKridla: Math.round((kridlo.offsetWidth / kridlo.offsetHeight) * 100) / 100,
        nalepka: Math.round(nalepka.width),
        ikona: Math.round(ikona.width),
        slovo: slovoPrvok.textContent.trim(),
        pismoSlova: parseFloat(getComputedStyle(slovoPrvok).fontSize),
        pismoDovetku: parseFloat(getComputedStyle(dovetokPrvok).fontSize),
        riadky: riadky.map((r) => r.text),
        // Voľné miesto vľavo a vpravo od slova (po hranu krídla).
        okrajSlova: Math.min(slovo.left - k.left, k.right - slovo.right),
        // Najmenšia medzera medzi textom a hranou krídla.
        okraj: Math.min(slovo.left - k.left, k.right - slovo.right, ...casti.flatMap((c) => [c.o.left - k.left, k.right - c.o.right])),
        vsetkoVKridle: [nalepka, slovo, ...casti.map((c) => c.o)].every(vKridle),
        // Kde končí nápis a kde začína kľučka (v percentách výšky krídla).
        spodokNapisu: Math.round(((spodokNapisu - k.top) / k.height) * 100),
        vrchKlucky: Math.round(((klucka.top - k.top) / k.height) * 100),
        bielePismo: farba === 'rgb(255, 255, 255)',
        farba,
        obdlznikSlova: jednoduchy(slovo),
        obdlznikyDovetku: casti.map((c) => jednoduchy(c.o)),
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
      },
      pismoNacitane: document.fonts.check('850 40px "Archivo Variable"'),
      telefonViditelny: telefon.width > 0 && telefon.top >= 0 && telefon.bottom <= window.innerHeight,
      stav: document.querySelector('[data-stav]').textContent.replace(/\s+/g, ' ').trim(),
      dvere,
    };
  });
}

/** Jas jedného bodu podľa pravidiel prístupnosti (WCAG), 0 = čierna, 1 = biela. */
function jas(r, g, b) {
  const kanal = (hodnota) => {
    const c = hodnota / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * kanal(r) + 0.7152 * kanal(g) + 0.0722 * kanal(b);
}

/**
 * Kontrast nápisu voči tomu, čo je pod ním. Nápis sa na chvíľu skryje, odfotí
 * sa pozadie presne pod slovom a pod dovetkom a berie sa najhorší bod:
 * pre biele písmo najsvetlejší, pre čierne najtmavší.
 */
async function kontrastNapisov(stranka, dvere) {
  await stranka.addStyleTag({ content: '.dvere__slovo,.dvere__dovetok{visibility:hidden!important}' });
  const vysledky = [];
  for (const d of dvere) {
    let najhorsi = d.bielePismo ? 0 : 1;
    for (const o of [d.obdlznikSlova, ...d.obdlznikyDovetku]) {
      const png = await stranka.screenshot({
        clip: { x: o.x - 1, y: o.y - 1, width: o.sirka + 2, height: o.vyska + 2 },
      });
      const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
      for (let i = 0; i < data.length; i += info.channels) {
        const j = jas(data[i], data[i + 1], data[i + 2]);
        najhorsi = d.bielePismo ? Math.max(najhorsi, j) : Math.min(najhorsi, j);
      }
    }
    vysledky.push(d.bielePismo ? 1.05 / (najhorsi + 0.05) : (najhorsi + 0.05) / 0.05);
  }
  return vysledky;
}

// --- 1. Snímky a merania na všetkých šírkach --------------------------------
for (const obrazovka of OBRAZOVKY) {
  console.log(`\n${obrazovka.nazov}`);
  const stranka = await novaStranka(obrazovka);
  await stranka.screenshot({ path: subor(`uvod-${obrazovka.nazov}`) });
  await prejdiStranku(stranka);
  // Chrome nevie odfotiť obrázok vyšší ako 16 384 bodov (zvyšok by zopakoval odhora),
  // preto sa veľmi dlhá stránka na telefóne fotí v jednoduchej hustote bodov.
  const privysoka = (await stranka.evaluate(() => document.documentElement.scrollHeight)) * obrazovka.deviceScaleFactor > 16000;
  if (privysoka) await stranka.setViewport({ ...obrazovka, deviceScaleFactor: 1, hasTouch: obrazovka.isMobile });
  await stranka.screenshot({ path: subor(`cela-${obrazovka.nazov}`), fullPage: true });
  if (privysoka) await stranka.setViewport({ ...obrazovka, hasTouch: obrazovka.isMobile });
  if (SEKCIE_NA_SIRKACH.includes(obrazovka.width)) {
    for (const id of SEKCIE) {
      const sekcia = await stranka.$(`#${id}`);
      if (!sekcia) {
        zaznam(`${obrazovka.nazov}: chýba sekcia #${id}`);
        continue;
      }
      await sekcia.evaluate((prvok) => prvok.scrollIntoView({ block: 'start', behavior: 'instant' }));
      await cakaj(350);
      await sekcia.screenshot({ path: subor(`sekcia-${id}-${obrazovka.nazov}`) });
    }
    await stranka.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await cakaj(300);
  }

  const m = await meraj(stranka);
  const kontrasty = await kontrastNapisov(stranka, m.dvere);
  const mobil = obrazovka.width < 768;
  const d0 = m.dvere[0];

  console.log(
    `  úvod končí vo výške ${m.koniecUvodu} z ${m.okno.vyska} px · nadpis ${na1(m.nadpis.pismo)} px, ${m.nadpis.riadky} riadky · stav: „${m.stav}“`,
  );
  console.log(
    `  dvere ${d0.sirka}×${d0.vyska} · krídlo šírka k výške ${d0.pomerKridla} · nálepka ${d0.nalepka} px (obrázok ${d0.ikona} px) · slovo ${na1(d0.pismoSlova)} px · dovetok ${na1(d0.pismoDovetku)} px`,
  );
  console.log(
    `  nápis končí v ${m.dvere.map((d) => d.spodokNapisu).join('/')} % výšky krídla, kľučka začína v ${d0.vrchKlucky} % · najmenší okraj textu ${na1(Math.min(...m.dvere.map((d) => d.okraj)))} px`,
  );
  console.log(
    `  dovetky: ${m.dvere.map((d) => d.riadky.join(' / ')).join(' · ')}`,
  );
  console.log(
    `  kontrast písma: ${m.dvere.map((d, i) => `${d.slovo} ${na1(kontrasty[i])} : 1`).join(' · ')}`,
  );

  if (m.sirkaStranky > m.okno.sirka) zaznam(`${obrazovka.nazov}: stránka pretŕča do strany (${m.sirkaStranky} px)`);
  if (m.koniecUvodu > m.okno.vyska) zaznam(`${obrazovka.nazov}: úvod sa nezmestí na obrazovku`);
  if (!m.pismoNacitane) zaznam(`${obrazovka.nazov}: písmo Archivo sa nenačítalo`);
  if (!m.telefonViditelny) zaznam(`${obrazovka.nazov}: telefón nie je viditeľný`);
  if (new Set(m.dvere.map((d) => d.y)).size !== 1) zaznam(`${obrazovka.nazov}: dvere nie sú v jednom rade`);
  // Na telefóne sú žlté dvere zámerne o kúsok širšie (slovo „Rezervácia“ potrebuje miesto).
  const ostatne = m.dvere.slice(mobil && obrazovka.width < 480 ? 1 : 0);
  if (new Set(ostatne.map((d) => `${d.sirka}×${d.vyska}`)).size !== 1) zaznam(`${obrazovka.nazov}: dvere nie sú rovnako veľké`);
  if (new Set(m.dvere.map((d) => d.vyska)).size !== 1) zaznam(`${obrazovka.nazov}: dvere nie sú rovnako vysoké`);
  if (d0.sirka > ostatne[0].sirka * 1.1) zaznam(`${obrazovka.nazov}: žlté dvere sú širšie o viac ako 10 %`);
  if (mobil) {
    console.log(`  voľné miesto vedľa slov: ${m.dvere.map((d) => `${d.slovo} ${na1(d.okrajSlova)} px`).join(' · ')}`);
    if (d0.okrajSlova < 6) zaznam(`${obrazovka.nazov}: slovo „${d0.slovo}“ má vedľa seba len ${na1(d0.okrajSlova)} px`);
  }
  if (m.dvere.length !== 4) zaznam(`${obrazovka.nazov}: na úvode nie sú štyri dvere`);

  m.dvere.forEach((d, i) => {
    const ocakavane = OZNACENIE[d.nazov];
    const kde = `${obrazovka.nazov}, dvere „${d.nazov}“`;
    if (!ocakavane) return zaznam(`${kde}: názov nie je v tabuľke zo zadania`);
    if (d.slovo !== ocakavane.slovo) zaznam(`${kde}: slovo má byť „${ocakavane.slovo}“, je „${d.slovo}“`);
    if (!d.vsetkoVKridle) zaznam(`${kde}: nálepka alebo text presahuje krídlo`);
    if (d.spodokNapisu >= d.vrchKlucky) zaznam(`${kde}: nápis zasahuje do výšky kľučky`);
    if (kontrasty[i] < NAJMENSI_KONTRAST) zaznam(`${kde}: kontrast písma len ${na1(kontrasty[i])} : 1`);
    if (d.bielePismo !== /wotan|skladom|Produkty/i.test(d.nazov)) zaznam(`${kde}: nečakaná farba písma ${d.farba}`);
    if (mobil) {
      if (d.pismoSlova < 16) zaznam(`${kde}: slovo je menšie ako 16 px`);
      if (d.pismoDovetku < 12) zaznam(`${kde}: dovetok je menší ako 12 px`);
      if (d.riadky.join('|') !== ocakavane.riadky.join('|'))
        zaznam(`${kde}: dovetok má byť „${ocakavane.riadky.join(' / ')}“, je „${d.riadky.join(' / ')}“`);
    } else {
      if (obrazovka.width >= 1024 && (d.pismoSlova < 26 || d.pismoSlova > 30)) zaznam(`${kde}: slovo má mať 26 – 30 px, má ${na1(d.pismoSlova)}`);
      if (obrazovka.width >= 1024 && (d.pismoDovetku < 13 || d.pismoDovetku > 14)) zaznam(`${kde}: dovetok má mať 13 – 14 px, má ${na1(d.pismoDovetku)}`);
      if (d.riadky.length > 2) zaznam(`${kde}: dovetok má viac ako dva riadky`);
      if (d.riadky.join(' ') !== ocakavane.riadky.join(' ')) zaznam(`${kde}: dovetok má iný text: „${d.riadky.join(' ')}“`);
    }
  });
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
        // Názov tak, ako ho prečíta čítačka obrazovky.
        const nazov =
          p.getAttribute('aria-label') ||
          p.querySelector(':scope > .len-pre-citacky')?.textContent ||
          p.textContent;
        return {
          nazov: nazov.replace(/\s+/g, ' ').trim(),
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
  const nazvyDveri = poradie.filter((p) => p.dvere).map((p) => p.nazov);
  if (nazvyDveri.join('|') !== Object.keys(OZNACENIE).join('|'))
    zaznam(`klávesnica: názvy dverí pre čítačky nesedia so zadaním (${nazvyDveri.join(', ')})`);

  // Enter na dverách: krídlo sa otvorí a stránka prejde na cieľ (podstránku alebo
  // časť tejto stránky – podľa toho, kam dvere vedú).
  const cielDveri = await stranka.evaluate(() => {
    const d = document.querySelectorAll('[data-dvere]')[1];
    d.focus();
    return d.href;
  });
  const prechod = stranka.waitForNavigation({ timeout: 8000 }).catch(() => null);
  await stranka.keyboard.press('Enter');
  await cakaj(330);
  await stranka.screenshot({ path: subor('pocitac-dvere-sa-otvaraju') });
  const ineStranka = new URL(cielDveri).pathname !== new URL(stranka.url()).pathname;
  if (ineStranka) await prechod;
  else await cakaj(1500);
  const poKliku = stranka.url();
  console.log(`  po stlačení Enter: adresa ${poKliku.replace(ADRESA, '/')}`);
  if (poKliku !== cielDveri) zaznam(`klik na dvere: stránka neprešla na cieľ (${cielDveri})`);
  if (ineStranka) await stranka.goto(ADRESA, { waitUntil: 'networkidle0' });

  // Ikonky v pätičke: majú názov pre čítačky a dá sa do nich trafiť prstom.
  await stranka.evaluate(() => document.querySelector('.paticka__siete').scrollIntoView({ block: 'center', behavior: 'instant' }));
  await cakaj(700);
  await stranka.screenshot({ path: subor('pocitac-paticka') });
  const siete = await stranka.evaluate(() =>
    [...document.querySelectorAll('.paticka__siete a')].map((a) => {
      const o = a.getBoundingClientRect();
      return { nazov: a.getAttribute('aria-label'), ciel: a.href, sirka: Math.round(o.width), vyska: Math.round(o.height), ikona: !!a.querySelector('svg') };
    }),
  );
  console.log(`  ikonky v pätičke: ${siete.map((s) => `${s.nazov} (${s.sirka}×${s.vyska} px)`).join(', ')}`);
  if (siete.length !== 2) zaznam('pätička: majú tam byť dve ikonky (Facebook, Instagram)');
  for (const s of siete) {
    if (!s.nazov || !s.ikona) zaznam(`pätička: ikonka ${s.ciel} nemá názov alebo obrázok`);
    if (s.sirka < 44 || s.vyska < 44) zaznam(`pätička: ikonka „${s.nazov}“ je menšia ako 44 px`);
  }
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

// --- 5. Obsah hlavnej stránky (etapa 2) ---------------------------------------
for (const obrazovka of [OBRAZOVKY[0], OBRAZOVKY[1]]) {
  console.log(`\nObsah stránky – ${obrazovka.nazov}`);
  const stranka = await novaStranka(obrazovka);
  await prejdiStranku(stranka);

  // Zástupné texty, parkovanie, obdobie showroomu.
  const obsah = await stranka.evaluate(() => {
    const text = document.body.innerText;
    const viditelne = (selektor) => [...document.querySelectorAll(selektor)].filter((p) => p.getClientRects().length > 0);
    return {
      zastupne: (text.match(/\[DOPLNIŤ[^\]]*\]/g) ?? []).length,
      parkovanie: text.split(/\n|(?<=[.!?])\s/).filter((veta) => /parkov/i.test(veta)).map((v) => v.trim()),
      fazy: viditelne('[data-faza]').map((p) => p.dataset.faza),
      adresy: [...new Set(viditelne('[data-plati]').map((p) => p.dataset.plati))],
      modely: viditelne('.model').length,
      fotky: viditelne('.galeria__fotka').length,
      otazky: viditelne('details').length,
      kroky: viditelne('[data-krok]').length,
      rozbiteObrazky: [...document.images].filter((o) => o.complete && o.hasAttribute('src') && o.naturalWidth === 0).map((o) => o.currentSrc || o.getAttribute('src')),
      malePismo: [...document.querySelectorAll('main *')]
        .filter((p) => p.children.length === 0 && p.textContent.trim() && p.getClientRects().length > 0)
        .filter((p) => parseFloat(getComputedStyle(p).fontSize) < 12 && !p.closest('.len-pre-citacky'))
        .map((p) => `${p.textContent.trim().slice(0, 24)} (${getComputedStyle(p).fontSize})`),
    };
  });
  console.log(`  modelov ${obsah.modely} · fotiek ${obsah.fotky} · otázok ${obsah.otazky} · krokov ${obsah.kroky}`);
  console.log(`  obdobie showroomu: ${obsah.fazy.join(', ')} · adresa: ${obsah.adresy.join(', ')}`);
  console.log(`  vety o parkovaní: ${obsah.parkovanie.map((v) => `„${v}“`).join(' ') || 'žiadne'}`);
  if (obsah.zastupne > 0) zaznam(`${obrazovka.nazov}: na stránke je zástupný text [DOPLNIŤ]`);
  if (obsah.modely !== 8) zaznam(`${obrazovka.nazov}: má byť 8 modelov, je ${obsah.modely}`);
  if (obsah.fotky !== 8) zaznam(`${obrazovka.nazov}: má byť 8 fotiek realizácií, je ${obsah.fotky}`);
  if (obsah.otazky !== 6) zaznam(`${obrazovka.nazov}: má byť 6 otázok, je ${obsah.otazky}`);
  if (obsah.kroky !== 4) zaznam(`${obrazovka.nazov}: majú byť 4 kroky spolupráce, je ${obsah.kroky}`);
  if (obsah.fazy.length !== 1) zaznam(`${obrazovka.nazov}: v páse o showroome má byť vidno práve jedno obdobie`);
  if (obsah.adresy.length !== 1) zaznam(`${obrazovka.nazov}: má byť vidno len jednu adresu (pred alebo po sťahovaní)`);
  if (obsah.adresy[0] === 'pred' && obsah.parkovanie.some((v) => !/15/.test(v))) zaznam(`${obrazovka.nazov}: veta o parkovaní, ktorá sa netýka čísla 15`);
  for (const o of obsah.rozbiteObrazky) zaznam(`${obrazovka.nazov}: obrázok sa nenačítal: ${o}`);
  for (const p of obsah.malePismo) zaznam(`${obrazovka.nazov}: príliš malé písmo: ${p}`);

  console.log('  … prepínam dekor');
  // Prepnutie dekoru: Kleopatra → kašmír premium (iná cena, novinka).
  const karta = '.model[data-model="Kleopatra"]';
  await stranka.$eval(karta, (prvok) => prvok.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await cakaj(400);
  const pred = await stranka.$eval(karta, (k) => ({ cena: k.querySelector('[data-pole="cena"]').textContent, obrazok: k.querySelector('[data-kridlo] img').currentSrc }));
  await stranka.$eval(`${karta} .model__vzorka[data-dekor="kasmir-premium"]`, (tlacidlo) => tlacidlo.click());
  await cakaj(260);
  await stranka.screenshot({ path: subor(`dekor-sa-zasuva-${obrazovka.nazov}`) });
  await cakaj(1100);
  const po = await stranka.$eval(karta, (k) => ({
    cena: k.querySelector('[data-pole="cena"]').textContent,
    nazvy: [...k.querySelectorAll('[data-pole="nazov"]')].map((p) => p.textContent),
    detail: k.querySelector('[data-pole="detail"]').textContent,
    novinka: !k.querySelector('[data-pole="novinka"]').hidden,
    obrazkov: k.querySelectorAll('[data-kridlo] img').length,
    obrazok: k.querySelector('[data-kridlo] img').currentSrc,
    nacitany: k.querySelector('[data-kridlo] img').naturalWidth > 0,
    stlacene: k.querySelectorAll('.model__vzorka[aria-pressed="true"]').length,
  }));
  await stranka.screenshot({ path: subor(`dekor-prepnuty-${obrazovka.nazov}`) });
  console.log(`  Kleopatra: ${pred.cena} → ${po.cena}, dekor „${po.nazvy.join(' / ')}“, ${po.detail}, novinka: ${po.novinka ? 'áno' : 'nie'}`);
  if (po.cena.replace(/\s/g, ' ') !== '205 €') zaznam(`${obrazovka.nazov}: po prepnutí dekoru má byť cena 205 €, je ${po.cena}`);
  if (po.nazvy.some((n) => n !== 'kašmír premium')) zaznam(`${obrazovka.nazov}: názov dekoru sa neprepísal`);
  if (!po.novinka) zaznam(`${obrazovka.nazov}: pri novinke chýba označenie`);
  if (po.obrazkov !== 1 || !po.nacitany || po.obrazok === pred.obrazok) zaznam(`${obrazovka.nazov}: obrázok krídla sa neprepol správne`);
  if (po.stlacene !== 1) zaznam(`${obrazovka.nazov}: má byť označená práve jedna vzorka`);

  // „Pridať do dopytu“ → prvé dvere otvoria bočné okno s dopytom.
  await stranka.$eval(`${karta} [data-pridat]`, (tlacidlo) => tlacidlo.click());
  await cakaj(600);
  const zaujem = await stranka.evaluate(() => {
    const okno = document.querySelector('[data-dopyt-okno]');
    return {
      otvorene: okno?.open ?? false,
      model: okno?.querySelector('.vec h3')?.textContent ?? '',
      dekor: okno?.querySelector('.vec__pod strong')?.textContent ?? '',
    };
  });
  await stranka.screenshot({ path: subor(`zaujem-${obrazovka.nazov}`) });
  console.log(`  záujem: okno s dopytom ${zaujem.otvorene ? 'otvorené' : 'NEOTVORENÉ'} · model „${zaujem.model}“ · dekor „${zaujem.dekor}“`);
  if (!zaujem.otvorene || zaujem.model !== 'Kleopatra' || zaujem.dekor !== 'kašmír premium')
    zaznam(`${obrazovka.nazov}: tlačidlo „Pridať do dopytu“ neotvorilo dopyt s modelom a dekorom`);
  await stranka.keyboard.press('Escape');
  await cakaj(300);

  console.log('  … otázky a galéria');
  // Časté otázky: rozbalenie klávesnicou.
  await stranka.$eval('#otazky', (prvok) => prvok.scrollIntoView({ block: 'start', behavior: 'instant' }));
  await stranka.focus('#otazky summary');
  await stranka.keyboard.press('Enter');
  await cakaj(600);
  const otvorena = await stranka.$eval('#otazky details', (d) => d.open && d.querySelector('p').getBoundingClientRect().height > 10);
  await stranka.screenshot({ path: subor(`otazka-otvorena-${obrazovka.nazov}`) });
  console.log(`  otázka sa klávesom Enter rozbalila: ${otvorena ? 'áno' : 'NIE'}`);
  if (!otvorena) zaznam(`${obrazovka.nazov}: otázka sa nerozbalila`);

  // Galéria: otvorenie, šípka, Esc, návrat fokusu.
  await stranka.$eval('#realizacie', (prvok) => prvok.scrollIntoView({ block: 'start', behavior: 'instant' }));
  await cakaj(300);
  await stranka.focus('.galeria__fotka');
  await stranka.keyboard.press('Enter');
  await cakaj(150);
  await stranka.screenshot({ path: subor(`galeria-sa-otvara-${obrazovka.nazov}`) });
  await cakaj(700);
  await stranka.screenshot({ path: subor(`galeria-otvorena-${obrazovka.nazov}`) });
  const prva = await stranka.$eval('[data-nahlad]', (d) => ({ otvoreny: d.open, popis: d.querySelector('[data-nahlad-popis]').textContent }));
  await stranka.keyboard.press('ArrowRight');
  await cakaj(200);
  const druha = await stranka.$eval('[data-nahlad-popis]', (p) => p.textContent);
  await stranka.keyboard.press('Escape');
  await cakaj(200);
  const poZavreti = await stranka.evaluate(() => ({
    otvoreny: document.querySelector('[data-nahlad]').open,
    fokus: document.activeElement?.matches('.galeria__fotka') ?? false,
  }));
  console.log(`  galéria: otvorená ${prva.otvoreny ? 'áno' : 'NIE'}, šípka zmenila fotku ${prva.popis !== druha ? 'áno' : 'NIE'}, Esc zavrel ${!poZavreti.otvoreny ? 'áno' : 'NIE'}, fokus sa vrátil ${poZavreti.fokus ? 'áno' : 'NIE'}`);
  if (!prva.otvoreny || prva.popis === druha || poZavreti.otvoreny || !poZavreti.fokus) zaznam(`${obrazovka.nazov}: veľký náhľad fotky nefunguje správne`);

  // Spolupráca: čiara sa pri skrolovaní dokresľuje.
  const postupy = [];
  for (const blok of ['end', 'center', 'start']) {
    await stranka.$eval('[data-kroky]', (prvok, b) => prvok.scrollIntoView({ block: b, behavior: 'instant' }), blok);
    await cakaj(500);
    postupy.push(await stranka.$eval('[data-kroky]', (z) => ({ postup: Number(z.style.getPropertyValue('--postup')), aktivny: [...z.children].findIndex((k) => k.classList.contains('je-aktivny')) + 1 })));
    if (blok === 'center') await stranka.screenshot({ path: subor(`spolupraca-v-strede-${obrazovka.nazov}`) });
  }
  console.log(`  spolupráca pri skrolovaní: ${postupy.map((p) => `čiara ${Math.round(p.postup * 100)} %, krok ${p.aktivny}`).join(' → ')}`);
  if (!(postupy[0].postup < postupy[1].postup && postupy[1].postup <= postupy[2].postup && postupy[2].postup > 0.6))
    zaznam(`${obrazovka.nazov}: čiara v spolupráci sa nedokresľuje`);

  console.log('  … klávesnica');
  // Klávesnica: všetko, na čo sa dá kliknúť, má viditeľný obrys.
  if (!obrazovka.isMobile) {
    await stranka.evaluate(() => { window.scrollTo({ top: 0, behavior: 'instant' }); document.querySelector('a[href], button')?.focus(); });
    const bezObrysu = [];
    let pocet = 0;
    for (let i = 0; i < 140; i++) {
      await stranka.keyboard.press('Tab');
      const p = await stranka.evaluate(() => {
        const prvok = document.activeElement;
        if (!prvok || prvok === document.body) return null;
        const styl = getComputedStyle(prvok);
        const o = prvok.getBoundingClientRect();
        return {
          nazov: (prvok.getAttribute('aria-label') || prvok.textContent).replace(/\s+/g, ' ').trim().slice(0, 40),
          obrys: styl.outlineStyle !== 'none' && parseFloat(styl.outlineWidth) >= 2,
          viditelne: o.width > 0 && o.height > 0,
          vPaticke: !!prvok.closest('footer'),
        };
      });
      if (!p) break;
      pocet++;
      if (!p.obrys || !p.viditelne) bezObrysu.push(p.nazov);
      if (p.vPaticke) break;
    }
    console.log(`  klávesom Tab sa dá prejsť ${pocet} prvkov až po pätičku, bez viditeľného obrysu: ${bezObrysu.length}`);
    for (const nazov of bezObrysu) zaznam(`klávesnica: „${nazov}“ nemá viditeľný obrys alebo nie je vidieť`);
  }
  await stranka.close();
}

// --- 6. Vypnuté animácie na celej stránke --------------------------------------
{
  console.log('\nVypnuté animácie – obsah stránky');
  const stranka = await novaStranka(OBRAZOVKY[0], { bezPohybu: true });
  await prejdiStranku(stranka);
  const karta = '.model[data-model="Negra pokoj"]';
  await stranka.$eval(karta, (prvok) => prvok.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await stranka.$eval(`${karta} .model__vzorka[data-dekor="dub-wotan"]`, (tlacidlo) => tlacidlo.click());
  await cakaj(120);
  const hned = await stranka.$eval(karta, (k) => ({ obrazkov: k.querySelectorAll('[data-kridlo] img').length, trieda: k.querySelector('[data-kridlo] img').className }));
  await stranka.$eval('[data-kroky]', (prvok) => prvok.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await cakaj(300);
  const ciara = await stranka.$eval('[data-kroky]', (z) => getComputedStyle(z).getPropertyValue('--postup').trim());
  console.log(`  dekor sa prepne hneď, bez zasúvania: ${hned.obrazkov === 1 && hned.trieda === '' ? 'áno' : 'NIE'} · čiara spolupráce je dokreslená celá: ${ciara === '1' ? 'áno' : 'NIE'}`);
  if (hned.obrazkov !== 1 || hned.trieda !== '') zaznam('vypnuté animácie: dekor sa stále zasúva');
  if (ciara !== '1') zaznam('vypnuté animácie: čiara spolupráce nie je dokreslená');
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
