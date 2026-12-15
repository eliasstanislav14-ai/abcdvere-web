/**
 * OBRÁZOK PRI ZDIEĽANÍ (public/zdielanie.jpg, 1200 × 630) – ukáže sa, keď niekto pošle odkaz na web
 * v správe alebo na Facebooku. Spustiť po zmene loga alebo textu:  node scripts/obrazok-zdielania.mjs
 */
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import sharp from 'sharp';
import { firma } from '../src/data/firma.ts';

const KOREN = fileURLToPath(new URL('..', import.meta.url));
const data = async (subor, typ) => `data:${typ};base64,${(await readFile(path.join(KOREN, subor))).toString('base64')}`;
const DVERE = ['src/assets/modely/negra-pokoj--dub-wotan.webp', 'src/assets/modely/enzo-pokoj--biela.webp', 'src/assets/modely/kleopatra--dub-sonoma.webp'];

const kridla = await Promise.all(DVERE.map((subor) => data(subor, 'image/webp')));
const html = `<!doctype html><meta charset="utf-8"><style>
  @font-face { font-family: Archivo; src: url(${await data('node_modules/@fontsource-variable/archivo/files/archivo-latin-ext-wdth-normal.woff2', 'font/woff2')}); font-weight: 100 900; font-stretch: 62% 125%; unicode-range: U+0100-02BA, U+1E00-1E9F; }
  @font-face { font-family: Archivo; src: url(${await data('node_modules/@fontsource-variable/archivo/files/archivo-latin-wdth-normal.woff2', 'font/woff2')}); font-weight: 100 900; font-stretch: 62% 125%; unicode-range: U+0000-00FF, U+2013-2014; }
  * { box-sizing: border-box; margin: 0 }
  body { width: 1200px; height: 630px; display: grid; grid-template-columns: 500px 1fr; gap: 36px; padding: 0 44px 0 60px; overflow: hidden; font-family: Archivo; color: #000;
    background: repeating-linear-gradient(118deg, rgb(255 255 255 / .5) 0 24px, transparent 24px 56px), #eef0f2 }
  .text { align-self: center; display: grid; gap: 26px }
  .logo { width: 300px }
  h1 { font-size: 72px; font-stretch: 70%; font-weight: 850; line-height: .98 }
  h1 span { padding: 0 .1em; background: linear-gradient(178.6deg, transparent 13%, #fdcc03 15% 91%, transparent 93%) }
  p { font-size: 29px; font-weight: 600; line-height: 1.35 }
  ul { align-self: end; display: flex; gap: 20px; align-items: end; padding: 0; list-style: none; border-bottom: 6px solid #000; margin-bottom: 76px }
  li { flex: 1 } li img { display: block; width: 100% }
</style><div class="text"><img class="logo" src="${await data('src/assets/logo/abc-dvere-cierne.svg', 'image/svg+xml')}"><h1>Interiérové a bezpečnostné <span>dvere v Prešove</span></h1>
<p>${firma.nazov}<br>${firma.adresa.sucasna.ulica.replace(/ \d.*/, '')}, ${firma.adresa.sucasna.mesto}<br>${firma.telefon.text}</p></div>
<ul>${kridla.map((k) => `<li><img src="${k}"></li>`).join('')}</ul>`;

const prehliadac = await chromium.launch({ channel: 'chrome' });
const stranka = await prehliadac.newPage({ viewport: { width: 1200, height: 630 } });
await stranka.setContent(html);
await stranka.evaluate(() => document.fonts.ready);
const snimka = await stranka.screenshot();
await prehliadac.close();
await writeFile(path.join(KOREN, 'public', 'zdielanie.jpg'), await sharp(snimka).jpeg({ quality: 86, mozjpeg: true }).toBuffer());
