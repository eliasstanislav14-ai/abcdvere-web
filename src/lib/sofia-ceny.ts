/**
 * CENY DVERÍ SOFIA – cenník a zmeny, ktoré v ňom majiteľ urobil v správe webu.
 *
 * Základ je src/data/sofia.json, prepísaný z cenníka od majiteľa. Úpravy sú v databáze pri
 * úpravách ostatných cien (kľúč „riadok:sofia-…“), takže sa ukladajú, zverejňujú aj vracajú
 * spolu s nimi. Na webe je vždy presne to, čo je v cenníku – nič sa nedopočítava, ani cena „od“.
 *
 * Čistý TypeScript bez Astra – tie isté pravidlá používa zostavenie webu, správa aj skúšky.
 */
import { slug } from './dvere-rozbal.ts';
import { jeSofia, NAJNIZSIA_CENA, NAJVYSSIA_CENA, type UpravaRiadka, type Upravy } from './upravy.ts';
import { euro, otazkaNaPreklep, type Otazka, type Zmena } from './zmeny-cien.ts';

export interface SuborRiadokSofie {
  /** Popis riadka v tabuľke cien: „Dekor dreva“, „Biela“. */
  skupina: string;
  farby: string[];
  ceny: [zarubna: string, cena: number][];
  dodanie?: string;
}
export interface SuborTypSofie {
  id: string;
  nazov: string;
  stitok?: string;
  popis: string;
  detail?: string;
  riadky: SuborRiadokSofie[];
}
/** Časť súboru src/data/sofia.json, v ktorej sú ceny. */
export interface SuborSofia {
  nazov: string;
  cenaOd: number;
  typy: SuborTypSofie[];
  montaz: { cenaBezDph: number; zahrna: string[]; mimoPresova: string };
}

/** Jedna položka cenníka = to, čo sa ukladá pod jedným kľúčom. */
export interface PolozkaSofie {
  kluc: string;
  /** Typ dverí; cena „od“ a montáž ho nemajú. */
  typ?: string;
  nazov: string;
  popis: string;
  ceny: { kluc: string; nazov: string; cena: number }[];
}

export const KLUC_OD = 'riadok:sofia-cena-od';
export const KLUC_MONTAZ = 'riadok:sofia-montaz';
const klucRiadkaSofie = (typ: string, { farby }: SuborRiadokSofie) => `riadok:sofia-${typ}-${farby.length === 1 && slug(farby[0]!) === 'biela' ? 'biela' : 'farby'}`;
const klucCeny = (i: number) => `ceny.${i}`;

/** Celý cenník po položkách, v poradí, v akom sa ukazuje v správe. */
export function polozkySofie(sofia: SuborSofia): PolozkaSofie[] {
  return [
    { kluc: KLUC_OD, nazov: 'SOFIA, cena „od“', popis: 'na hlavnej stránke a v úvode stránky SOFIA', ceny: [{ kluc: klucCeny(0), nazov: 'Cena „od“ s DPH', cena: sofia.cenaOd }] },
    ...sofia.typy.flatMap((typ) =>
      typ.riadky.map((riadok) => ({
        kluc: klucRiadkaSofie(typ.id, riadok),
        typ: typ.id,
        nazov: `SOFIA ${typ.nazov}`,
        popis: riadok.skupina,
        ceny: riadok.ceny.map(([zarubna, cena], i) => ({ kluc: klucCeny(i), nazov: `Zárubňa ${zarubna.replace(/ /g, ' ')}`, cena })),
      })),
    ),
    { kluc: KLUC_MONTAZ, nazov: 'SOFIA, montáž', popis: 'cena bez DPH', ceny: [{ kluc: klucCeny(0), nazov: 'Montáž bez DPH', cena: sofia.montaz.cenaBezDph }] },
  ];
}

/** Ceny položky po úprave. Keď sa cena v sofia.json medzitým zmenila, stará úprava už neplatí. */
export function cenyPolozky(polozka: PolozkaSofie, upravy: Upravy, neplatne: (co: string) => void = () => {}): Record<string, number> {
  const zmenene = { ...(upravy[polozka.kluc] as UpravaRiadka | undefined)?.ceny };
  const ceny = Object.fromEntries(
    polozka.ceny.map(({ kluc, cena }) => {
      const uprava = zmenene[kluc];
      delete zmenene[kluc];
      if (!uprava) return [kluc, cena];
      const [povodna, nova] = uprava;
      if (povodna !== cena) {
        neplatne(`${polozka.kluc} ${kluc}`);
        return [kluc, cena];
      }
      if (!Number.isInteger(nova) || nova < NAJNIZSIA_CENA || nova > NAJVYSSIA_CENA) throw new Error(`SOFIA: cena ${nova} € nie je v rozumnom rozsahu.`);
      return [kluc, nova];
    }),
  );
  for (const kluc of Object.keys(zmenene)) neplatne(`${polozka.kluc} ${kluc}`);
  return ceny;
}

/** Cenník s úpravami majiteľa. Pôvodný súbor sa nemení. */
export function upravSofiu<T extends SuborSofia>(sofia: T, upravy: Upravy): { sofia: T; neplatne: string[]; zmenene: boolean } {
  const neplatne: string[] = [];
  const polozky = polozkySofie(sofia);
  const ceny = new Map(polozky.map((polozka) => [polozka.kluc, cenyPolozky(polozka, upravy, (co) => neplatne.push(co))]));
  neplatne.push(...Object.keys(upravy).filter((kluc) => jeSofia(kluc) && !ceny.has(kluc)));
  return {
    neplatne,
    zmenene: polozky.some((polozka) => polozka.ceny.some((c) => ceny.get(polozka.kluc)![c.kluc] !== c.cena)),
    sofia: {
      ...sofia,
      cenaOd: ceny.get(KLUC_OD)![klucCeny(0)]!,
      montaz: { ...sofia.montaz, cenaBezDph: ceny.get(KLUC_MONTAZ)![klucCeny(0)]! },
      typy: sofia.typy.map((typ) => ({
        ...typ,
        riadky: typ.riadky.map((riadok) => ({
          ...riadok,
          ceny: riadok.ceny.map(([zarubna], i): [string, number] => [zarubna, ceny.get(klucRiadkaSofie(typ.id, riadok))![klucCeny(i)]!]),
        })),
      })),
    },
  };
}

/** Opačný smer: úprava, ktorá sa uloží; null = ceny sú ako v pôvodnom cenníku. */
export function upravaSofie(polozka: PolozkaSofie, ceny: Record<string, number>): UpravaRiadka | null {
  const zmenene = polozka.ceny.filter((c) => ceny[c.kluc] !== c.cena);
  return zmenene.length > 0 ? { ceny: Object.fromEntries(zmenene.map((c) => [c.kluc, [c.cena, ceny[c.kluc]!]])) } : null;
}

/** Čo sa v cenníku SOFIA zmení – pre obrazovku zverejnenia a históriu. */
export function opisZmienSofie(sofia: SuborSofia, stare: Upravy, nove: Upravy): Zmena[] {
  const polozky = polozkySofie(sofia);
  const zmeny: Zmena[] = [];
  for (const polozka of polozky) {
    const [pred, po] = [cenyPolozky(polozka, stare), cenyPolozky(polozka, nove)];
    const ine = polozka.ceny.filter((c) => pred[c.kluc] !== po[c.kluc]);
    if (ine.length === 0 && JSON.stringify(stare[polozka.kluc] ?? null) === JSON.stringify(nove[polozka.kluc] ?? null)) continue;
    const riadky: Zmena['riadky'] = ine.map((c) => ({ co: polozka.ceny.length > 1 ? c.nazov : undefined, bolo: euro(pred[c.kluc]!), bude: euro(po[c.kluc]!) }));
    if (riadky.length === 0) riadky.push({ bude: 'Zruší sa stará úprava, na webe sa nič nezmení' });
    zmeny.push({
      kluc: polozka.kluc,
      modely: [],
      nazov: polozka.nazov,
      popis: polozka.popis,
      riadky,
      kratko: `${polozka.nazov}${polozka.popis === 'Biela' ? ' biela' : ''}: ${ine.length === 1 ? euro(po[ine[0]!.kluc]!) : ine.length > 1 ? 'nové ceny' : 'zrušená stará úprava'}`,
    });
  }
  // Položka, ktorá v cenníku už nie je.
  for (const kluc of new Set([...Object.keys(stare), ...Object.keys(nove)])) {
    if (!jeSofia(kluc) || polozky.some((p) => p.kluc === kluc) || JSON.stringify(stare[kluc] ?? null) === JSON.stringify(nove[kluc] ?? null)) continue;
    zmeny.push({ kluc, modely: [], nazov: 'SOFIA, položka, ktorá už v cenníku nie je', popis: '', riadky: [{ bude: 'Na webe sa nič nezmení' }], kratko: 'zrušená stará úprava' });
  }
  return zmeny;
}

/** Najnižšia cena dverí v cenníku (bez montáže). */
const najnizsia = (polozky: PolozkaSofie[], ceny: Map<string, Record<string, number>>) =>
  Math.min(...polozky.filter((p) => p.typ).flatMap((p) => Object.values(ceny.get(p.kluc)!)));

/** Na čo sa opýtať pred uložením. `dnes` a `nove` sú ceny všetkých položiek. Kľúč = políčko s cenou. */
export function podozriveSofia(polozky: PolozkaSofie[], polozka: PolozkaSofie, dnes: Map<string, Record<string, number>>, nove: Map<string, Record<string, number>>): Map<string, Otazka> {
  const otazky = new Map<string, Otazka>();
  const [stare, ceny] = [dnes.get(polozka.kluc)!, nove.get(polozka.kluc)!];
  polozka.ceny.forEach(({ kluc, nazov }, i) => {
    const preklep = otazkaNaPreklep(ceny[kluc]!, stare[kluc]!);
    if (preklep) otazky.set(kluc, preklep);
    const uzsia = polozka.ceny[i - 1];
    if (uzsia && ceny[kluc]! < ceny[uzsia.kluc]! && (ceny[kluc] !== stare[kluc] || ceny[uzsia.kluc] !== stare[uzsia.kluc])) {
      const text = `${nazov} (${euro(ceny[kluc]!)}) je lacnejšia než ${uzsia.nazov.toLowerCase()} (${euro(ceny[uzsia.kluc]!)}).`;
      otazky.set(kluc, { nadpis: 'Skontrolujte širšiu zárubňu.', text: [preklep?.text, text].filter(Boolean).join(' '), ano: 'Áno, je to tak' });
    }
  });
  if (polozka.kluc === KLUC_OD) {
    const od = klucCeny(0);
    const [min, minDnes] = [najnizsia(polozky, nove), najnizsia(polozky, dnes)];
    if (ceny[od] !== min && (ceny[od] !== stare[od] || min !== minDnes)) {
      const text = `Najnižšia cena dverí v cenníku je ${euro(min)}, na hlavnej stránke bude „od ${euro(ceny[od]!)}“.`;
      otazky.set(od, { nadpis: 'Cena „od“ nesedí s cenníkom.', text: [otazky.get(od)?.text, text].filter(Boolean).join(' '), ano: `Áno, nechať od ${euro(ceny[od]!)}` });
    }
  }
  return otazky;
}
