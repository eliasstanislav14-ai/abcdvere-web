/**
 * OBRÁZKY PRE STRÁNKY SKUPÍN (/vchodove-dvere/, /okna-plastove/)
 *
 * Z katalógov v priečinku `podklady/` (ten sa nikdy nezverejňuje) vystrihne vchodové dvere
 * Erkado, panely Despiro a rezy okenných profilov. Tie isté katalógy sú na webe na stiahnutie.
 *
 * Spustenie:
 *   node scripts/kroky/skupiny.mjs
 *
 * Čo vznikne:
 *   src/assets/skupiny/dvere-*.webp, panely-despiro.webp, profil-*.webp
 */
import sharp from 'sharp';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { otvorPdf, vykresliStranu } from '../lib/pdf.mjs';

const KOREN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const KATALOGY = path.join(KOREN, 'podklady', 'katalogy + logo');
const CIEL = path.join(KOREN, 'src', 'assets', 'skupiny');

/** Veľké dvere sú v katalógu Erkado na každej strane na tom istom mieste (pri mierke 4). */
const DVERE = { left: 1270, top: 452, width: 764, height: 1514 };

/** `vyrez` je v bodoch pri danej `mierka`. */
const VYREZY = [
  ...Object.entries({ 'horn-1': 23, 'arendal-2': 28, 'lahti-6': 32, 'helmond-3': 33, 'lutter-1': 54, 'biene-1': 55 }).map(([nazov, strana]) => ({
    zdroj: 'Ocelove-dvere-katalog-Erkado-2025.I.A-SK-CENY-v3-002.pdf', strana, mierka: 4, vyrez: DVERE, nazov: `dvere-${nazov}`,
  })),
  { zdroj: 'Panele-Despiro.pdf', strana: 1, mierka: 1.5, vyrez: { left: 190, top: 125, width: 800, height: 520 }, nazov: 'panely-despiro' },
  { zdroj: 'Leták_Gealan_SK.pdf', strana: 6, mierka: 5, vyrez: { left: 130, top: 1690, width: 900, height: 1420 }, nazov: 'profil-gealan-s8000' },
  { zdroj: 'Leták_Gealan_SK.pdf', strana: 7, mierka: 5, vyrez: { left: 130, top: 1800, width: 900, height: 1420 }, nazov: 'profil-gealan-s9000' },
  { zdroj: 'Salamander_Systemy_okien_a_dveri_pvc.pdf', strana: 2, mierka: 3, vyrez: { left: 200, top: 440, width: 740, height: 1880 }, nazov: 'profil-bluevolution-92' },
  { zdroj: 'Salamander_Systemy_okien_a_dveri_pvc.pdf', strana: 3, mierka: 3, vyrez: { left: 200, top: 440, width: 740, height: 1880 }, nazov: 'profil-bluevolution-82' },
  { zdroj: 'Salamander_Systemy_okien_a_dveri_pvc.pdf', strana: 4, mierka: 3, vyrez: { left: 200, top: 440, width: 740, height: 1880 }, nazov: 'profil-streamline-76' },
];

await mkdir(CIEL, { recursive: true });
const otvorene = new Map();
for (const { zdroj, strana, mierka, vyrez, nazov } of VYREZY) {
  if (!otvorene.has(zdroj)) otvorene.set(zdroj, await otvorPdf(path.join(KATALOGY, zdroj)));
  const png = await vykresliStranu(otvorene.get(zdroj), strana, mierka);
  const info = await sharp(png).extract(vyrez).webp({ quality: 88 }).toFile(path.join(CIEL, `${nazov}.webp`));
  console.log(`  ${nazov}.webp  ${info.width} × ${info.height}, ${Math.round(info.size / 1024)} kB`);
}
