/**
 * DLHÁ SNÍMKA NA JEDEN POHĽAD
 *
 * Snímku celej stránky (veľmi vysoký obrázok) rozreže na pásy a položí ich
 * vedľa seba, aby sa dala celá stránka pozrieť naraz. Výstup ide do `test-vystupy/`.
 *
 * Spustenie:
 *   node scripts/rezy.mjs <snímka.png> <počet pásov> <výstup.jpg> [výška výstupu]
 */
import sharp from 'sharp';

const [vstup, pocetText, vystup, vyskaText = '1100'] = process.argv.slice(2);
const pocet = Number(pocetText);
const { width, height } = await sharp(vstup).metadata();
const vyskaPasu = Math.ceil(height / pocet);
const mierka = Number(vyskaText) / vyskaPasu;
const sirka = Math.round(width * mierka);
const MEDZERA = 10;

const vrstvy = [];
for (let i = 0; i < pocet; i++) {
  const top = i * vyskaPasu;
  const h = Math.min(vyskaPasu, height - top);
  if (h <= 0) break;
  const input = await sharp(vstup)
    .extract({ left: 0, top, width, height: h })
    .resize({ width: sirka })
    .png()
    .toBuffer();
  vrstvy.push({ input, left: i * (sirka + MEDZERA), top: 0 });
}
await sharp({
  // +2 px: zaokrúhlenie pri zmenšovaní môže pás o bod predĺžiť
  create: { width: pocet * (sirka + MEDZERA) - MEDZERA, height: Number(vyskaText) + 2, channels: 3, background: '#ff00ff' },
})
  .composite(vrstvy)
  .jpeg({ quality: 84 })
  .toFile(vystup);
console.log(`${vystup}  (stránka ${width} × ${height} px, ${pocet} pásov)`);
