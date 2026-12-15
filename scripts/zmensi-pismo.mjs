/**
 * ZMENŠENIE PÍSMA – z písma Archivo vyberie znaky, ktoré web naozaj používa (slovenčina a susedné
 * jazyky), aby sa stránka na telefóne načítala rýchlejšie. Ostatné znaky ostávajú v pôvodných
 * súboroch a prehliadač si ich stiahne, len keď sa na stránke objavia (src/styles/pismo.css).
 *
 * Spúšťa sa ručne, len keď sa zmení verzia písma. Nástroj subset-font web inak nepotrebuje:
 *   npm install --no-save subset-font && node scripts/zmensi-pismo.mjs
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KOREN = fileURLToPath(new URL('..', import.meta.url));
const { default: subsetFont } = await import(process.env.ABC_SUBSET_FONT ?? createRequire(import.meta.url).resolve('subset-font'));

const ZNAKY = {
  latin: ' !"#$%&\'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~ §©®°²³·×ÁÄÉËÍÓÔÖÚÜÝßáäéëíóôöúüý÷‑–—‘’‚“”„•…€™−',
  'latin-ext': 'ĂăĄąĆćČčĎďĐđĘęĚěĹĺĽľŁłŃńŇňŐőŔŕŘřŚśŞşŠšŢţŤťŮůŰűŹźŻżŽž',
};

await mkdir(path.join(KOREN, 'src/assets/pismo'), { recursive: true });
for (const [cast, znaky] of Object.entries(ZNAKY)) {
  const zdroj = await readFile(path.join(KOREN, `node_modules/@fontsource-variable/archivo/files/archivo-${cast}-wdth-normal.woff2`));
  const male = await subsetFont(zdroj, znaky, { targetFormat: 'woff2' });
  await writeFile(path.join(KOREN, `src/assets/pismo/archivo-${cast}.woff2`), male);
  const rozsah = [...znaky].map((z) => `U+${z.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}`).join(',');
  console.log(`${cast}: ${Math.round(zdroj.length / 1024)} kB → ${Math.round(male.length / 1024)} kB\n  unicode-range: ${rozsah}`);
}
