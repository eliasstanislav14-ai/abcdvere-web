/**
 * CENY NA WEBE – údaje záložky Web: čo je zverejnené, čo je rozpracované a či je to už na internete.
 *
 * Pôvodné ceny a obrázky sú v súbore sprava/dvere.json, úpravy majiteľa v databáze. Dokopy ich
 * spájajú tie isté pravidlá ako pri zostavení webu (src/lib/upravy.ts).
 */
import { cesta } from '../lib/cesta';
import { rozbal, slug, type ModelDveri, type Subor } from '../lib/dvere-rozbal';
import { prazdneFiltre, stavKarty, variantyModelu, type DekorTabulky } from '../lib/hladac-vyber';
import { riadkyPodlaKluca, uprav, type MiestoRiadka, type UpravaModelu, type UpravaRiadka, type Upravy } from '../lib/upravy';
import { opisZmien, spojUpravy, type Zmena } from '../lib/zmeny-cien';
import { volaj } from './data';
import { Odhlasene } from './prihlasenie';

export type Navrh = Record<string, UpravaRiadka | UpravaModelu | null>;

export interface Verzia {
  cislo: number;
  kedy: string;
  kto: string;
  popis: string;
  upravy: Upravy;
}
export interface Web {
  teraz: string;
  /** Číslo posledného zverejnenia, 0 = ešte nič. */
  cislo: number;
  upravy: Upravy;
  navrh: Navrh;
  zostavenie: { kedy: string | null; stav: 'ok' | 'caka' | 'kluc' | 'chyba' };
  historia: Verzia[];
}
interface Dvere {
  subor: Subor;
  obrazky: { modely: Record<string, { src: string; dekor: string; vlastne: Record<string, string> } | undefined>; vzorky: Record<string, string | undefined> };
}

/** Ako dlho sa čaká na nový web, kým správa povie, že sa to nepodarilo. */
const NAJDLHSIE_MS = 12 * 60_000;
const PYTAT_SA_MS = 5000;

export let web: Web;
export let dvere: Dvere;
/** Zverejnenie, ktoré je práve na internete; null = nepodarilo sa zistiť. */
let naInternete: number | null = null;
let nacitaneO = 0;

export const jeNacitane = () => web !== undefined && dvere !== undefined;
export const starostUdajov = () => Date.now() - nacitaneO;
export const pocetZmien = () => Object.keys(web?.navrh ?? {}).length;

/** Vlastný súbor webu, vždy čerstvý. */
async function suborWebu<T>(nazov: string, cache: RequestCache): Promise<T> {
  const odpoved = await fetch(cesta(`sprava/${nazov}`), { cache, signal: AbortSignal.timeout(15_000) });
  if (!odpoved.ok) throw new Error(`${nazov}: ${odpoved.status}`);
  return (await odpoved.json()) as T;
}

/** Načíta stav cien. Vráti, či sa od minula niečo zmenilo. */
export async function nacitajWeb(): Promise<boolean> {
  const odtlacok = () => JSON.stringify([web && { ...web, teraz: '' }, naInternete, web && stavZverejnenia()]);
  const pred = odtlacok();
  const [nove, verzia] = await Promise.all([
    volaj<Web>('sprava_web'),
    suborWebu<{ cislo: number }>(`verzia.json?${Date.now()}`, 'no-store').catch(() => null),
  ]);
  web = nove;
  naInternete = verzia?.cislo ?? naInternete;
  nacitaneO = Date.now();
  return pred !== odtlacok();
}

/** Všetko, čo treba na obrazovky cien. */
export async function nacitajVsetko(): Promise<void> {
  await Promise.all([nacitajWeb(), dvere ?? suborWebu<Dvere>('dvere.json', 'no-cache').then((d) => (dvere = d))]);
}

/**
 * Je posledné zverejnenie už na internete?
 * 'caka' = pripravuje sa, 'nevyslo' = služba zlyhala, 'kluc' = nedá sa spustiť hneď, web si zmeny
 * vezme pri dennej kontrole, 'nezname' = nepodarilo sa zistiť, čo je na internete.
 */
export function stavZverejnenia(): 'hotove' | 'caka' | 'nevyslo' | 'kluc' | 'nezname' {
  if (web.cislo === 0 || (naInternete !== null && naInternete >= web.cislo)) return 'hotove';
  if (web.zostavenie.stav === 'kluc') return 'kluc';
  const uplynulo = Date.parse(web.teraz) + starostUdajov() - Date.parse(web.zostavenie.kedy ?? web.teraz);
  if (web.zostavenie.stav !== 'chyba' && uplynulo <= NAJDLHSIE_MS) return 'caka';
  return naInternete === null ? 'nezname' : 'nevyslo';
}

let casovac = 0;
/** Kým sa pripravuje nový web, pýta sa každých pár sekúnd, či už je hotový. */
export function sleduj(priZmene: () => void) {
  window.clearTimeout(casovac);
  if (!web || stavZverejnenia() !== 'caka') return;
  casovac = window.setTimeout(() => {
    const dalej = () => {
      if (stavZverejnenia() === 'caka') sleduj(priZmene);
      else priZmene();
    };
    if (document.hidden) return sleduj(priZmene);
    nacitajWeb().then(dalej, (chyba: unknown) => {
      if (!(chyba instanceof Odhlasene)) dalej();
    });
  }, PYTAT_SA_MS);
}

// --- Pohľady na dvere ---------------------------------------------------------------------------

interface Pohlad {
  /** Zverejnené úpravy aj s rozpracovanými zmenami. */
  upravy: Upravy;
  miesta: Map<string, MiestoRiadka>;
  /** Modely bez skrývania, aby sa v zozname dali nájsť aj skryté. */
  modely: ModelDveri[];
  naWebe: Map<string, ModelDveri>;
  poZmene: Map<string, ModelDveri>;
  hlavnaStranka: Set<string>;
  zmeny: Zmena[];
}

const modelyPodla = (subor: Subor) => new Map(rozbal(subor).map((model) => [model.id, model]));
let pohlad: (Pohlad & { zoStavu: Web }) | null = null;

export function pohladNaDvere(): Pohlad {
  if (pohlad?.zoStavu === web) return pohlad;
  const { subor } = dvere;
  const upravy = spojUpravy(web.upravy, web.navrh);
  const bezSkryvania = modelyPodla(uprav(subor, Object.fromEntries(Object.entries(upravy).filter(([kluc]) => kluc.startsWith('riadok:')))).subor);
  const upraveny = uprav(subor, upravy).subor;
  pohlad = {
    zoStavu: web,
    upravy,
    miesta: riadkyPodlaKluca(subor),
    modely: rozbal(subor).map((model) => bezSkryvania.get(model.id) ?? model),
    naWebe: modelyPodla(uprav(subor, web.upravy).subor),
    poZmene: modelyPodla(upraveny),
    hlavnaStranka: new Set(upraveny.hlavnaStranka.map((polozka) => slug(polozka.model))),
    zmeny: opisZmien(subor, web.upravy, upravy),
  };
  return pohlad;
}

/** Cena, ktorú ukazuje karta dverí na webe: najnižšia skladom, inak najnižšia vôbec. */
export const cenaOd = (model: ModelDveri) => model.cenaOdSkladom ?? model.cenaOd;

export const vzorka = (dekor: { paleta: string; id: string }) => dvere.obrazky.vzorky[`${dekor.paleta}--${dekor.id}`] ?? '';

/** Obrázok dverí do zoznamu. */
export function obrazokModelu(model: ModelDveri): string {
  const obrazky = dvere.obrazky.modely[model.id];
  const vlastny = model.ponuky.flatMap((ponuka) => ponuka.dekory).find((dekor) => obrazky?.vlastne[dekor.id]);
  return (vlastny && obrazky?.vlastne[vlastny.id]) || obrazky?.src || '';
}

export interface KartaZakaznika {
  skladom: string;
  dekor: string;
  obrazok: string;
  jeSet: boolean;
  cena: number;
  vCene: string;
  vzorky: string[];
}

/** Karta dverí presne podľa pravidiel stránky /skladom/ (src/lib/hladac.ts). */
export function kartaZakaznika(model: ModelDveri): KartaZakaznika {
  const { lehoty } = dvere.subor;
  const kluceLehot = Object.keys(lehoty.skladom);
  const dekory: DekorTabulky[] = [];
  const texty: string[] = [];
  const obrazky: string[] = [];
  const index = new Map<string, number>();
  const tabulky = {
    dekor(dekor: { paleta: string; id: string; nazov: string }) {
      const kluc = `${dekor.paleta}--${dekor.id}`;
      if (!index.has(kluc)) index.set(kluc, dekory.push({ n: dekor.nazov, v: vzorka(dekor), f: 0, a: 0 }) - 1);
      return index.get(kluc)!;
    },
    stitok: () => -1,
    text: (text: string) => texty.push(text) - 1,
  };
  const kModelu = dvere.obrazky.modely[model.id];
  const varianty = variantyModelu(model.ponuky, kluceLehot, tabulky, model.nazov).map(({ variant, dekor }) => {
    const vlastny = kModelu?.vlastne[dekor.id];
    if (vlastny) variant.o = obrazky.push(vlastny) - 1;
    return variant;
  });
  const prvyVlastny = varianty.find((variant) => variant.o >= 0);
  const stav = stavKarty(varianty, prazdneFiltre(), dekory, {}, prvyVlastny ? dekory[prvyVlastny.d]!.n : (kModelu?.dekor ?? ''))!;
  const { vybrany } = stav;
  const naObrazku = vybrany.o >= 0 ? vybrany : prvyVlastny;
  const vCene = texty[vybrany.t]!;
  return {
    skladom: vybrany.s ? lehoty.skladom[kluceLehot[vybrany.s - 1]!]!.dlhy : `Na objednávku, ${lehoty.objednavka}`,
    dekor: naObrazku ? dekory[naObrazku.d]!.n : (kModelu?.dekor ?? ''),
    obrazok: naObrazku ? obrazky[naObrazku.o]! : (kModelu?.src ?? ''),
    jeSet: vCene.startsWith('set'),
    cena: stav.cenaOd,
    vCene: `V cene ${vCene.replace(/^(set|komplet): /, '')}${vybrany.k === 3 ? '. Falcové aj bezfalcové.' : ''}`,
    vzorky: stav.vzorky.map((variant) => dekory[variant.d]!.v),
  };
}
