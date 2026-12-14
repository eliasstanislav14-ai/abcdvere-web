/**
 * NA ČO UPOZORNIŤ PRED ZVEREJNENÍM KATALÓGU – podľa toho, čo je v PDF napísané.
 *
 *   • zlote: ceny v poľských zlotých (napríklad poľský katalóg Defendoor). Zverejniť sa smie, rozhoduje
 *     majiteľ (ZADANIE.md, zhrnutie zmien, bod 6, zo 14. 12. 2026).
 *   • suhlas: výrobca zakazuje zverejnenie na internete bez písomného súhlasu (Invado, s. 152).
 *     Majiteľ musí potvrdiť, že súhlas má.
 *
 * Zisťuje sa to v správe hneď po vybraní súboru. Potvrdenie si vyžiada správa pri zverejnení a stráži
 * ho databáza. Zostavenie webu potom len overí, že v PDF nie je nič, o čom majiteľ nevedel.
 * Katalóg, ktorý je len naskenovaný obrázok bez textu, sa takto rozoznať nedá.
 */

/** To, čo treba z knižnice pdfjs – rovnaké v prehliadači aj v skriptoch. */
export interface DokumentPdf {
  numPages: number;
  getPage(cislo: number): Promise<{ getTextContent(): Promise<{ items: object[] }>; cleanup(): unknown }>;
}

export type Pozor = 'zlote' | 'suhlas';

const ZNAKY: Record<Pozor, RegExp> = {
  zlote: /\d\s*zł(?!\p{L})/iu,
  suhlas: /zve[rř]ej[nň]ov[aá]n[ií]e? katal[oó]gu na internet/i,
};
const VSETKY = Object.keys(ZNAKY) as Pozor[];

/** Prejde všetky strany a vráti, na čo treba majiteľa upozorniť. Prázdne pole = na nič. */
export async function naCoUpozornit(pdf: DokumentPdf): Promise<Pozor[]> {
  const najdene = new Set<Pozor>();
  for (let cislo = 1; cislo <= pdf.numPages && najdene.size < VSETKY.length; cislo++) {
    const strana = await pdf.getPage(cislo);
    const { items } = await strana.getTextContent();
    strana.cleanup();
    const text = items.map((kus) => ('str' in kus ? String(kus.str) : '')).join(' ').replace(/\s+/g, ' ');
    for (const co of VSETKY) if (ZNAKY[co].test(text)) najdene.add(co);
  }
  return VSETKY.filter((co) => najdene.has(co));
}
