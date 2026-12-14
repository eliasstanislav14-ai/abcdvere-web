/**
 * Dekodéry obrázkov pre knižnicu na čítanie PDF (src/sprava/subor.ts). Niektoré katalógy majú
 * obrázky uložené tak, že ich prehliadač sám neotvorí. Stiahnu sa, len keď ich katalóg potrebuje.
 */
import jbig2 from 'pdfjs-dist/wasm/jbig2.wasm?url&inline';
import openjpeg from 'pdfjs-dist/wasm/openjpeg.wasm?url&inline';
import qcms from 'pdfjs-dist/wasm/qcms_bg.wasm?url&inline';

// Knižnica si ich pýta podľa pôvodného názvu, preto nemôžu ísť medzi ostatné súbory webu.
const SUBORY: Record<string, string> = { 'jbig2.wasm': jbig2, 'openjpeg.wasm': openjpeg, 'qcms_bg.wasm': qcms };

export const getStaticPaths = () => Object.keys(SUBORY).map((subor) => ({ params: { subor } }));

export async function GET({ params }: { params: { subor: string } }) {
  const data = await (await fetch(SUBORY[params.subor]!)).arrayBuffer();
  return new Response(data, { headers: { 'content-type': 'application/wasm' } });
}
