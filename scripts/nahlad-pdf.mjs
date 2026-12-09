/**
 * NÁHĽAD STRÁN PDF
 *
 * Pomôcka pri príprave podkladov: vykreslí vybrané strany katalógu ako obrázky
 * do `test-vystupy/pdf/` (nezverejňuje sa), aby sa dalo pozrieť, čo na nich je.
 *
 * Spustenie:
 *   node scripts/nahlad-pdf.mjs "<cesta k PDF>" 45,46 [mierka]
 */
import sharp from 'sharp';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { otvorPdf, vykresliStranu } from './lib/pdf.mjs';

const KOREN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [subor, stranyText, mierkaText] = process.argv.slice(2);

if (!subor || !stranyText) {
  console.error('Použitie: node scripts/nahlad-pdf.mjs "<cesta k PDF>" 45,46 [mierka]');
  process.exit(1);
}

const ciel = path.join(KOREN, 'test-vystupy', 'pdf');
await mkdir(ciel, { recursive: true });

const pdf = await otvorPdf(path.resolve(subor));
const nazov = path.basename(subor, path.extname(subor));
console.log(`${nazov}: ${pdf.numPages} strán`);

for (const cislo of stranyText.split(',').map(Number)) {
  const png = await vykresliStranu(pdf, cislo, Number(mierkaText) || 2);
  const vystup = path.join(ciel, `${nazov}-s${String(cislo).padStart(3, '0')}.jpg`);
  const info = await sharp(png).jpeg({ quality: 88 }).toFile(vystup);
  console.log(`  strana ${cislo} → ${path.relative(KOREN, vystup)} (${info.width} × ${info.height})`);
}
