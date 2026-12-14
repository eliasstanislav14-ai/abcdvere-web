/**
 * SPRACOVANIE PODKLADOV
 *
 * Zo surových súborov v priečinku `podklady/` (ten sa nikdy nezverejňuje)
 * vyrobí hotové súbory pre web do `src/assets/` a `public/`.
 *
 * Spustenie:
 *   npm run priprav-podklady                    všetko okrem katalógov (tie sú veľké, púšťajú sa zvlášť)
 *   npm run priprav-podklady -- logo            len logo a ikona stránky
 *   npm run priprav-podklady -- dekory          dekory pre štyri dvere na úvode
 *   npm run priprav-podklady -- modely          obrázky modelov a vzorky dekorov z letákov
 *   npm run priprav-podklady -- katalog-dvere   obrázky dverí a vzorky dekorov z Akciového katalógu pre vyhľadávač /skladom/
 *   npm run priprav-podklady -- miniatury       malé obrysy krídel na prepínanie typu (Laurencia 1 – 6…)
 *   npm run priprav-podklady -- realizacie      8 fotiek realizácií na hlavnú stránku
 *   npm run priprav-podklady -- galeria         celá galéria na stránku /realizacie/ (výber je v scripts/kroky/galeria.mjs)
 *   npm run priprav-podklady -- katalogy        PDF katalógy, ich obálky a letáky podľa src/data/katalogy.json
 *   npm run priprav-podklady -- skuska-fotiek   skúška na 3 fotkách do `test-vystupy/` (nezverejňuje sa)
 *
 * Väčšie kroky majú vlastný súbor v priečinku `scripts/kroky/`.
 */
import sharp from 'sharp';
import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { obkresli, svgSubor } from './lib/krivky.mjs';
import { galeria } from './kroky/galeria.mjs';
import { katalogDvere } from './kroky/katalog-dvere.mjs';
import { katalogy } from './kroky/katalogy.mjs';
import { miniatury } from './kroky/miniatury.mjs';

const KOREN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PODKLADY = path.join(KOREN, 'podklady');
/** Obrázky stiahnuté z oficiálnych webov výrobcov (zdroje: podklady/ZDROJE-OBRAZKOV.md). */
const WEBY = path.join(PODKLADY, 'z-webov-vyrobcov');
const ZLTA = '#FDCC03';

/** Šírky, v ktorých sa ukladá každá fotka (prehliadač si vyberie najvhodnejšiu). */
const SIRKY_FOTIEK = [480, 800, 1200];
/** Jednotný orez fotiek realizácií: na výšku 3 : 4. */
const POMER_FOTIEK = 3 / 4;

const kb = (bajty) => `${Math.round(bajty / 1024)} kB`;
const relativne = (cesta) => path.relative(KOREN, cesta).replaceAll('\\', '/');

async function vypis(subor) {
  const { size } = await stat(subor);
  const { width, height } = await sharp(subor).metadata();
  console.log(`  ${relativne(subor)}  (${width} × ${height}, ${kb(size)})`);
}

// ---------------------------------------------------------------------------
// LOGO
// ---------------------------------------------------------------------------

/**
 * Z loga „čierne na bielom“ urobí čierne logo s priehľadným pozadím.
 * Biela sa stane priehľadnou, hrany ostanú hladké.
 */
async function ciernePriehladne(zdroj) {
  const { data, info } = await sharp(zdroj)
    .flatten({ background: '#ffffff' })
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const pocet = info.width * info.height;
  const rgba = Buffer.alloc(pocet * 4); // samé nuly = čierna, úplne priehľadná
  for (let i = 0; i < pocet; i++) {
    rgba[i * 4 + 3] = 255 - data[i * info.channels];
  }
  return sharp(rgba, { raw: { width: info.width, height: info.height, channels: 4 } })
    .png()
    .toBuffer();
}

async function logo() {
  console.log('Logo:');
  const zdroje = path.join(PODKLADY, 'katalogy + logo');
  const ciel = path.join(KOREN, 'src', 'assets', 'logo');
  await mkdir(ciel, { recursive: true });

  // Logo v krivkách (SVG): obkreslené zo žltého loga s priehľadným pozadím.
  // Jeden obrys, dve farby – čierne na svetlé a žlté pozadie, žlté na tmavé.
  const obrys = await obkresli(path.join(zdroje, 'abc_logo.png'));
  for (const [nazov, farba] of [['abc-dvere-cierne.svg', '#000000'], ['abc-dvere-zlte.svg', ZLTA]]) {
    const subor = path.join(ciel, nazov);
    await writeFile(subor, svgSubor(obrys, farba));
    await vypis(subor);
  }

  // Čierne logo ako obrázok – len na výrobu ikony stránky nižšie.
  const cierneVelke = await ciernePriehladne(path.join(zdroje, 'abc_logo_2.png'));

  // Ikona stránky (malý obrázok na karte prehliadača): zárubňa a pootvorené
  // dvere s písmenom B z loga na žltom štvorci.
  const { width, height } = await sharp(cierneVelke).metadata();
  const dvere = await sharp(cierneVelke)
    .extract({
      // Vľavo tesne pri zárubni – o kúsok ďalej je už bodka zo susedného písmena.
      left: Math.round(width * 0.2145),
      top: 0,
      width: Math.round(width * 0.2355),
      height,
    })
    .toBuffer();
  const naZltom = (okraj) => {
    const strana = Math.round(height * okraj);
    return sharp({
      create: { width: strana, height: strana, channels: 4, background: ZLTA },
    })
      .composite([{ input: dvere, gravity: 'centre' }])
      .png()
      .toBuffer();
  };
  const stvorec = await naZltom(1.3);

  const verejne = path.join(KOREN, 'public');
  await mkdir(verejne, { recursive: true });
  for (const velkost of [32, 180]) {
    const ikona = path.join(verejne, `ikona-${velkost}.png`);
    await sharp(stvorec).resize(velkost, velkost).png({ compressionLevel: 9 }).toFile(ikona);
    await vypis(ikona);
  }

  // Ikona správy na ploche telefónu. Telefón ju môže orezať do kruhu, preto má
  // druhá podoba („maska“) okolo dverí viac miesta.
  const ikony = [
    ['ikona-192.png', stvorec, 192],
    ['ikona-512.png', stvorec, 512],
    ['ikona-maska-512.png', await naZltom(1.75), 512],
  ];
  for (const [nazov, obrazok, velkost] of ikony) {
    const subor = path.join(verejne, nazov);
    await sharp(obrazok).resize(velkost, velkost).png({ compressionLevel: 9 }).toFile(subor);
    await vypis(subor);
  }

  // Značka v hornej lište telefónu pri upozornení – len biely tvar bez pozadia.
  const znacka = path.join(verejne, 'znacka-96.png');
  await sharp(dvere)
    .negate({ alpha: false })
    .resize(96, 96, { fit: 'contain', background: { r: 255, g: 255, b: 255, alpha: 0 } })
    .png({ compressionLevel: 9 })
    .toFile(znacka);
  await vypis(znacka);
}

// ---------------------------------------------------------------------------
// DEKORY DVERÍ (úvodná obrazovka)
// ---------------------------------------------------------------------------

/**
 * Dekory pre štyri dvere na úvode sú vyrezané zo skutočných dverí Kleopatra
 * na vlastných letákoch ABC DVERE. Letáky majú cez dvere bielu nálepku
 * s názvom dekoru – tú skript nájde a prekryje drevom z toho istého krídla
 * (zrkadlovo z miesta nad nálepkou a pod ňou). Žiadne drevo sa nekreslí.
 *
 * Súradnice sú v pixeloch letáka (1414 × 2000).
 */
const DEKORY = [
  {
    // Čistá plocha dverí Kleopatra v dekore dub wotan z webu výrobcu Defendoor
    // (posuvné krídlo – výrez je vpravo od úchytu, bez kovania).
    nazov: 'dub-wotan',
    web: 'defendoor/kleopatra-03-Kleopatra_przesuwne_D.Wotan_srebrny_pochwyt.png',
    vyrez: { left: 440, top: 262, width: 745, height: 2088 },
    sirka: 520,
  },
  {
    nazov: 'colum-tmavy',
    letak: 'NOva_akcia_2.jpg',
    vyrez: { left: 462, top: 439, width: 162, height: 645 },
    nalepka: true,
  },
  {
    // Kašmír je jednofarebný, stačí čistá plocha medzi nálepkou a kľučkou.
    nazov: 'kasmir',
    letak: 'NOva_akcia_4.jpg',
    vyrez: { left: 266, top: 372, width: 144, height: 545 },
    nalepka: false,
  },
];

/** Nájde bielu nálepku (takmer biele body) a vráti jej obdĺžnik, alebo null. */
function najdiNalepku(data, info) {
  const { width, height, channels } = info;
  let x0 = width;
  let y0 = height;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * channels;
      if (data[i] > 205 && data[i + 1] > 205 && data[i + 2] > 205) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

const hladko = (a, b, t) => {
  const u = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return u * u * (3 - 2 * u);
};

/**
 * Prekryje obdĺžnik drevom z toho istého obrázka: hornú časť zrkadlovo
 * z miesta nad ním, dolnú z miesta pod ním, v strede plynulý prechod
 * a mäkké okraje, aby nebolo vidno šev.
 */
function prekryNalepku(data, info, nalepka, rezerva = 5, makkyOkraj = 4) {
  const { width, height, channels } = info;
  const x0 = Math.max(0, nalepka.x - rezerva);
  const x1 = Math.min(width - 1, nalepka.x + nalepka.w - 1 + rezerva);
  const y0 = nalepka.y - rezerva;
  const y1 = nalepka.y + nalepka.h - 1 + rezerva;
  const h = y1 - y0 + 1;
  const zdroj = Buffer.from(data);

  for (let y = y0; y <= y1; y++) {
    const t = (y - y0) / (h - 1);
    const zhora = Math.max(0, y0 - 1 - (y - y0)); // zrkadlo cez horný okraj
    const zdola = Math.min(height - 1, y1 + 1 + (y1 - y)); // zrkadlo cez dolný okraj
    const podielDola = hladko(0.38, 0.62, t);
    for (let x = x0; x <= x1; x++) {
      // Mäkký okraj: pri krajoch záplaty sa mieša s pôvodným obrázkom.
      const odOkraja = Math.min(x - x0, x1 - x, y - y0, y1 - y);
      const krytie = Math.min(1, (odOkraja + 1) / makkyOkraj);
      const ciel = (y * width + x) * channels;
      const a = (zhora * width + x) * channels;
      const b = (zdola * width + x) * channels;
      for (let k = 0; k < 3; k++) {
        const zaplata = zdroj[a + k] * (1 - podielDola) + zdroj[b + k] * podielDola;
        data[ciel + k] = Math.round(zdroj[ciel + k] * (1 - krytie) + zaplata * krytie);
      }
    }
  }
}

async function dekory() {
  console.log('Dekory dverí:');
  const zdroje = path.join(PODKLADY, '_podklady-pre-web', 'letaky');
  const ciel = path.join(KOREN, 'src', 'assets', 'dekory');
  await mkdir(ciel, { recursive: true });

  for (const dekor of DEKORY) {
    if (dekor.web) {
      const vystup = path.join(ciel, `${dekor.nazov}.webp`);
      await sharp(path.join(WEBY, dekor.web))
        .extract(dekor.vyrez)
        .flatten({ background: '#ffffff' })
        .resize({ width: dekor.sirka, kernel: 'lanczos3' })
        .webp({ quality: 86 })
        .toFile(vystup);
      await vypis(vystup);
      continue;
    }
    const { data, info } = await sharp(path.join(zdroje, dekor.letak))
      .extract(dekor.vyrez)
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    if (dekor.nalepka) {
      const nalepka = najdiNalepku(data, info);
      if (!nalepka) throw new Error(`Dekor ${dekor.nazov}: nálepka sa nenašla, skontroluj výrez.`);
      prekryNalepku(data, info, nalepka);
      if (najdiNalepku(data, info)) {
        throw new Error(`Dekor ${dekor.nazov}: po prekrytí ostali biele miesta.`);
      }
      console.log(
        `  ${dekor.nazov}: nálepka ${nalepka.w} × ${nalepka.h} px prekrytá drevom z toho istého krídla`,
      );
    }

    // Letáky majú malé rozlíšenie, preto sa výrez dvojnásobne zväčší kvalitným
    // prepočtom – v prehliadači potom vyzerá ostrejšie ako pri bežnom roztiahnutí.
    const vystup = path.join(ciel, `${dekor.nazov}.webp`);
    await sharp(data, { raw: info })
      .resize({ width: info.width * 2, kernel: 'lanczos3' })
      .sharpen({ sigma: 0.7 })
      .webp({ quality: 92 })
      .toFile(vystup);
    await vypis(vystup);
  }
}

// ---------------------------------------------------------------------------
// OBRÁZKY MODELOV DVERÍ (najpredávanejšie skladom)
// ---------------------------------------------------------------------------

/**
 * Odkiaľ sú obrázky krídel:
 *
 * 1. Patras, Kavala, Larisa – čisté obrázky vložené v Katalógu skladoviek.
 * 2. Laurencia 1, Altamura 1 (Erkado) – obrázky vložené v Akciovom katalógu
 *    (malé rozlíšenie, lepšie v podkladoch nie sú).
 * 3. Negra pokoj, Enzo pokoj, Kleopatra (Defendoor) – vlastné letáky ABC DVERE.
 *    Na letákoch stoja dvere za sebou ako vejár, takže celé je vidno len jedno
 *    krídlo z každej skupiny a cez každé je nálepka s názvom dekoru. Skript:
 *      – nálepku, cenovku a kľučku prekryje povrchom z toho istého krídla,
 *      – zakrytú časť krídla doplní z viditeľnej (dvere sú súmerné: zvislý rám
 *        zrkadlovo z druhej strany, výplň pokračovaním tej viditeľnej),
 *      – na všetky krídla nakreslí rovnakú kľučku (čierna alebo nerezová –
 *        obe sú v cene setu), aby sa pri prepínaní dekorov nič neposúvalo.
 *    Žiadne drevo sa nekreslí, všetky plochy sú z fotiek na letákoch.
 *
 * Súradnice sú v pixeloch letáka (1414 × 2000).
 */
const SIRKA_KRIDLA = 560;
const VYSKA_KRIDLA = { 'enzo-pokoj': 1313, kleopatra: 1350 };

/**
 * Obrázky, ktoré výrobca zverejňuje na svojom webe presne v našom modeli a dekore.
 * Majú prednosť pred výrezmi z letákov a z Akciového katalógu (spracujú sa po nich
 * a prepíšu ich). Odkiaľ presne sú: podklady/ZDROJE-OBRAZKOV.md.
 *
 *   Defendoor – krídlo na priehľadnom pozadí; oreže sa na krídlo.
 *   Erkado – dvere so zárubňou cez celý obrázok, kľučka vpravo → zrkadlí sa,
 *            aby mali všetky modely kľučku vľavo.
 *
 * Kleopatra dub wotan je na webe výrobcu len ako posuvné krídlo: úchyt a dva
 * otvory pre vodiacu lištu sú prekryté drevom z toho istého krídla a je
 * nakreslená rovnaká kľučka ako pri ostatných dekoroch (súradnice záplat sú
 * v bodoch pôvodného obrázka).
 */
const WEB_DVERE = [
  { model: 'enzo-pokoj', dekor: 'dub-wotan', subor: 'defendoor/enzo-01-Enzo_d.wotan.png', kridlo: true },
  { model: 'kleopatra', dekor: 'dub-halifax', subor: 'defendoor/kleopatra-02-Kleopatra_d.halifax.png', kridlo: true },
  {
    model: 'kleopatra', dekor: 'dub-wotan', kridlo: true, klucka: 'cierna',
    subor: 'defendoor/kleopatra-03-Kleopatra_przesuwne_D.Wotan_srebrny_pochwyt.png',
    zaplaty: [
      { typ: 'sprava', x: 350, y: 1178, w: 72, h: 170, makko: true },
      { typ: 'zvislo', x: 375, y: 313, w: 17, h: 17, makko: true },
      { typ: 'zvislo', x: 1118, y: 313, w: 17, h: 17, makko: true },
    ],
  },
  { model: 'laurencia-1', dekor: 'dub-st', subor: 'erkado/laurencja-1-dab-st-cpl.jpg', zrkadlo: true, vzorka: { x: 0.62, y: 0.27 } },
  { model: 'laurencia-1', dekor: 'biela-st', subor: 'erkado/laurencja-1-bialy-st-cpl-scaled-1.jpg', zrkadlo: true, vzorka: { x: 0.62, y: 0.27 } },
  { model: 'altamura-1', dekor: 'dub-st', subor: 'erkado/altamura-1-dab-st-cpl.jpg', zrkadlo: true, vzorka: { x: 0.62, y: 0.27 } },
  { model: 'altamura-1', dekor: 'biela-st', subor: 'erkado/altamura-1-bialy-st-cpl-scaled-1.jpg', zrkadlo: true, vzorka: { x: 0.62, y: 0.27 } },
];

/** Vzorky dekorov z webu výrobcu Defendoor (platia pre všetky jeho modely). */
const WEB_VZORKY = {
  modely: ['negra-pokoj', 'enzo-pokoj', 'kleopatra'],
  dekory: {
    biela: 'defendoor/dekor-bialy-048.png',
    'dub-wotan': 'defendoor/dekor-dab-wotan-385.png',
    'dub-sonoma': 'defendoor/dekor-dab-sonoma-277.png',
    'colum-tmavy': 'defendoor/dekor-ciemny-colium-363.png',
    'dub-halifax': 'defendoor/dekor-dab-halifax-466.png',
    'kasmir-premium': 'defendoor/dekor-kaszmir-premium-486.png',
  },
};

const LETAK_DVERE = [
  // --- Negra pokoj (leták 1) -------------------------------------------------
  {
    model: 'negra-pokoj', dekor: 'colum-tmavy', letak: 'NOva_akcia_1.jpg', klucka: 'nerez',
    vyrez: { left: 424, top: 437, width: 276, height: 643 },
    zaplaty: [
      { typ: 'zlava', x: 638, y: 631, w: 17, h: 256 },
      { typ: 'zvislo', x: 655, y: 631, w: 27, h: 256 },
      { typ: 'zvislo', x: 432, y: 727, w: 38, h: 50 },
      { typ: 'sprava', x: 470, y: 727, w: 19, h: 50 },
    ],
  },
  {
    model: 'negra-pokoj', dekor: 'dub-sonoma', letak: 'NOva_akcia_1.jpg',
    vyrez: { left: 700, top: 437, width: 198, height: 643 },
    skryta: 'vlavo', okraj: 22, sirka: 276, stlpik: 46,
    zaplaty: [
      { typ: 'zlava', x: 836, y: 634, w: 16, h: 250 },
      { typ: 'zvislo', x: 852, y: 634, w: 29, h: 250 },
    ],
  },
  {
    model: 'negra-pokoj', dekor: 'biela', letak: 'NOva_akcia_1.jpg',
    vyrez: { left: 898, top: 437, width: 185, height: 643 },
    skryta: 'vlavo', okraj: 22, sirka: 276, stlpik: 46,
    zaplaty: [
      { typ: 'zlava', x: 1025, y: 682, w: 12, h: 150 },
      { typ: 'zvislo', x: 1037, y: 682, w: 30, h: 150 },
    ],
  },
  {
    model: 'negra-pokoj', dekor: 'dub-wotan', letak: 'NOva_akcia_1.jpg',
    vyrez: { left: 1083, top: 437, width: 184, height: 643 },
    skryta: 'vlavo', okraj: 22, sirka: 276, stlpik: 46,
    zaplaty: [
      { typ: 'zlava', x: 1205, y: 643, w: 17, h: 222 },
      { typ: 'zvislo', x: 1222, y: 643, w: 25, h: 222 },
      { typ: 'zlava', x: 1184, y: 1008, w: 38, h: 72 },
      { typ: 'zhora', x: 1222, y: 1008, w: 45, h: 72 },
    ],
  },
  {
    model: 'negra-pokoj', dekor: 'kasmir-premium', letak: 'NOva_akcia_4.jpg',
    vyrez: { left: 584, top: 366, width: 250, height: 596 },
    zaplaty: [
      { typ: 'zvislo', x: 593, y: 527, w: 31, h: 214 },
      { typ: 'zlava', x: 774, y: 626, w: 18, h: 45 },
      { typ: 'zvislo', x: 792, y: 626, w: 32, h: 45 },
      { typ: 'zhora', x: 584, y: 921, w: 42, h: 41 },
      { typ: 'sprava', x: 626, y: 921, w: 32, h: 41 },
      { typ: 'zlava', x: 773, y: 910, w: 19, h: 52 },
      { typ: 'zhora', x: 792, y: 910, w: 42, h: 52 },
    ],
  },
  // --- Enzo pokoj (leták 2) --------------------------------------------------
  {
    model: 'enzo-pokoj', dekor: 'colum-tmavy', letak: 'NOva_akcia_2.jpg', klucka: 'nerez',
    vyrez: { left: 144, top: 1270, width: 144, height: 649 },
    skryta: 'vpravo', okraj: 18, sirka: 278, stlpik: 47,
    zaplaty: [
      { typ: 'zvislo', x: 162, y: 1479, w: 29, h: 259 },
      { typ: 'sprava', x: 191, y: 1479, w: 15, h: 259 },
    ],
  },
  {
    model: 'enzo-pokoj', dekor: 'dub-sonoma', letak: 'NOva_akcia_2.jpg',
    vyrez: { left: 288, top: 1270, width: 161, height: 649 },
    skryta: 'vpravo', okraj: 18, sirka: 278, stlpik: 46,
    zaplaty: [
      { typ: 'zvislo', x: 304, y: 1489, w: 30, h: 252 },
      { typ: 'sprava', x: 334, y: 1489, w: 14, h: 252 },
    ],
  },
  {
    model: 'enzo-pokoj', dekor: 'dub-wotan', letak: 'NOva_akcia_2.jpg',
    vyrez: { left: 450, top: 1270, width: 176, height: 649 },
    skryta: 'vpravo', okraj: 18, sirka: 278, stlpik: 45,
    zaplaty: [
      { typ: 'zvislo', x: 467, y: 1504, w: 28, h: 224 },
      { typ: 'sprava', x: 495, y: 1504, w: 13, h: 224 },
    ],
  },
  {
    model: 'enzo-pokoj', dekor: 'biela', letak: 'NOva_akcia_2.jpg',
    vyrez: { left: 627, top: 1270, width: 278, height: 649 },
    zaplaty: [
      { typ: 'zvislo', x: 637, y: 1542, w: 35, h: 150 },
      { typ: 'sprava', x: 672, y: 1542, w: 7, h: 150 },
      { typ: 'zlava', x: 829, y: 1560, w: 30, h: 54 },
      { typ: 'zvislo', x: 859, y: 1560, w: 40, h: 54 },
      { typ: 'zlava', x: 835, y: 1857, w: 24, h: 62 },
      { typ: 'zhora', x: 859, y: 1857, w: 46, h: 62 },
    ],
  },
  // --- Kleopatra (letáky 2, 3 a 4) -------------------------------------------
  {
    model: 'kleopatra', dekor: 'biela', letak: 'NOva_akcia_2.jpg',
    vyrez: { left: 149, top: 435, width: 135, height: 652 },
    skryta: 'vpravo', okraj: 16, sirka: 284, stlpik: 0,
    zaplaty: [{ typ: 'zvislo', x: 164, y: 689, w: 48, h: 151, makko: true }],
  },
  {
    model: 'kleopatra', dekor: 'dub-wotan', letak: 'NOva_akcia_2.jpg',
    vyrez: { left: 285, top: 435, width: 166, height: 652 },
    skryta: 'vpravo', okraj: 16, sirka: 284, stlpik: 0,
    zaplaty: [{ typ: 'zvislo', x: 303, y: 659, w: 48, h: 237, makko: true }],
  },
  {
    model: 'kleopatra', dekor: 'colum-tmavy', letak: 'NOva_akcia_2.jpg', klucka: 'nerez',
    vyrez: { left: 452, top: 435, width: 175, height: 652 },
    skryta: 'vpravo', okraj: 16, sirka: 284, stlpik: 0,
    zaplaty: [{ typ: 'zvislo', x: 470, y: 643, w: 50, h: 260, makko: true }],
  },
  {
    model: 'kleopatra', dekor: 'dub-sonoma', letak: 'NOva_akcia_2.jpg',
    vyrez: { left: 628, top: 435, width: 284, height: 652 },
    zaplaty: [
      { typ: 'zvislo', x: 646, y: 661, w: 51, h: 239, makko: true },
      { typ: 'zvislo', x: 833, y: 705, w: 70, h: 62, makko: true },
      { typ: 'zhora', x: 845, y: 1028, w: 67, h: 59 },
    ],
  },
  {
    model: 'kleopatra', dekor: 'dub-halifax', letak: 'NOva_akcia_3.jpg',
    vyrez: { left: 510, top: 385, width: 267, height: 631 },
    zaplaty: [
      { typ: 'zvislo', x: 516, y: 597, w: 40, h: 206, makko: true },
      { typ: 'zvislo', x: 714, y: 662, w: 56, h: 54, makko: true },
      { typ: 'zhora', x: 718, y: 960, w: 59, h: 56 },
    ],
  },
  {
    model: 'kleopatra', dekor: 'kasmir-premium', letak: 'NOva_akcia_4.jpg',
    vyrez: { left: 223, top: 366, width: 248, height: 596 },
    zaplaty: [
      { typ: 'zvislo', x: 230, y: 527, w: 32, h: 214 },
      { typ: 'zvislo', x: 414, y: 625, w: 50, h: 25 },
      { typ: 'zhora', x: 223, y: 921, w: 71, h: 41 },
      { typ: 'zhora', x: 412, y: 911, w: 59, h: 51 },
    ],
  },
];

/** Obrázky vložené v PDF katalógoch (číslo = poradie obrázka širšieho ako 100 px na strane). */
const KATALOG_DVERE = [
  { model: 'patras', pdf: 'Katalog-skladoviek-2026-1.pdf', strana: 2, dekory: { biela: 3, 'dub-halifax': 4, kasmir: 5 } },
  { model: 'kavala', pdf: 'Katalog-skladoviek-2026-1.pdf', strana: 3, dekory: { biela: 5, 'dub-halifax': 6, kasmir: 7 } },
  {
    model: 'larisa', pdf: 'Katalog-skladoviek-2026-1.pdf', strana: 4,
    dekory: { biela: 6, 'dub-halifax': 7, kasmir: 8, 'biela-cierna-hrana': 5 },
  },
  // Erkado – Akciový katalóg, s. 8. Obrázky sú v katalógu malé (asi 150 × 340 px).
  // Dekory dub st a biela st ich nahrádzajú obrázky z webu výrobcu (WEB_DVERE), z katalógu
  // ostáva kašmír st. Altamura je v súbore otočená kľučkou vpravo → zrkadlí sa.
  {
    model: 'laurencia-1', pdf: 'Akciovy-katalog-10_26-4.pdf', strana: 8, najmensiaSirka: 120, vyska: 1238,
    vzorka: { x: 0.62, y: 0.27 },
    dekory: { 'biela-st': 4, 'dub-st': 5, 'kasmir-st': 6 },
  },
  {
    model: 'altamura-1', pdf: 'Akciovy-katalog-10_26-4.pdf', strana: 8, najmensiaSirka: 120, vyska: 1238,
    vzorka: { x: 0.62, y: 0.27 }, zrkadlo: true,
    dekory: { 'kasmir-st': 1, 'biela-st': 2, 'dub-st': 3 },
  },
];

const zovri = (hodnota, min, max) => Math.min(max, Math.max(min, hodnota));

/** Prekryje obdĺžnik povrchom z jeho okolia (zrkadlovo cez zvolenú hranu). */
function zaplataj(o, { typ, x, y, w, h, makko = false }) {
  const x0 = zovri(x, 0, o.width - 1);
  const x1 = zovri(x + w - 1, 0, o.width - 1);
  const y0 = zovri(y, 0, o.height - 1);
  const y1 = zovri(y + h - 1, 0, o.height - 1);
  const zdroj = Buffer.from(o.data);
  const bod = (bx, by) => (zovri(by, 0, o.height - 1) * o.width + zovri(bx, 0, o.width - 1)) * 3;
  const MAKKO = 3;

  for (let yy = y0; yy <= y1; yy++) {
    for (let xx = x0; xx <= x1; xx++) {
      let a;
      let b = null;
      let podielB = 0;
      if (typ === 'zhora') a = bod(xx, y0 - 1 - (yy - y0));
      else if (typ === 'zlava') a = bod(x0 - 1 - (xx - x0), yy);
      else if (typ === 'sprava') a = bod(x1 + 1 + (x1 - xx), yy);
      else {
        // zvislo: zhora aj zdola, v strede plynulý prechod
        a = bod(xx, y0 - 1 - (yy - y0));
        b = bod(xx, y1 + 1 + (y1 - yy));
        podielB = y0 === 0 ? 1 : y1 === o.height - 1 ? 0 : hladko(0.38, 0.62, (yy - y0) / Math.max(1, y1 - y0));
      }
      // Mäkký okraj smerom k pôvodnému obrázku (nie na hranách výrezu).
      const vzdialenosti = [];
      if (typ === 'zvislo' || typ === 'zhora') {
        if (x0 > 0) vzdialenosti.push(xx - x0);
        if (x1 < o.width - 1) vzdialenosti.push(x1 - xx);
      } else {
        if (y0 > 0) vzdialenosti.push(yy - y0);
        if (y1 < o.height - 1) vzdialenosti.push(y1 - yy);
      }
      const krytie = makko && vzdialenosti.length ? Math.min(1, (Math.min(...vzdialenosti) + 1) / MAKKO) : 1;
      const ciel = (yy * o.width + xx) * 3;
      for (let k = 0; k < 3; k++) {
        const nova = b === null ? zdroj[a + k] : zdroj[a + k] * (1 - podielB) + zdroj[b + k] * podielB;
        o.data[ciel + k] = Math.round(zdroj[ciel + k] * (1 - krytie) + nova * krytie);
      }
    }
  }
}

/** Svetlé dvere (biela, kašmír): nálepku na nich nevidno podľa bielej, ale podľa čierneho písma. */
function jeSvetle(o) {
  const jasy = [];
  for (let i = 0; i < o.data.length; i += 3 * 37) jasy.push(Math.min(o.data[i], o.data[i + 1], o.data[i + 2]));
  jasy.sort((a, b) => a - b);
  return jasy[Math.floor(jasy.length / 2)] > 185;
}

/**
 * Ručne odmerané záplaty nálepky roztiahne na jej skutočné okraje.
 * Na dreve hľadá biele body nálepky, na svetlých dverách čierne písmo
 * (nálepka presahuje písmo asi o 10 px). Hľadá sa len v blízkom okolí.
 */
function spresniNalepku(o, zaplaty, svetle, ajSirka) {
  let x0 = Math.min(...zaplaty.map((z) => z.x));
  let x1 = Math.max(...zaplaty.map((z) => z.x + z.w - 1));
  let y0 = Math.min(...zaplaty.map((z) => z.y));
  let y1 = Math.max(...zaplaty.map((z) => z.y + z.h - 1));

  const patri = (x, y) => {
    if (x < 0 || y < 0 || x >= o.width || y >= o.height) return false;
    const i = (y * o.width + x) * 3;
    const min = Math.min(o.data[i], o.data[i + 1], o.data[i + 2]);
    const max = Math.max(o.data[i], o.data[i + 1], o.data[i + 2]);
    return svetle ? max < 105 : min > 198 && max - min < 32;
  };
  const pocetVRiadku = (y) => {
    let n = 0;
    for (let x = x0; x <= x1; x++) if (patri(x, y)) n++;
    return n;
  };
  const pocetVStlpci = (x) => {
    let n = 0;
    for (let y = y0; y <= y1; y++) if (patri(x, y)) n++;
    return n;
  };
  const DOSAH = 26;
  const medzera = svetle ? 9 : 2;
  const prahRiadku = svetle ? 2 : Math.max(3, (x1 - x0) * 0.3);

  const rozsir = (start, krok, pocet, prah) => {
    let posledny = start;
    for (let p = start + krok, prazdne = 0; Math.abs(p - start) <= DOSAH && prazdne <= medzera; p += krok) {
      if (pocet(p) >= prah) {
        posledny = p;
        prazdne = 0;
      } else prazdne++;
    }
    return posledny;
  };
  y0 = rozsir(y0, -1, pocetVRiadku, prahRiadku);
  y1 = rozsir(y1, 1, pocetVRiadku, prahRiadku);
  const nx0 = ajSirka ? rozsir(x0, -1, pocetVStlpci, svetle ? 2 : (y1 - y0) * 0.3) : x0 + 99;
  const nx1 = ajSirka ? rozsir(x1, 1, pocetVStlpci, svetle ? 2 : (y1 - y0) * 0.3) : x1 - 99;

  const rezerva = svetle ? 13 : 5;
  const lava = zaplaty.reduce((a, b) => (a.x <= b.x ? a : b));
  const prava = zaplaty.reduce((a, b) => (a.x + a.w >= b.x + b.w ? a : b));
  const pravyKoniec = Math.max(prava.x + prava.w - 1, nx1 + (svetle ? rezerva : 3));
  const lavyZaciatok = Math.min(lava.x, nx0 - (svetle ? rezerva : 3));
  lava.w += lava.x - lavyZaciatok;
  lava.x = lavyZaciatok;
  prava.w = pravyKoniec - prava.x + 1;
  for (const z of zaplaty) {
    z.y = y0 - rezerva;
    z.h = y1 - y0 + 1 + 2 * rezerva;
  }
}

/**
 * Po doplnení hladkých dverí vyrovná rozdiely v osvetlení medzi pôvodnou
 * a doplnenou časťou. Svetlé jednofarebné dvere sa vyrovnajú celé, pri dreve
 * len pozvoľné rozdiely naprieč šírkou (kresba dreva ostáva).
 */
function vyrovnajJas(o, svetle) {
  const { width: W, height: H, data } = o;
  const gauss = (pole, sigma) => {
    const r = Math.ceil(sigma * 3);
    const vahy = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * sigma * sigma)));
    return pole.map((_, i) => {
      let s = 0;
      let v = 0;
      for (let k = -r; k <= r; k++) {
        const j = i + k < 0 ? -(i + k) : i + k >= pole.length ? 2 * pole.length - 2 - (i + k) : i + k;
        s += pole[zovri(j, 0, pole.length - 1)] * vahy[k + r];
        v += vahy[k + r];
      }
      return s / v;
    });
  };
  for (let k = 0; k < 3; k++) {
    const stlpce = new Array(W).fill(0);
    const riadky = new Array(H).fill(0);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const h = data[(y * W + x) * 3 + k];
        stlpce[x] += h / H;
        riadky[y] += h / W;
      }
    }
    const priemer = stlpce.reduce((a, b) => a + b, 0) / W;
    const hladkeStlpce = svetle ? gauss(stlpce, 1.5) : gauss(stlpce, W * 0.16);
    const hladkeRiadky = svetle ? gauss(riadky, 6) : null;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 3 + k;
        let f = zovri(priemer / hladkeStlpce[x], 0.82, 1.22);
        if (hladkeRiadky) f *= zovri(priemer / hladkeRiadky[y], 0.9, 1.1);
        data[i] = zovri(Math.round(data[i] * f), 0, 255);
      }
    }
  }
}

/**
 * Pri rámových dverách leží nálepka (aj kľučka) cez hranu medzi zvislým rámom
 * a výplňou. Rám sa pláta zvislo, výplň vodorovne – a medzi nimi je úzka
 * tmavá drážka, ktorú treba zachovať. Tu sa nájdu také dvojice záplat.
 */
function najdiDvojice(zaplaty) {
  const dvojice = [];
  for (let i = 0; i + 1 < zaplaty.length; i++) {
    const [a, b] = [zaplaty[i], zaplaty[i + 1]];
    const typy = [a.typ, b.typ];
    const susedia = a.y === b.y && a.h === b.h && (a.x + a.w === b.x || b.x + b.w === a.x);
    if (susedia && typy.includes('zvislo') && (typy.includes('zlava') || typy.includes('sprava'))) {
      dvojice.push(a.typ === 'zvislo' ? { ram: a, vypln: b } : { ram: b, vypln: a });
    }
  }
  return dvojice;
}

/** Nájde drážku (najtmavší stĺpec pri šve) a záplatu rámu posunie tak, aby sa jej nedotýkala. */
function rozdelPriDrazke(o, { ram, vypln }) {
  const ramVpravo = vypln.typ === 'zlava';
  const sev = ramVpravo ? ram.x : vypln.x;
  const riadky = [];
  for (let k = 1; k <= 45; k++) {
    if (ram.y - k >= 0) riadky.push(ram.y - k);
    if (ram.y + ram.h - 1 + k < o.height) riadky.push(ram.y + ram.h - 1 + k);
  }
  let drazka = sev;
  let najmenej = Infinity;
  for (let x = Math.max(1, sev - 4); x <= Math.min(o.width - 2, sev + 3); x++) {
    let sucet = 0;
    for (const y of riadky) {
      const i = (y * o.width + x) * 3;
      sucet += o.data[i] + o.data[i + 1] + o.data[i + 2];
    }
    if (sucet < najmenej) {
      najmenej = sucet;
      drazka = x;
    }
  }
  if (ramVpravo) {
    const koniec = ram.x + ram.w;
    ram.x = drazka + 2;
    ram.w = koniec - ram.x;
    vypln.w = ram.x - vypln.x;
  } else {
    const koniec = vypln.x + vypln.w;
    ram.w = drazka - 1 - ram.x;
    vypln.x = ram.x + ram.w;
    vypln.w = koniec - vypln.x;
  }
  return { x: drazka, y: ram.y, h: ram.h, riadky };
}

/** Drážku v zaplátanom úseku vyplní jej bežnou farbou (medián z miest nad a pod záplatou). */
function obnovDrazku(o, { x, y, h, riadky }) {
  for (let xx = x - 1; xx <= x + 1; xx++) {
    for (let k = 0; k < 3; k++) {
      const hodnoty = riadky.map((r) => o.data[(r * o.width + xx) * 3 + k]).sort((a, b) => a - b);
      const median = hodnoty[Math.floor(hodnoty.length / 2)];
      for (let yy = Math.max(0, y); yy < Math.min(o.height, y + h); yy++) o.data[(yy * o.width + xx) * 3 + k] = median;
    }
  }
}

function prevrat(o) {
  const data = Buffer.alloc(o.data.length);
  for (let y = 0; y < o.height; y++) {
    for (let x = 0; x < o.width; x++) {
      o.data.copy(data, (y * o.width + (o.width - 1 - x)) * 3, (y * o.width + x) * 3, (y * o.width + x) * 3 + 3);
    }
  }
  return { data, width: o.width, height: o.height };
}

/**
 * Z viditeľnej časti krídla poskladá celé krídlo.
 * `stlpik` > 0: rámové dvere – zvislý rám zrkadlovo z druhej strany, výplň
 * odrazom od švu (vodorovné kresby aj sklenené pásy tak plynulo pokračujú).
 * `stlpik` = 0: hladké dvere – plocha pokračuje tou istou fóliou otočenou
 * hore nohami, pri šve s krátkym plynulým prechodom.
 */
function doplnKridlo(o, { sirka: W, stlpik: s, okraj, skryta }) {
  const zdroj = skryta === 'vlavo' ? prevrat(o) : o;
  const H = zdroj.height;
  const v = zdroj.width - okraj;
  const vystup = { data: Buffer.alloc(W * H * 3), width: W, height: H };
  const z = (x, y) => (y * zdroj.width + x) * 3;

  for (let y = 0; y < H; y++) {
    for (let u = 0; u < W; u++) {
      const ciel = (y * W + u) * 3;
      if (u < v) {
        zdroj.data.copy(vystup.data, ciel, z(u, y), z(u, y) + 3);
      } else if (s > 0 && u >= W - s) {
        zdroj.data.copy(vystup.data, ciel, z(W - 1 - u, y), z(W - 1 - u, y) + 3);
      } else if (s > 0) {
        const zaciatok = s + 6;
        const dlzka = v - zaciatok;
        const d = u - v;
        const tam = Math.floor(d / dlzka) % 2 === 0;
        const su = tam ? v - 1 - (d % dlzka) : zaciatok + (d % dlzka);
        zdroj.data.copy(vystup.data, ciel, z(su, y), z(su, y) + 3);
      } else {
        const d = u - v;
        const odraz = z(zovri(v - 1 - d, 0, v - 1), y);
        const pokracovanie = z(d % v, H - 1 - y);
        const t = Math.min(1, (d + 1) / 7);
        for (let k = 0; k < 3; k++) {
          vystup.data[ciel + k] = Math.round(zdroj.data[odraz + k] * (1 - t) + zdroj.data[pokracovanie + k] * t);
        }
      }
    }
  }
  return skryta === 'vlavo' ? prevrat(vystup) : vystup;
}

/** Kľučka nakreslená na hotové krídlo (šírka 560 px), vľavo, vo výške 49 %. */
function kluckaSvg(sirka, vyska, druh) {
  const farby =
    druh === 'nerez'
      ? { telo: '#c5c9cd', hrana: '#7c8187', svetlo: '#eef0f2', dierka: '#3a3d41' }
      : { telo: '#1b1b1c', hrana: '#000000', svetlo: '#4a4c4f', dierka: '#8d9298' };
  const m = sirka / 560;
  const cx = 46 * m;
  const cy = vyska * 0.49;
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${sirka}" height="${vyska}">
    <g transform="translate(${cx} ${cy}) scale(${m})">
      <g opacity="0.28" transform="translate(3 5)">
        <circle r="18"/><rect x="0" y="-7" width="96" height="14" rx="7"/><circle cy="54" r="13"/>
      </g>
      <circle r="18" fill="${farby.telo}" stroke="${farby.hrana}" stroke-width="1.5"/>
      <rect x="-2" y="-7" width="98" height="14" rx="7" fill="${farby.telo}" stroke="${farby.hrana}" stroke-width="1.5"/>
      <rect x="6" y="-4.5" width="84" height="3" rx="1.5" fill="${farby.svetlo}" opacity="0.7"/>
      <circle cy="54" r="13" fill="${farby.telo}" stroke="${farby.hrana}" stroke-width="1.5"/>
      <path d="M0 47.5a3.6 3.6 0 0 1 2 6.6l1.2 6.4h-6.4l1.2-6.4a3.6 3.6 0 0 1 2-6.6z" fill="${farby.dierka}"/>
    </g>
  </svg>`);
}

/** Uloží hotové krídlo a malú vzorku dekoru vyrezanú z neho. */
async function ulozKridlo(obrazok, model, dekor, { priehladne = false, vzorka = { x: 0.85, y: 0.25 } } = {}) {
  const ciel = path.join(KOREN, 'src', 'assets', 'modely');
  const cielVzorky = path.join(KOREN, 'src', 'assets', 'vzorky');
  await mkdir(ciel, { recursive: true });
  await mkdir(cielVzorky, { recursive: true });

  const vystup = path.join(ciel, `${model}--${dekor}.webp`);
  await sharp(obrazok).webp({ quality: 88, alphaQuality: 90 }).toFile(vystup);
  await vypis(vystup);

  // Vzorka dekoru: malý štvorec z plochy krídla (predvolene z pravého zvislého rámu,
  // kde nie je kľučka ani presklenie).
  const cielVzorka = path.join(cielVzorky, `${model}--${dekor}.webp`);
  if (priehladne) {
    // Biela s čiernou hranou: biela plocha a čierny pás na kraji.
    await sharp({ create: { width: 96, height: 96, channels: 3, background: '#ededed' } })
      .composite([{ input: { create: { width: 22, height: 96, channels: 3, background: '#111111' } }, left: 0, top: 0 }])
      .webp({ quality: 86 })
      .toFile(cielVzorka);
    return;
  }
  const { width, height } = await sharp(obrazok).metadata();
  const strana = Math.round(width * 0.13);
  await sharp(obrazok)
    .extract({ left: Math.round(width * vzorka.x), top: Math.round(height * vzorka.y), width: strana, height: strana })
    .resize(96, 96)
    .webp({ quality: 86 })
    .toFile(cielVzorka);
}

async function modelyZLetakov() {
  const zdroje = path.join(PODKLADY, '_podklady-pre-web', 'letaky');
  // Enzo a Kleopatra majú pomer strán podľa obrázkov výrobcu (letáky ich kreslia o niečo širšie).
  const vyskyModelov = { ...VYSKA_KRIDLA };

  for (const d of LETAK_DVERE) {
    const { data, info } = await sharp(path.join(zdroje, d.letak))
      .extract(d.vyrez)
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    let o = { data, width: info.width, height: info.height };
    const svetle = jeSvetle(o);

    // Prvá záplata (pri rámových dverách prvé dve) patrí nálepke s názvom dekoru.
    const pocetNalepky = d.model === 'kleopatra' || d.dekor === 'kasmir-premium' ? 1 : 2;
    const zaplaty = d.zaplaty.map((z) => ({ ...z, x: z.x - d.vyrez.left, y: z.y - d.vyrez.top }));
    spresniNalepku(o, zaplaty.slice(0, pocetNalepky), svetle, d.model === 'kleopatra');

    const dvojice = najdiDvojice(zaplaty);
    const drazky = dvojice.map((dvojica) => rozdelPriDrazke(o, dvojica));
    for (const z of zaplaty) zaplataj(o, z);
    for (const drazka of drazky) obnovDrazku(o, drazka);
    if (d.skryta) {
      o = doplnKridlo(o, d);
      if (d.stlpik === 0) vyrovnajJas(o, svetle);
    }

    // Všetky dekory jedného modelu majú presne rovnaký rozmer.
    vyskyModelov[d.model] ??= Math.round((SIRKA_KRIDLA * o.height) / o.width);
    const vyska = vyskyModelov[d.model];
    const zvacsene = await sharp(o.data, { raw: { width: o.width, height: o.height, channels: 3 } })
      .resize({ width: SIRKA_KRIDLA, height: vyska, fit: 'fill', kernel: 'lanczos3' })
      .sharpen({ sigma: 0.7 })
      .composite([{ input: kluckaSvg(SIRKA_KRIDLA, vyska, d.klucka ?? 'cierna'), left: 0, top: 0 }])
      .png()
      .toBuffer();
    await ulozKridlo(zvacsene, d.model, d.dekor);
  }
}

/** Vráti obrázok vložený v PDF: `poradie`-ty obrázok strany široký aspoň 100 px. */
async function obrazokZPdf(pdf, cisloStrany, poradie, najmensiaSirka = 100) {
  const { OPS } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const strana = await pdf.getPage(cisloStrany);
  const operacie = await strana.getOperatorList();
  const videne = new Set();
  let n = 0;
  for (let i = 0; i < operacie.fnArray.length; i++) {
    if (operacie.fnArray[i] !== OPS.paintImageXObject) continue;
    const id = operacie.argsArray[i][0];
    if (videne.has(id)) continue;
    videne.add(id);
    const sklad = id.startsWith('g_') ? strana.commonObjs : strana.objs;
    const obrazok = await new Promise((hotovo) => sklad.get(id, hotovo));
    if (!obrazok?.data || obrazok.width < najmensiaSirka) continue;
    const kanaly = Math.round(obrazok.data.length / (obrazok.width * obrazok.height));
    if (![1, 3, 4].includes(kanaly)) continue;
    n += 1;
    if (n === poradie) {
      return sharp(Buffer.from(obrazok.data), {
        raw: { width: obrazok.width, height: obrazok.height, channels: kanaly },
      })
        .png()
        .toBuffer();
    }
  }
  throw new Error(`Strana ${cisloStrany}: obrázok č. ${poradie} sa nenašiel.`);
}

/** Oreže priehľadné okraje (pri dverách z katalógu sú v nich len pánty). */
async function orezPriehladne(png) {
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const plnyStlpec = (x) => {
    let plne = 0;
    for (let y = 0; y < info.height; y++) if (data[(y * info.width + x) * 4 + 3] > 250) plne++;
    return plne > info.height * 0.97;
  };
  let x0 = 0;
  let x1 = info.width - 1;
  while (x0 < x1 && !plnyStlpec(x0)) x0++;
  while (x1 > x0 && !plnyStlpec(x1)) x1--;
  return sharp(png)
    .extract({ left: x0, top: 0, width: x1 - x0 + 1, height: info.height })
    .flatten({ background: '#ffffff' })
    .png()
    .toBuffer();
}

async function modelyZKatalogov() {
  const { otvorPdf } = await import('./lib/pdf.mjs');
  const katalogy = path.join(PODKLADY, 'katalogy + logo');

  for (const zaznam of KATALOG_DVERE) {
    const pdf = await otvorPdf(path.join(katalogy, zaznam.pdf));
    let vyska = zaznam.vyska;
    const sirka = zaznam.sirka ?? SIRKA_KRIDLA;
    for (const [dekor, poradie] of Object.entries(zaznam.dekory)) {
      const surovy = await obrazokZPdf(pdf, zaznam.strana, poradie, zaznam.najmensiaSirka);
      if (dekor === 'biela-cierna-hrana') {
        // Pohľad na pootvorené krídlo s čiernou hranou – ostáva s priehľadným pozadím.
        const orezany = await sharp(surovy).trim().resize({ height: vyska, kernel: 'lanczos3' }).png().toBuffer();
        await ulozKridlo(orezany, zaznam.model, dekor, { priehladne: true });
        continue;
      }
      const orezany = await orezPriehladne(surovy);
      const m = await sharp(orezany).metadata();
      vyska ??= Math.round((sirka * m.height) / m.width);
      const hotovy = await sharp(orezany)
        .flop(Boolean(zaznam.zrkadlo))
        .resize({ width: sirka, height: vyska, fit: 'fill', kernel: 'lanczos3' })
        .png()
        .toBuffer();
      await ulozKridlo(hotovy, zaznam.model, dekor, { vzorka: zaznam.vzorka });
    }
  }
}

/** Krídlo na priehľadnom pozadí: nájde obdĺžnik krídla (bez vyčnievajúcich pántov). */
async function najdiKridlo(subor) {
  const { data, info } = await sharp(subor).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const stlpce = new Array(info.width).fill(0);
  const riadky = new Array(info.height).fill(0);
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      if (data[(y * info.width + x) * 4 + 3] > 250) {
        stlpce[x] += 1;
        riadky[y] += 1;
      }
    }
  }
  const rozsah = (pocty) => {
    const prah = Math.max(...pocty) * 0.9;
    const prvy = pocty.findIndex((p) => p > prah);
    const posledny = pocty.length - 1 - [...pocty].reverse().findIndex((p) => p > prah);
    return [prvy, posledny];
  };
  const [x0, x1] = rozsah(stlpce);
  const [y0, y1] = rozsah(riadky);
  return { left: x0, top: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
}

async function modelyZWebov() {
  const rozmery = {};
  for (const d of WEB_DVERE) {
    const zdroj = path.join(WEBY, d.subor);
    let obrazok = sharp(zdroj);
    if (d.kridlo) {
      const vyrez = await najdiKridlo(zdroj);
      const { data, info } = await sharp(zdroj)
        .extract(vyrez)
        .flatten({ background: '#ffffff' })
        .raw()
        .toBuffer({ resolveWithObject: true });
      const o = { data, width: info.width, height: info.height };
      for (const z of d.zaplaty ?? []) zaplataj(o, { ...z, x: z.x - vyrez.left, y: z.y - vyrez.top });
      obrazok = sharp(o.data, { raw: { width: o.width, height: o.height, channels: 3 } });
    }
    // Rovnaký rozmer ako ostatné dekory toho istého modelu.
    // (Súbor sa číta do pamäte – Windows by inak nedovolil prepísať ho.)
    rozmery[d.model] ??= await sharp(
      await readFile(path.join(KOREN, 'src', 'assets', 'modely', `${d.model}--${d.dekor}.webp`)),
    ).metadata();
    const { width, height } = rozmery[d.model];
    const vrstvy = d.klucka ? [{ input: kluckaSvg(width, height, d.klucka), left: 0, top: 0 }] : [];
    const hotovy = await obrazok
      .flop(Boolean(d.zrkadlo))
      .resize({ width, height, fit: 'fill', kernel: 'lanczos3' })
      .composite(vrstvy)
      .png()
      .toBuffer();
    await ulozKridlo(hotovy, d.model, d.dekor, { vzorka: d.vzorka });
  }

  // Vzorky dekorov Defendoor: štvorčeky, ktoré výrobca ukazuje vo svojom vzorkovníku.
  const cielVzorky = path.join(KOREN, 'src', 'assets', 'vzorky');
  for (const model of WEB_VZORKY.modely) {
    for (const [dekor, subor] of Object.entries(WEB_VZORKY.dekory)) {
      const vzorka = path.join(cielVzorky, `${model}--${dekor}.webp`);
      if (!existsSync(vzorka)) continue; // model tento dekor nemá
      await sharp(path.join(WEBY, subor))
        .flatten({ background: '#ffffff' })
        .resize(96, 96, { fit: 'cover' })
        .webp({ quality: 86 })
        .toFile(vzorka);
    }
  }
  console.log('  vzorky dekorov Negra pokoj, Enzo pokoj a Kleopatra: z webu výrobcu');
}

async function modely() {
  console.log('Obrázky modelov dverí:');
  await modelyZLetakov();
  await modelyZKatalogov();
  await modelyZWebov();
}

// ---------------------------------------------------------------------------
// FOTKY REALIZÁCIÍ
// ---------------------------------------------------------------------------

/**
 * Jednu fotku oreže na výšku 3 : 4, zmenší do viacerých šírok a uloží
 * vo formátoch WebP a AVIF. Výsledok neobsahuje žiadne metadáta
 * (EXIF, GPS, údaje o telefóne) – ide o súkromné byty a domy zákazníkov.
 */
export async function spracujFotku(zdroj, cielovyPriecinok, nazov) {
  await mkdir(cielovyPriecinok, { recursive: true });
  // .rotate() najprv otočí fotku podľa údaja z telefónu; pri uložení sa
  // metadáta zahodia (knižnica sharp ich do výstupu nezapisuje).
  const otocena = await sharp(zdroj).rotate().toBuffer({ resolveWithObject: true });
  const maxSirka = Math.min(otocena.info.width, Math.floor(otocena.info.height * POMER_FOTIEK));

  const vystupy = [];
  for (const sirka of SIRKY_FOTIEK.filter((s) => s <= maxSirka)) {
    const orezana = sharp(otocena.data).resize({
      width: sirka,
      height: Math.round(sirka / POMER_FOTIEK),
      fit: 'cover',
    });
    const webp = path.join(cielovyPriecinok, `${nazov}-${sirka}.webp`);
    const avif = path.join(cielovyPriecinok, `${nazov}-${sirka}.avif`);
    await orezana.clone().webp({ quality: 78 }).toFile(webp);
    await orezana.clone().avif({ quality: 55 }).toFile(avif);
    vystupy.push(webp, avif);
  }
  return vystupy;
}

/** Skontroluje, že v súbore naozaj nie sú metadáta. Pri náleze skript skončí chybou. */
async function overBezMetadat(subor) {
  const m = await sharp(subor).metadata();
  const najdene = ['exif', 'xmp', 'iptc', 'icc'].filter((kluc) => m[kluc]);
  if (najdene.length > 0) {
    throw new Error(`V súbore ${relativne(subor)} ostali metadáta: ${najdene.join(', ')}`);
  }
}

async function skuskaFotiek() {
  console.log('Skúška fotiek (výstup ide do test-vystupy/, nezverejňuje sa):');
  const zdroje = path.join(PODKLADY, 'interierove realizacia');
  const ciel = path.join(KOREN, 'test-vystupy', 'fotky');
  const fotky = (await readdir(zdroje)).filter((f) => /\.jpe?g$/i.test(f)).slice(0, 3);

  for (const fotka of fotky) {
    const pred = await sharp(path.join(zdroje, fotka)).metadata();
    const vystupy = await spracujFotku(path.join(zdroje, fotka), ciel, fotka.slice(0, 8));
    for (const vystup of vystupy) {
      await overBezMetadat(vystup);
      await vypis(vystup);
    }
    console.log(
      `  ↳ zdroj ${fotka.slice(0, 8)}…: metadáta pred ${pred.exif ? 'áno' : 'nie'}, po spracovaní žiadne`,
    );
  }
}

/**
 * Výber fotiek na hlavnú stránku (ZADANIE.md, kapitola 6.6). Začiatky názvov
 * zdrojových súborov; poradie = poradie na webe. Všetky som si pozrel: bez tvárí,
 * mien na zvončekoch, čísel bytov aj vodoznaku telefónu.
 */
const REALIZACIE_VYBER = ['f2800c51', '090cf636', '66c6b2a9', '13803b72', '770485b2', 'af22f276', 'a6cfdf2d', '55f7dc6d'];

async function realizacie() {
  console.log('Fotky realizácií na hlavnú stránku:');
  const zdroje = path.join(PODKLADY, 'interierove realizacia');
  const ciel = path.join(KOREN, 'src', 'assets', 'realizacie');
  await mkdir(ciel, { recursive: true });
  const subory = await readdir(zdroje);

  for (const [i, zaciatok] of REALIZACIE_VYBER.entries()) {
    const subor = subory.find((s) => s.startsWith(zaciatok));
    if (!subor) throw new Error(`Fotka ${zaciatok}… sa v podkladoch nenašla.`);
    const vystup = path.join(ciel, `realizacia-${String(i + 1).padStart(2, '0')}.jpg`);
    // Na výšku 3 : 4, jemné vyrovnanie jasu, žiadne filtre. Metadáta sa do výstupu nezapisujú.
    await sharp(path.join(zdroje, subor))
      .rotate()
      .resize({ width: 1200, height: 1600, fit: 'cover', withoutEnlargement: false })
      .normalise({ lower: 0.5, upper: 99.5 })
      .jpeg({ quality: 90, mozjpeg: true })
      .toFile(vystup);
    await overBezMetadat(vystup);
    await vypis(vystup);
  }
}

// ---------------------------------------------------------------------------

const kroky = { logo, dekory, modely, 'katalog-dvere': katalogDvere, miniatury, realizacie, galeria, katalogy, 'skuska-fotiek': skuskaFotiek };
// Poradie je dôležité: „katalog-dvere“ berie niektoré vzorky z toho, čo vyrobí krok „modely“, „miniatury“ z oboch.
const predvolene = ['logo', 'dekory', 'modely', 'katalog-dvere', 'miniatury', 'realizacie', 'galeria'];

const zvolene = process.argv.slice(2);
const spustit = zvolene.length > 0 ? zvolene : predvolene;

for (const nazov of spustit) {
  if (!kroky[nazov]) {
    console.error(`Neznámy krok „${nazov}“. Dostupné: ${Object.keys(kroky).join(', ')}`);
    process.exit(1);
  }
  await kroky[nazov]();
}
console.log('Hotovo.');
