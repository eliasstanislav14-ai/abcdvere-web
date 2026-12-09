/**
 * SPRACOVANIE PODKLADOV
 *
 * Zo surových súborov v priečinku `podklady/` (ten sa nikdy nezverejňuje)
 * vyrobí hotové súbory pre web do `src/assets/` a `public/`.
 *
 * Spustenie:
 *   npm run priprav-podklady                    všetko, čo je už hotové (teraz: logo)
 *   npm run priprav-podklady -- logo            len logo a ikona stránky
 *   npm run priprav-podklady -- skuska-fotiek   skúška na 3 fotkách do `test-vystupy/` (nezverejňuje sa)
 *
 * Čo pribudne v ďalších etapách: výrezy dverí a vzorky dekorov (etapa 1 – 2),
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

const kroky = { logo, 'skuska-fotiek': skuskaFotiek };
const predvolene = ['logo'];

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
