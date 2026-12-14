/**
 * KONTROLA VYBRANÉHO SÚBORU – ešte pred nahratím, priamo v telefóne alebo počítači majiteľa.
 *
 * Skontroluje druh, veľkosť a či ide o zakázaný katalóg, a z prvej strany vyrobí obálku.
 * Leták sa vždy uloží ako nový obrázok, takže sa na web nedostane ani miesto, kde bol odfotený.
 */
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { cesta } from '../lib/cesta';
import { NAJVIAC_BAJTOV, velkostText } from '../lib/katalogy-upravy';
import { dovodZakazu, PRECO } from '../lib/kontrola-pdf';

/** Súbor sa nedá použiť; nadpis a text sa ukážu majiteľovi. */
export class ZlySubor extends Error {
  nadpis: string;
  rada: string;
  constructor(nadpis: string, text: string, rada = '') {
    super(text);
    this.nadpis = nadpis;
    this.rada = rada;
  }
}

const SIRKA_OBALKY = 900;
/** Najdlhšia strana letáku; toľko majú aj dnešné. */
const NAJDLHSIA_LETAKU = 2000;

async function jePdf(subor: File): Promise<boolean> {
  return new TextDecoder('latin1').decode(await subor.slice(0, 1024).arrayBuffer()).includes('%PDF-');
}

function overVelkost(subor: File) {
  if (subor.size <= NAJVIAC_BAJTOV) return;
  throw new ZlySubor(
    'Súbor je príliš veľký',
    `Má ${velkostText(subor.size)}, najviac môže mať ${velkostText(NAJVIAC_BAJTOV)}. Zákazník by ho na telefóne sťahoval veľmi dlho.`,
    'Vypýtajte si od dodávateľa menšiu verziu na web, alebo súbor pošlite Stanislavovi, skúsi ho zmenšiť.',
  );
}

/** Knižnica na čítanie PDF je veľká, stiahne sa až vtedy, keď ju treba. */
async function otvorPdf(subor: File): Promise<PDFDocumentProxy> {
  const [pdfjs, { default: pracovnik }] = await Promise.all([import('pdfjs-dist/legacy/build/pdf.mjs'), import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')]);
  pdfjs.GlobalWorkerOptions.workerSrc = pracovnik;
  const data = new Uint8Array(await subor.arrayBuffer());
  try {
    return await pdfjs.getDocument({ data, wasmUrl: cesta('sprava/pdf/'), verbosity: 0 }).promise;
  } catch {
    throw new ZlySubor('PDF sa nedá otvoriť', 'Súbor je poškodený alebo zamknutý heslom. Stiahnite si ho od dodávateľa znova.');
  }
}

async function overZakaz(pdf: PDFDocumentProxy) {
  const zakaz = await dovodZakazu(pdf);
  if (zakaz) throw new ZlySubor('Tento katalóg sa nesmie zverejniť', PRECO[zakaz], zakaz === 'suhlas' ? 'Keď súhlas máte, pošlite ho spolu s katalógom Stanislavovi.' : '');
}

const doJpeg = (platno: HTMLCanvasElement, kvalita: number) =>
  new Promise<Blob>((hotovo, chyba) => platno.toBlob((obrazok) => (obrazok ? hotovo(obrazok) : chyba(new Error('obrázok sa nevyrobil'))), 'image/jpeg', kvalita));

/** Strana PDF ako obrázok. `rozmer` povie, aká veľká má byť. */
async function vykresli(pdf: PDFDocumentProxy, cislo: number, rozmer: (sirka: number, vyska: number) => number, kvalita: number): Promise<Blob> {
  const strana = await pdf.getPage(cislo);
  const { width, height } = strana.getViewport({ scale: 1 });
  const viewport = strana.getViewport({ scale: rozmer(width, height) });
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  await strana.render({ canvas, viewport, background: '#fff' }).promise;
  strana.cleanup();
  return doJpeg(canvas, kvalita);
}

export interface PripravenyKatalog {
  strany: number;
  bajty: number;
  obalka: Blob;
}

/** Skontroluje PDF katalógu a vyrobí jeho obálku. Keď sa použiť nedá, vyhodí ZlySubor. */
export async function pripravKatalog(subor: File): Promise<PripravenyKatalog> {
  if (!(await jePdf(subor))) throw new ZlySubor('Toto nie je PDF', 'Katalóg musí byť súbor PDF. Leták môže byť aj obrázok (JPG alebo PNG).');
  overVelkost(subor);
  const pdf = await otvorPdf(subor);
  try {
    await overZakaz(pdf);
    return { strany: pdf.numPages, bajty: subor.size, obalka: await vykresli(pdf, 1, (sirka) => SIRKA_OBALKY / sirka, 0.86) };
  } finally {
    void pdf.loadingTask.destroy();
  }
}

export interface PripravenyLetak {
  /** Koľko strán má súbor; obrázok má vždy jednu. */
  strany: number;
  strana: (cislo: number) => Promise<Blob>;
  zavri: () => void;
}

/** Leták z obrázka alebo z PDF. */
export async function pripravLetak(subor: File): Promise<PripravenyLetak> {
  if (await jePdf(subor)) {
    overVelkost(subor);
    const pdf = await otvorPdf(subor);
    const zavri = () => void pdf.loadingTask.destroy();
    try {
      await overZakaz(pdf);
    } catch (chyba) {
      zavri();
      throw chyba;
    }
    return { strany: pdf.numPages, strana: (cislo) => vykresli(pdf, cislo, (sirka, vyska) => NAJDLHSIA_LETAKU / Math.max(sirka, vyska), 0.92), zavri };
  }
  overVelkost(subor);
  let obrazok: ImageBitmap;
  try {
    obrazok = await createImageBitmap(subor, { imageOrientation: 'from-image' });
  } catch {
    throw new ZlySubor('Toto nie je leták', 'Leták musí byť obrázok (JPG alebo PNG) alebo PDF.');
  }
  const mierka = Math.min(1, NAJDLHSIA_LETAKU / Math.max(obrazok.width, obrazok.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(obrazok.width * mierka);
  canvas.height = Math.round(obrazok.height * mierka);
  const kreslenie = canvas.getContext('2d')!;
  kreslenie.fillStyle = '#fff';
  kreslenie.fillRect(0, 0, canvas.width, canvas.height);
  kreslenie.drawImage(obrazok, 0, 0, canvas.width, canvas.height);
  obrazok.close();
  const hotovy = await doJpeg(canvas, 0.92);
  return { strany: 1, strana: () => Promise.resolve(hotovy), zavri: () => {} };
}
