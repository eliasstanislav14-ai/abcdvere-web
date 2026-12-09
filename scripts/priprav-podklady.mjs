/**
 * SPRACOVANIE PODKLADOV
 *
 * Zo surových súborov v priečinku `podklady/` (ten sa nikdy nezverejňuje)
 * vyrobí hotové súbory pre web do `src/assets/` a `public/`.
 *
 * Spustenie:
 *   npm run priprav-podklady                    všetko, čo je už hotové (teraz: logo a dekory)
 *   npm run priprav-podklady -- logo            len logo a ikona stránky
 *   npm run priprav-podklady -- dekory          dekory pre štyri dvere na úvode
 *   npm run priprav-podklady -- skuska-fotiek   skúška na 3 fotkách do `test-vystupy/` (nezverejňuje sa)
 *
 * Čo pribudne v ďalších etapách: výrezy modelov dverí a vzorky dekorov (etapa 2),
 * fotky realizácií podľa schváleného výberu (etapa 2 – 3), obálky katalógov
 * a zmenšené PDF (etapa 3).
 */
import sharp from 'sharp';
import { mkdir, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KOREN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PODKLADY = path.join(KOREN, 'podklady');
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

  // Žlté logo (na tmavé pozadie a na fotky) – už má priehľadné pozadie.
  const zlte = path.join(ciel, 'abc-dvere-zlte.png');
  await sharp(path.join(zdroje, 'abc_logo.png'))
    .resize({ width: 1600 })
    .png({ compressionLevel: 9 })
    .toFile(zlte);
  await vypis(zlte);

  // Čierne logo (na svetlé a žlté pozadie) – biele pozadie sa mení na priehľadné.
  const cierneVelke = await ciernePriehladne(path.join(zdroje, 'abc_logo_2.png'));
  const cierne = path.join(ciel, 'abc-dvere-cierne.png');
  await sharp(cierneVelke).resize({ width: 1600 }).png({ compressionLevel: 9 }).toFile(cierne);
  await vypis(cierne);

  // Ikona stránky (malý obrázok na karte prehliadača): zárubňa a pootvorené
  // dvere s písmenom B z loga na žltom štvorci.
  const { width, height } = await sharp(cierneVelke).metadata();
  const dvere = await sharp(cierneVelke)
    .extract({
      left: Math.round(width * 0.2),
      top: 0,
      width: Math.round(width * 0.25),
      height,
    })
    .toBuffer();
  const strana = Math.round(height * 1.3);
  const stvorec = await sharp({
    create: { width: strana, height: strana, channels: 4, background: ZLTA },
  })
    .composite([{ input: dvere, gravity: 'centre' }])
    .png()
    .toBuffer();

  const verejne = path.join(KOREN, 'public');
  await mkdir(verejne, { recursive: true });
  for (const velkost of [32, 180]) {
    const ikona = path.join(verejne, `ikona-${velkost}.png`);
    await sharp(stvorec).resize(velkost, velkost).png({ compressionLevel: 9 }).toFile(ikona);
    await vypis(ikona);
  }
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
    nazov: 'dub-wotan',
    letak: 'NOva_akcia_2.jpg',
    vyrez: { left: 289, top: 439, width: 154, height: 645 },
    nalepka: true,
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

// ---------------------------------------------------------------------------

const kroky = { logo, dekory, 'skuska-fotiek': skuskaFotiek };
const predvolene = ['logo', 'dekory'];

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
