/**
 * ČO MÁ VYHĽADÁVAČ UKÁZAŤ – spočítané priamo z cenníkov (dvere.json, sofia.json), nie z webu.
 * Skúšky s tým porovnávajú karty, ceny a počty. Zámerne nepoužíva pravidlá webu
 * (src/lib/hladac-vyber.ts), aby sa chyba v nich nestratila.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { rozbal, slug } from '../../src/lib/dvere-rozbal.ts';

const DATA = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'data');
export const DVERE = JSON.parse(readFileSync(path.join(DATA, 'dvere.json'), 'utf8'));
export const SOFIA = JSON.parse(readFileSync(path.join(DATA, 'sofia.json'), 'utf8'));
export const MODELY = rozbal(DVERE);

const PASMA = { 'do-200': [0, 200], '200-300': [200, 300], '300-400': [300, 400], 'nad-400': [400.01, Infinity] };
export const CENOVE_PASMA = Object.keys(PASMA);
const NEZALOMITELNE = /[\s⁠]+/g;
export const cisty = (text) => (text ?? '').replace(NEZALOMITELNE, ' ').trim();

function typModelu(model) {
  if (model.druh === 'vstupné') return 'vchodove';
  return { plné: 'plne', presklené: 'presklene' }[model.typ] ?? '';
}

/** Všetky typy na webe: modely dverí a šesť typov SOFIA. */
export const TYPY = [
  ...MODELY.map((model) => {
    const pravidlo = DVERE.rodiny.kolekcie.find((r) => r.znacka === model.znacka && r.kolekcia === model.kolekcia);
    return {
      id: model.id,
      nazov: model.nazov,
      rodina: pravidlo ? slug(`${pravidlo.znacka} ${pravidlo.kolekcia}`) : model.id,
      znacka: slug(model.znacka),
      typ: typModelu(model),
      varianty: model.ponuky.flatMap((ponuka) => {
        const skladom = ponuka.dostupnost === 'skladom';
        const lehota = skladom ? DVERE.lehoty.skladom[ponuka.dodanie] : { dlhy: `Na objednávku, ${DVERE.lehoty.objednavka}` };
        return ponuka.dekory.map((dekor) => ({
          skladom,
          cena: Math.min(...ponuka.ceny.map((c) => c.cena)),
          dekor: dekor.nazov,
          skupiny: dekor.skupiny,
          pas: [lehota.dlhy, lehota.kratky].filter(Boolean).map(cisty),
        }));
      }),
    };
  }),
  ...SOFIA.typy.map((typ) => ({
    id: `sofia-${typ.id}`,
    nazov: `SOFIA ${typ.nazov}`,
    rodina: 'sofia',
    znacka: 'sofia',
    typ: 'vchodove',
    varianty: typ.riadky.flatMap((riadok) =>
      riadok.farby.map((farba) => ({
        skladom: false,
        cena: Math.min(...riadok.ceny.map(([, cena]) => cena)),
        dekor: farba,
        skupiny: SOFIA.vyhladavac.farebneSkupiny[farba],
        pas: [riadok.dodanie ? cisty(`Na objednávku, ${riadok.dodanie.replace(' od objednania', '')}`) : 'Na objednávku'],
      })),
    ),
  })),
];
export const typPodlaId = new Map(TYPY.map((typ) => [typ.id, typ]));
export const typPodlaNazvu = new Map(TYPY.map((typ) => [typ.nazov, typ]));

/** Cena typu na karte: najnižšia z variantov, ktoré sú skladom, inak najnižšia vôbec. */
function naKarte(varianty) {
  const skladom = varianty.filter((v) => v.skladom);
  const platne = skladom.length > 0 ? skladom : varianty;
  return { skladom: skladom.length > 0, cena: Math.min(...platne.map((v) => v.cena)), varianty: platne };
}

/** Čo typ ukáže pri filtroch { dostupnost, farba, typ, vyrobca, cena }; null = nevyhovuje. */
export function typPriFiltri(typ, filtre = {}) {
  if (filtre.typ && typ.typ !== filtre.typ) return null;
  if (filtre.vyrobca && typ.znacka !== filtre.vyrobca) return null;
  // Pri rovnakom dekore platí na webe najnižšia cena (falcové dvere pred bezfalcovými).
  const najnizsia = (v) => Math.min(...typ.varianty.filter((w) => w.dekor === v.dekor && w.skladom === v.skladom).map((w) => w.cena));
  const [od, po] = PASMA[filtre.cena] ?? [0, Infinity];
  const vyhovuju = typ.varianty.filter(
    (v) =>
      (filtre.dostupnost ? v.skladom === (filtre.dostupnost === 'skladom') : v.skladom || !typ.varianty.some((w) => w.skladom && w.dekor === v.dekor)) &&
      (!filtre.farba || v.skupiny.includes(filtre.farba)) &&
      najnizsia(v) >= od && najnizsia(v) <= po && v.cena === najnizsia(v),
  );
  return vyhovuju.length > 0 ? naKarte(vyhovuju) : null;
}

/** Karty pri daných filtroch: kľúč rodiny → { typy: vyhovujúce typy, zvoleny, skladom, cena, najnizsia }. */
export function kartyPriFiltri(filtre = {}) {
  const karty = new Map();
  for (const typ of TYPY) {
    const stav = typPriFiltri(typ, filtre);
    if (!stav) continue;
    const karta = karty.get(typ.rodina) ?? { typy: [] };
    karta.typy.push({ ...stav, id: typ.id, nazov: typ.nazov });
    karty.set(typ.rodina, karta);
  }
  for (const karta of karty.values()) {
    const { skladom, cena } = naKarte(karta.typy);
    Object.assign(karta, { skladom, cena, najnizsia: Math.min(...karta.typy.map((t) => t.cena)), zvolene: karta.typy.filter((t) => t.skladom === skladom && t.cena === cena).map((t) => t.nazov) });
  }
  return karty;
}

/** „43 dverí v 171 typoch“ – text nad výsledkami. */
export function textPoctu(karty) {
  const typov = [...karty.values()].reduce((spolu, karta) => spolu + karta.typy.length, 0);
  const slovo = karty.size >= 1 && karty.size <= 4 ? 'dvere' : 'dverí';
  return `${karty.size} ${slovo}${typov > karty.size ? ` v ${typov} typoch` : ''}`;
}
