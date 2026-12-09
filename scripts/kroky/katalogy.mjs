/**
 * KATALÓGY NA STIAHNUTIE (ZADANIE.md, kapitola 6.3)
 *
 * Podľa zoznamu v `src/data/katalogy.json`:
 *   - skopíruje PDF katalógy z `podklady/` do `public/katalogy/` pod jednoduchým názvom,
 *   - z prvej strany každého PDF vyrobí obálku do `src/assets/katalogy/`,
 *   - štyri letáky Nová akcia uloží ako obrázky bez metadát a spojí ich do jedného PDF,
 *   - zapíše počet strán a veľkosť súborov do `src/data/katalogy-subory.json`.
 *
 * Spustenie:
 *   node scripts/kroky/katalogy.mjs      (alebo: npm run priprav-podklady -- katalogy)
 *
 * POZOR: poľský katalóg Defendoor (pl_def.pdf) sa nezverejňuje – skript ho odmietne,
 * aj keby sa omylom dostal do zoznamu. PDF sa nezmenšujú (kopírujú sa tak, ako sú);
 * súbor nad 50 MB skript odmietne.
 */
import sharp from 'sharp';
import { existsSync } from 'node:fs';
import { copyFile, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { otvorPdf, vykresliStranu } from '../lib/pdf.mjs';
import { spustPrehliadac } from '../lib/prehliadac.mjs';

const KOREN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const ZDROJ_PDF = path.join(KOREN, 'podklady', 'katalogy + logo');
const ZDROJ_LETAKY = path.join(KOREN, 'podklady', '_podklady-pre-web', 'letaky');
const CIEL_PDF = path.join(KOREN, 'public', 'katalogy');
const CIEL_OBRAZKY = path.join(KOREN, 'src', 'assets', 'katalogy');
const ZOZNAM = path.join(KOREN, 'src', 'data', 'katalogy.json');
const CIEL_UDAJE = path.join(KOREN, 'src', 'data', 'katalogy-subory.json');

/** Tieto súbory sa nesmú zverejniť nikdy (CLAUDE.md, ZADANIE.md kapitola 2). */
const ZAKAZANE = /nezverej|pl_def|defendoor/i;
const NAJVIAC_MB = 50;
/** Šírka obálky v bodoch obrazovky – stačí aj na veľké karty na počítači s jemným displejom. */
const SIRKA_OBALKY = 900;

const mb = (bajty) => `${(bajty / 1048576).toFixed(1)} MB`;
const relativne = (cesta) => path.relative(KOREN, cesta).replaceAll('\\', '/');

/** Skopíruje súbor len vtedy, keď sa líši veľkosťou (katalógy majú desiatky MB). */
async function skopiruj(zdroj, ciel) {
  const velkost = (await stat(zdroj)).size;
  if (existsSync(ciel) && (await stat(ciel)).size === velkost) return velkost;
  await copyFile(zdroj, ciel);
  return velkost;
}

async function obalka(pdf, id) {
  const strana = await pdf.getPage(1);
  const sirka = strana.getViewport({ scale: 1 }).width;
  const png = await vykresliStranu(pdf, 1, Math.min(4, (SIRKA_OBALKY * 1.05) / sirka));
  const ciel = path.join(CIEL_OBRAZKY, `obalka-${id}.webp`);
  await sharp(Buffer.from(png)).resize({ width: SIRKA_OBALKY, withoutEnlargement: true }).webp({ quality: 84 }).toFile(ciel);
  return ciel;
}

export async function katalogy() {
  console.log('Katalógy na stiahnutie:');
  const zoznam = JSON.parse(await readFile(ZOZNAM, 'utf8'));
  await mkdir(CIEL_PDF, { recursive: true });
  await mkdir(CIEL_OBRAZKY, { recursive: true });

  const udaje = {};
  const platne = new Set();

  // --- PDF katalógy ---
  for (const skupina of zoznam.skupiny) {
    for (const katalog of skupina.katalogy) {
      if (ZAKAZANE.test(katalog.zdroj) || ZAKAZANE.test(katalog.subor)) {
        throw new Error(`Katalóg „${katalog.zdroj}“ sa nesmie zverejniť – vyhoďte ho zo zoznamu.`);
      }
      if (katalog.zverejnit === false) {
        console.log(`  – ${katalog.nazov}: nezverejňuje sa (${katalog.dovod})`);
        continue;
      }
      const zdroj = path.join(ZDROJ_PDF, katalog.zdroj);
      if (!existsSync(zdroj)) throw new Error(`Chýba súbor ${relativne(zdroj)}.`);
      const bajty = (await stat(zdroj)).size;
      if (bajty > NAJVIAC_MB * 1048576) throw new Error(`${katalog.zdroj} má ${mb(bajty)} – viac než ${NAJVIAC_MB} MB.`);

      await skopiruj(zdroj, path.join(CIEL_PDF, katalog.subor));
      const pdf = await otvorPdf(zdroj);
      const obrazok = await obalka(pdf, katalog.id);
      udaje[katalog.id] = { strany: pdf.numPages, bajty };
      platne.add(katalog.subor);
      platne.add(path.basename(obrazok));
      console.log(`  ${katalog.subor}  ${pdf.numPages} s., ${mb(bajty)}`);
      await pdf.loadingTask?.destroy?.();
    }
  }

  // --- letáky: obrázky bez metadát + jedno spoločné PDF ---
  const { letaky } = zoznam;
  const obrazkyLetakov = [];
  for (const [i, letak] of letaky.obrazky.entries()) {
    const ciel = path.join(CIEL_OBRAZKY, `letak-${i + 1}.jpg`);
    // sharp pri ukladaní metadáta neprenáša (EXIF, XMP, farebný profil).
    await sharp(path.join(ZDROJ_LETAKY, letak.zdroj)).jpeg({ quality: 92, mozjpeg: true }).toFile(ciel);
    obrazkyLetakov.push(ciel);
    platne.add(path.basename(ciel));
  }
  const cielLetaky = path.join(CIEL_PDF, letaky.subor);
  const { prehliadac, zavri } = await spustPrehliadac();
  try {
    const strany = obrazkyLetakov.map((subor) => `<img src="${pathToFileURL(subor).href}" alt="">`).join('');
    const html = `<!doctype html><html lang="sk"><head><meta charset="utf-8"><title>${letaky.nazov}</title><style>
      @page { size: A4; margin: 0; }
      html, body { margin: 0; }
      img { display: block; width: 210mm; height: 297mm; object-fit: contain; break-after: page; }
      img:last-child { break-after: auto; }
    </style></head><body>${strany}</body></html>`;
    // Obrázky sú miestne súbory, preto sa stránka otvára zo súboru (nie cez setContent).
    const docasne = path.join(CIEL_OBRAZKY, '_letaky.html');
    await writeFile(docasne, html, 'utf8');
    const stranka = await prehliadac.newPage();
    await stranka.goto(pathToFileURL(docasne).href, { waitUntil: 'load' });
    await stranka.pdf({ path: cielLetaky, format: 'A4', printBackground: true, preferCSSPageSize: true });
    await stranka.close();
    await rm(docasne);
  } finally {
    await zavri();
  }
  const pdfLetaky = await otvorPdf(cielLetaky);
  udaje[letaky.id] = { strany: pdfLetaky.numPages, bajty: (await stat(cielLetaky)).size };
  await pdfLetaky.loadingTask?.destroy?.();
  platne.add(letaky.subor);
  if (udaje[letaky.id].strany !== letaky.obrazky.length) {
    throw new Error(`Spojené PDF letákov má ${udaje[letaky.id].strany} strán, čakal som ${letaky.obrazky.length}.`);
  }
  console.log(`  ${letaky.subor}  ${udaje[letaky.id].strany} s., ${mb(udaje[letaky.id].bajty)} (spojené z ${letaky.obrazky.length} letákov)`);

  // --- upratanie: čo už v zozname nie je, nemá ostať zverejnené ---
  for (const priecinok of [CIEL_PDF, CIEL_OBRAZKY]) {
    for (const subor of await readdir(priecinok)) {
      if (!platne.has(subor)) {
        await rm(path.join(priecinok, subor));
        console.log(`  zmazané (už nie je v zozname): ${relativne(path.join(priecinok, subor))}`);
      }
    }
  }

  await writeFile(CIEL_UDAJE, `${JSON.stringify(udaje, null, 2)}\n`, 'utf8');
  const spolu = Object.values(udaje).reduce((sucet, u) => sucet + u.bajty, 0);
  console.log(`  ${relativne(CIEL_UDAJE)} – ${Object.keys(udaje).length} súborov, spolu ${mb(spolu)}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await katalogy();
  console.log('Hotovo.');
  process.exit(0);
}
