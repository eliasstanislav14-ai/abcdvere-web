/**
 * OBRÁZKY BEZPEČNOSTNÝCH DVERÍ SOFIA
 *
 * Z obrázkov stiahnutých z oficiálneho webu výrobcu (podklady/z-webov-vyrobcov/sofia/, presné
 * adresy sú v `_zdroje.json`) vyrobí do src/assets/sofia/:
 *   <typ>--<farba>.webp          celé dvere so zárubňou, 632 × 1368 px
 *   vzorky/<typ>--<farba>.webp   vzorka povrchu vyrezaná z krídla, 120 × 120 px
 *   retro--detail.webp           detail dverí Retro – celé dvere Retro výrobca na webe nemá
 *
 * Dvere sa nezrkadlia (je na nich nálepka výrobcu) a nič sa na nich nedokresľuje.
 *
 * Spustenie: node scripts/kroky/sofia.mjs
 */
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const KOREN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const ZDROJ = path.join(KOREN, 'podklady', 'z-webov-vyrobcov', 'sofia');
const CIEL = path.join(KOREN, 'src', 'assets', 'sofia');
const SIRKA = 632;
const VYSKA = 1368;

/** Koľko bodov odrezať zo strán [vľavo, hore, vpravo, dole] – okraj fotky, ktorý už nie je zárubňa. */
const OREZ = {
  'gray--seda': [0, 2, 6, 6],
  'prestige--dark': [4, 3, 4, 3],
  'prestige--light': [4, 3, 4, 3],
};
const DVERE = [
  'gray--seda',
  'modern--dub-zlaty', 'modern--dub-tmavy', 'modern--biela',
  'style--dub-artist', 'style--orech-hnedy', 'style--jelsa-matna', 'style--orech-tmavy', 'style--biela',
  'prestige--light', 'prestige--dark',
  'plus--dub-arizona', 'plus--wenge', 'plus--dub-bardolino', 'plus--dub-svetly', 'plus--dub-ontario', 'plus--borovica-biela',
];
/** Hladká časť krídla bez kľučky, priezorníka a drážok. */
const VZORKA = { left: 250, top: 440, width: 190, height: 190 };

await mkdir(path.join(CIEL, 'vzorky'), { recursive: true });
const webp = (obrazok, ciel, kvalita = 88) => obrazok.webp({ quality: kvalita, effort: 6 }).toFile(path.join(CIEL, ciel));

for (const nazov of DVERE) {
  const subor = path.join(ZDROJ, `${nazov}.jpg`);
  const { width, height } = await sharp(subor).metadata();
  const [vlavo, hore, vpravo, dole] = OREZ[nazov] ?? [2, 2, 2, 2];
  const dvere = sharp(subor).extract({ left: vlavo, top: hore, width: width - vlavo - vpravo, height: height - hore - dole });
  await webp(dvere.resize(SIRKA, VYSKA, { fit: 'fill' }), `${nazov}.webp`);
  await webp(sharp(subor).extract(VZORKA).resize(120, 120), `vzorky/${nazov}.webp`);
}

// Retro: jediný obrázok na webe výrobcu je detail v dekore dub zlatý (1024 × 484 px).
const retro = path.join(ZDROJ, 'retro--dub-zlaty.jpg');
await webp(sharp(retro).extract({ left: 44, top: 0, width: 520, height: 484 }), 'retro--detail.webp');
await webp(sharp(retro).extract({ left: 400, top: 270, width: 190, height: 190 }).resize(120, 120), 'vzorky/retro--dub-zlaty.webp');

console.log(`Hotovo: ${DVERE.length} dverí, detail Retro a ${DVERE.length + 1} vzoriek v src/assets/sofia/.`);
