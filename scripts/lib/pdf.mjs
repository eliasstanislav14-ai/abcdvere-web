/**
 * Pomocné funkcie na čítanie PDF katalógov (vykreslenie strany na obrázok).
 * Používa ich skript priprav-podklady a nahlad-pdf.
 */
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const korenPdfjs = path.dirname(require.resolve('pdfjs-dist/package.json'));
// Knižnica vyžaduje cestu ukončenú obyčajnou lomkou (aj na Windowse).
const priecinok = (nazov) => path.join(korenPdfjs, nazov).replaceAll('\\', '/') + '/';

/** Otvorí PDF zo súboru (cesta) alebo z pamäte (Uint8Array). */
export async function otvorPdf(zdroj) {
  const data = typeof zdroj === 'string' ? new Uint8Array(await readFile(zdroj)) : zdroj;
  return getDocument({
    data,
    standardFontDataUrl: priecinok('standard_fonts'),
    cMapUrl: priecinok('cmaps'),
    cMapPacked: true,
    wasmUrl: priecinok('wasm'),
    // PDF z podkladov berieme ako nedôveryhodný vstup – žiadne spúšťanie kódu z neho.
    isEvalSupported: false,
    verbosity: 0,
  }).promise;
}

/**
 * Vykreslí jednu stranu PDF a vráti ju ako PNG.
 * `mierka` 1 = 72 bodov na palec; 3 je dosť na ostré výrezy dverí.
 */
export async function vykresliStranu(pdf, cisloStrany, mierka = 2) {
  const strana = await pdf.getPage(cisloStrany);
  const viewport = strana.getViewport({ scale: mierka });
  const { canvas, context } = pdf.canvasFactory.create(
    Math.ceil(viewport.width),
    Math.ceil(viewport.height),
  );
  await strana.render({ canvas, canvasContext: context, viewport }).promise;
  const png = canvas.toBuffer('image/png');
  strana.cleanup();
  return png;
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
