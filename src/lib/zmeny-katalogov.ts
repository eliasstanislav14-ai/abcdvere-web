/**
 * ZMENY KATALÓGOV A LETÁKOV SLOVOM – čo sa zmení na webe, v rovnakom tvare ako zmeny cien
 * (zmeny-cien.ts). Samotné pravidlá sú v katalogy-upravy.ts.
 */
import {
  klucKatalogu, klucLetaku, klucPoradia, stranyText, upravKatalogy, velkostText,
  type StavKatalogu, type StavLetaku, type UdajeSuborov, type ZoznamKatalogov,
} from './katalogy-upravy.ts';
import type { Upravy } from './upravy.ts';
import { rovnake, type Zmena } from './zmeny-cien.ts';

type Riadky = Zmena['riadky'];

const ZMAZANY_SKRYTY = 'Odoberie sa, na webe už skrytý bol';

/** „48 strán, 34 MB“ */
export const rozsah = ({ strany, bajty }: { strany: number; bajty: number }) => `${stranyText(strany)}, ${velkostText(bajty)}`;

/** „Akciový katalóg 2026/10“ */
export const sVydanim = ({ nazov, rok }: { nazov: string; rok: string }) => [nazov, rok].filter(Boolean).join(' ');

function riadkyKatalogu(pred: StavKatalogu | undefined, po: StavKatalogu | undefined): Riadky {
  // Katalóg, ktorý čaká na súhlas výrobcu, na webe nikdy nebol.
  if (!pred || pred.zamknuty) return [{ bude: po!.skryty ? 'Pridá sa, zatiaľ skrytý' : 'Pribudne na webe' }];
  if (!po || po.zamknuty) return [{ bude: pred.skryty ? ZMAZANY_SKRYTY : 'Zmizne z webu' }];
  const riadky: Riadky = [];
  if (pred.cesta !== po.cesta) riadky.push({ bude: po.cesta ? 'Nové PDF' : 'Vráti sa pôvodné PDF' });
  if (pred.rok !== po.rok) riadky.push({ co: 'Vydanie', bolo: pred.rok || 'bez roka', bude: po.rok || 'bez roka' });
  if (pred.nazov !== po.nazov) riadky.push({ co: 'Názov', bolo: pred.nazov, bude: po.nazov });
  if (pred.popis !== po.popis) riadky.push({ co: po.popis ? `Nový popis: ${po.popis}` : 'Popis sa zruší', bude: 'Zmení sa krátky popis' });
  if (pred.skryty !== po.skryty) riadky.push({ bude: po.skryty ? 'Skryje sa z webu' : 'Znova sa ukáže na webe' });
  return riadky;
}

function riadkyLetaku(pred: StavLetaku | undefined, po: StavLetaku | undefined): Riadky {
  if (!pred) return [{ bude: po!.skryty ? 'Pridá sa, zatiaľ skrytý' : 'Pribudne na webe' }];
  if (!po) return [{ bude: pred.skryty ? ZMAZANY_SKRYTY : 'Zmizne z webu' }];
  const riadky: Riadky = [];
  if (pred.cesta !== po.cesta) riadky.push({ bude: po.cesta ? 'Nový obrázok' : 'Vráti sa pôvodný obrázok' });
  if (pred.nazov !== po.nazov) riadky.push({ co: 'Názov', bolo: pred.nazov, bude: po.nazov });
  if (pred.skryty !== po.skryty) riadky.push({ bude: po.skryty ? 'Skryje sa z webu' : 'Znova sa ukáže na webe' });
  return riadky;
}

/** Do histórie stačí to najdôležitejšie. */
function kratko(riadky: Riadky, rok: string): string {
  const je = (text: string) => riadky.some((r) => r.bude === text);
  if (je('Skryje sa z webu')) return 'skryté';
  if (je('Nové PDF')) return `nové PDF${rok ? ` ${rok}` : ''}`;
  if (je('Nový obrázok')) return 'nový obrázok';
  if (je('Znova sa ukáže na webe')) return 'znova na webe';
  if (je('Pribudne na webe') || je('Pridá sa, zatiaľ skrytý')) return 'pridané';
  if (je('Zmizne z webu') || je(ZMAZANY_SKRYTY)) return 'odobraté';
  return 'úprava';
}

/** Rozdiely medzi dvomi sadami úprav, v poradí, v akom sú katalógy na webe. */
export function opisZmienKatalogov(zoznam: ZoznamKatalogov, udaje: UdajeSuborov, stare: Upravy, nove: Upravy): Zmena[] {
  const pred = upravKatalogy(zoznam, udaje, stare);
  const po = upravKatalogy(zoznam, udaje, nove);
  const zmeny: Zmena[] = [];
  const ine = (kluc: string) => !rovnake(stare[kluc] ?? null, nove[kluc] ?? null);
  const pridaj = (kluc: string, nazov: string, popis: string, riadky: Riadky, strucne = `${nazov}: ${kratko(riadky, '')}`) =>
    zmeny.push({ kluc, modely: [], nazov, popis, riadky: riadky.length > 0 ? riadky : [{ bude: 'Na webe sa nič nezmení' }], kratko: strucne });

  const idLetakov = new Set([...po.letaky, ...pred.letaky].map((l) => l.id));
  for (const id of idLetakov) {
    if (!ine(klucLetaku(id))) continue;
    const [stary, novy] = [pred, po].map((s) => s.letaky.find((l) => l.id === id));
    pridaj(klucLetaku(id), `Leták ${(novy ?? stary)!.nazov}`, '', riadkyLetaku(stary, novy));
  }

  for (const skupina of po.skupiny) {
    const predtym = pred.skupiny.find((s) => s.id === skupina.id)!;
    const ids = new Set([...skupina.katalogy, ...predtym.katalogy].map((k) => k.id));
    for (const id of ids) {
      if (!ine(klucKatalogu(id))) continue;
      const [stary, novy] = [predtym, skupina].map((s) => s.katalogy.find((k) => k.id === id));
      const ktory = (novy ?? stary)!;
      if (ktory.zamknuty && (!stary || stary.zamknuty)) continue;
      const riadky = riadkyKatalogu(stary, novy);
      const sRozsahom = !stary || stary.cesta !== novy?.cesta;
      pridaj(klucKatalogu(id), ktory.nazov, [skupina.nazov, sRozsahom && rozsah(ktory.zamknuty ? stary! : ktory)].filter(Boolean).join(', '), riadky, `${ktory.nazov}: ${kratko(riadky, ktory.rok)}`);
    }
    if (ine(klucPoradia(skupina.id))) {
      const vidno = skupina.katalogy.filter((k) => !k.skryty).map((k) => k.nazov);
      pridaj(klucPoradia(skupina.id), `Poradie: ${skupina.nazov}`, '', [{ co: 'Nové poradie', bude: vidno.join(', ') }], 'poradie katalógov');
    }
  }

  // Úprava katalógu, ktorý už na webe nie je.
  const opisane = new Set(zmeny.map((z) => z.kluc));
  for (const kluc of new Set([...pred.neplatne, ...po.neplatne])) {
    if (ine(kluc) && !opisane.has(kluc)) pridaj(kluc, 'Katalóg, ktorý už na webe nie je', '', []);
  }
  return zmeny;
}
