/**
 * ČÍTANIE PDF KATALÓGOV
 *
 * Pomôcka pri príprave podkladov. Vie dve veci:
 *   text     vypíše text vybraných strán (na overenie cien a názvov modelov)
 *   obrazky  uloží obrázky vložené v stranách v ich pôvodnom rozlíšení
 *            do `test-vystupy/pdf-obrazky/` (nezverejňuje sa)
 *   hladaj   vypíše čísla strán, na ktorých sa nachádza hľadaný text
 *
 * Spustenie:
 *   node scripts/citaj-pdf.mjs text "<cesta k PDF>" 4,7-10
 *   node scripts/citaj-pdf.mjs obrazky "<cesta k PDF>" 31,33 [najmenšia šírka]
 *   node scripts/citaj-pdf.mjs hladaj "<cesta k PDF>" "AntiFinger"
 */
import sharp from 'sharp';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { OPS } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { otvorPdf } from './lib/pdf.mjs';

const KOREN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [rezim, subor, tretie, stvrte] = process.argv.slice(2);

if (!['text', 'obrazky', 'hladaj'].includes(rezim) || !subor || !tretie) {
  console.error('Použitie: node scripts/citaj-pdf.mjs text|obrazky|hladaj "<cesta k PDF>" <strany alebo text>');
  process.exit(1);
}

/** '4,7-10' → [4, 7, 8, 9, 10] */
function strany(zapis, pocet) {
  const vysledok = [];
  for (const cast of zapis.split(',')) {
    const [od, po] = cast.split('-').map(Number);
    for (let s = od; s <= (po ?? od); s++) if (s >= 1 && s <= pocet) vysledok.push(s);
  }
  return vysledok;
}

/** Text strany po riadkoch (zhora nadol, zľava doprava). */
export async function textStrany(pdf, cislo) {
  const strana = await pdf.getPage(cislo);
  const obsah = await strana.getTextContent();
  const riadky = new Map();
  for (const polozka of obsah.items) {
    if (!polozka.str?.trim()) continue;
    const y = Math.round(polozka.transform[5] / 3) * 3;
    if (!riadky.has(y)) riadky.set(y, []);
    riadky.get(y).push({ x: polozka.transform[4], text: polozka.str });
  }
  return [...riadky.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([, polozky]) =>
      polozky
        .sort((a, b) => a.x - b.x)
        .map((p) => p.text)
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim(),
    );
}

const pdf = await otvorPdf(path.resolve(subor));
const nazov = path.basename(subor, path.extname(subor));
console.log(`${nazov}: ${pdf.numPages} strán`);

if (rezim === 'text') {
  for (const cislo of strany(tretie, pdf.numPages)) {
    console.log(`\n===== strana ${cislo} =====`);
    console.log((await textStrany(pdf, cislo)).join('\n'));
  }
}

if (rezim === 'hladaj') {
  const hladane = tretie.toLowerCase();
  for (let cislo = 1; cislo <= pdf.numPages; cislo++) {
    const riadky = await textStrany(pdf, cislo);
    const najdene = riadky.filter((r) => r.toLowerCase().includes(hladane));
    if (najdene.length > 0) {
      console.log(`strana ${cislo}: ${najdene.length}×  ${najdene.slice(0, 3).map((r) => `„${r.slice(0, 110)}“`).join(' | ')}`);
    }
  }
}

if (rezim === 'obrazky') {
  const ciel = path.join(KOREN, 'test-vystupy', 'pdf-obrazky');
  await mkdir(ciel, { recursive: true });
  const najmensiaSirka = Number(stvrte) || 120;

  for (const cislo of strany(tretie, pdf.numPages)) {
    const strana = await pdf.getPage(cislo);
    const operacie = await strana.getOperatorList();
    const videne = new Set();
    let poradie = 0;
    for (let i = 0; i < operacie.fnArray.length; i++) {
      if (operacie.fnArray[i] !== OPS.paintImageXObject) continue;
      const id = operacie.argsArray[i][0];
      if (videne.has(id)) continue;
      videne.add(id);
      const sklad = id.startsWith('g_') ? strana.commonObjs : strana.objs;
      const obrazok = await new Promise((hotovo) => sklad.get(id, hotovo));
      if (!obrazok?.data || obrazok.width < najmensiaSirka) continue;
      const kanaly = Math.round(obrazok.data.length / (obrazok.width * obrazok.height));
      if (![1, 3, 4].includes(kanaly)) continue;
      poradie += 1;
      const vystup = path.join(ciel, `${nazov}-s${String(cislo).padStart(3, '0')}-${String(poradie).padStart(2, '0')}.png`);
      await sharp(Buffer.from(obrazok.data), {
        raw: { width: obrazok.width, height: obrazok.height, channels: kanaly },
      })
        .png()
        .toFile(vystup);
      console.log(`  strana ${cislo}: ${path.basename(vystup)}  ${obrazok.width} × ${obrazok.height}`);
    }
    if (poradie === 0) console.log(`  strana ${cislo}: žiadny vložený obrázok širší ako ${najmensiaSirka} px`);
    strana.cleanup();
  }
}
