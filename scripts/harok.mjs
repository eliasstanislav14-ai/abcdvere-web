/**
 * PREHĽADOVÝ HÁROK
 *
 * Pomôcka pri kontrole: poskladá viac obrázkov vedľa seba do jedného hárku
 * s názvami súborov, aby sa dali naraz pozrieť. Výstup ide do `test-vystupy/`.
 *
 * Spustenie:
 *   node scripts/harok.mjs <výstup.jpg> <výška riadku> <obrázok> [<obrázok> …]
 */
import sharp from 'sharp';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

const [vystup, vyskaText, ...subory] = process.argv.slice(2);
const VYSKA = Number(vyskaText);
const MEDZERA = 14;
const POPIS = 30;
const NA_RIADOK = Number(process.env.NA_RIADOK ?? 8);

const dlazdice = [];
for (const subor of subory) {
  const { data, info } = await sharp(subor)
    .flatten({ background: '#ff00ff' })
    .resize({ height: VYSKA })
    .png()
    .toBuffer({ resolveWithObject: true });
  const povodny = await sharp(subor).metadata();
  dlazdice.push({ data, sirka: info.width, popis: `${path.basename(subor, path.extname(subor))} ${povodny.width}×${povodny.height}` });
}

const riadky = [];
for (let i = 0; i < dlazdice.length; i += NA_RIADOK) riadky.push(dlazdice.slice(i, i + NA_RIADOK));
const sirka = Math.max(...riadky.map((r) => r.reduce((s, d) => s + Math.max(d.sirka, 150) + MEDZERA, MEDZERA)));
const vyska = riadky.length * (VYSKA + POPIS + MEDZERA) + MEDZERA;

const vrstvy = [];
let popisy = '';
riadky.forEach((riadok, r) => {
  let x = MEDZERA;
  const y = MEDZERA + r * (VYSKA + POPIS + MEDZERA);
  for (const d of riadok) {
    vrstvy.push({ input: d.data, left: x, top: y });
    const [nazov, rozmer] = [d.popis.slice(0, d.popis.lastIndexOf(' ')), d.popis.slice(d.popis.lastIndexOf(' ') + 1)];
    popisy += `<text x="${x}" y="${y + VYSKA + 12}" font-size="11" font-family="Arial" fill="#000">${nazov.slice(-26)}</text>`;
    popisy += `<text x="${x}" y="${y + VYSKA + 25}" font-size="11" font-family="Arial" fill="#555">${rozmer}</text>`;
    x += Math.max(d.sirka, 150) + MEDZERA;
  }
});
vrstvy.push({ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${sirka}" height="${vyska}">${popisy}</svg>`), left: 0, top: 0 });

await mkdir(path.dirname(path.resolve(vystup)), { recursive: true });
await sharp({ create: { width: sirka, height: vyska, channels: 3, background: '#9aa0a6' } })
  .composite(vrstvy)
  .jpeg({ quality: 86 })
  .toFile(vystup);
console.log(`${vystup}  (${sirka} × ${vyska})`);
