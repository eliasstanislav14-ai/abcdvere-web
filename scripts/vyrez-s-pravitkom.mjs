/**
 * VÝREZ S PRAVÍTKOM
 *
 * Pomôcka pri príprave podkladov: vyreže kus obrázka, zväčší ho a po okrajoch
 * dokreslí pravítko so súradnicami pôvodného obrázka. Podľa neho sa dajú
 * presne určiť miesta pre výrezy dverí. Výstup ide do `test-vystupy/vyrezy/`.
 *
 * Spustenie:
 *   node scripts/vyrez-s-pravitkom.mjs "<obrázok>" <x> <y> <šírka> <výška> [zväčšenie] [názov]
 */
import sharp from 'sharp';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KOREN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [subor, x, y, sirka, vyska, zvacsenie = '2', nazov] = process.argv.slice(2);
const [X, Y, S, V, Z] = [x, y, sirka, vyska, zvacsenie].map(Number);
const OKRAJ = 34;

const vyrez = await sharp(path.resolve(subor))
  .extract({ left: X, top: Y, width: S, height: V })
  .resize({ width: Math.round(S * Z), kernel: 'nearest' })
  .png()
  .toBuffer();

const sirkaVystupu = Math.round(S * Z) + OKRAJ;
const vyskaVystupu = Math.round(V * Z) + OKRAJ;
const krok = Z >= 3 ? 10 : 20;
let ciary = '';
for (let sx = Math.ceil(X / krok) * krok; sx <= X + S; sx += krok) {
  const px = OKRAJ + (sx - X) * Z;
  const hlavna = sx % (krok * 5) === 0;
  ciary += `<line x1="${px}" y1="${hlavna ? 14 : 24}" x2="${px}" y2="${OKRAJ}" stroke="#d00" stroke-width="1"/>`;
  if (hlavna) {
    ciary += `<text x="${px + 2}" y="12" font-size="11" font-family="Arial" fill="#d00">${sx}</text>`;
    ciary += `<line x1="${px}" y1="${OKRAJ}" x2="${px}" y2="${vyskaVystupu}" stroke="#f0f" stroke-opacity="0.35" stroke-width="1"/>`;
  }
}
for (let sy = Math.ceil(Y / krok) * krok; sy <= Y + V; sy += krok) {
  const py = OKRAJ + (sy - Y) * Z;
  const hlavna = sy % (krok * 5) === 0;
  ciary += `<line x1="${hlavna ? 22 : 28}" y1="${py}" x2="${OKRAJ}" y2="${py}" stroke="#d00" stroke-width="1"/>`;
  if (hlavna) {
    ciary += `<text x="0" y="${py + 4}" font-size="10" font-family="Arial" fill="#d00">${sy}</text>`;
    ciary += `<line x1="${OKRAJ}" y1="${py}" x2="${sirkaVystupu}" y2="${py}" stroke="#f0f" stroke-opacity="0.35" stroke-width="1"/>`;
  }
}

const ciel = path.join(KOREN, 'test-vystupy', 'vyrezy');
await mkdir(ciel, { recursive: true });
const vystup = path.join(ciel, `${nazov ?? `vyrez-${X}-${Y}`}.png`);
await sharp({ create: { width: sirkaVystupu, height: vyskaVystupu, channels: 3, background: '#ffffff' } })
  .composite([
    { input: vyrez, left: OKRAJ, top: OKRAJ },
    {
      input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${sirkaVystupu}" height="${vyskaVystupu}">${ciary}</svg>`),
      left: 0,
      top: 0,
    },
  ])
  .png()
  .toFile(vystup);
console.log(`${path.relative(KOREN, vystup)}  (${sirkaVystupu} × ${vyskaVystupu})`);
