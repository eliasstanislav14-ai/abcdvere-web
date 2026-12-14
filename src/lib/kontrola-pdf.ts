/**
 * ZAKÁZANÉ KATALÓGY – čo sa na web nesmie dostať, podľa toho, čo je v PDF napísané.
 *
 *   • Ceny v poľských zlotých: poľský katalóg Defendoor (CLAUDE.md, ZADANIE.md kapitola 2).
 *   • Zákaz zverejnenia na internete bez súhlasu výrobcu: katalóg Invado, s. 152 (OTVORENE-BODY.md, bod S).
 *
 * Kontroluje sa to dvakrát: v správe hneď po vybraní súboru a znova pri zostavení webu.
 * Katalóg, ktorý je len naskenovaný obrázok bez textu, sa takto rozoznať nedá.
 */

/** To, čo treba z knižnice pdfjs – rovnaké v prehliadači aj v skriptoch. */
export interface DokumentPdf {
  numPages: number;
  getPage(cislo: number): Promise<{ getTextContent(): Promise<{ items: object[] }>; cleanup(): unknown }>;
}

export type Zakaz = 'zlote' | 'defendoor' | 'suhlas';

export const PRECO: Record<Zakaz, string> = {
  defendoor: 'Je to poľský katalóg Defendoor s cenami v zlotých.',
  zlote: 'Sú v ňom ceny v poľských zlotých.',
  suhlas: 'Výrobca v ňom zakazuje zverejnenie na internete bez písomného súhlasu.',
};

const ZLOTE = /\d\s*zł(?!\p{L})/iu;
const DEFENDOOR = /defendoor/i;
const BEZ_SUHLASU = /zve[rř]ej[nň]ov[aá]n[ií]e? katal[oó]gu na internet/i;

/** Prejde všetky strany. Vráti, prečo sa katalóg nesmie zverejniť, alebo null. */
export async function dovodZakazu(pdf: DokumentPdf): Promise<Zakaz | null> {
  let zlote = false;
  let defendoor = false;
  for (let cislo = 1; cislo <= pdf.numPages; cislo++) {
    const strana = await pdf.getPage(cislo);
    const { items } = await strana.getTextContent();
    strana.cleanup();
    const text = items.map((kus) => ('str' in kus ? String(kus.str) : '')).join(' ').replace(/\s+/g, ' ');
    if (BEZ_SUHLASU.test(text)) return 'suhlas';
    defendoor ||= DEFENDOOR.test(text);
    zlote ||= ZLOTE.test(text);
    if (zlote && defendoor) break;
  }
  if (!zlote) return null;
  return defendoor ? 'defendoor' : 'zlote';
}
