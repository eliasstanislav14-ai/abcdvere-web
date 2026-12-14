/**
 * BEZPEČNOSTNÉ DVERE SOFIA (ZADANIE.md, kapitola 5.3, časť „SOFIA“)
 *
 * Ceny, farby a texty sú v src/data/sofia.json, k nim sa pridajú ceny, ktoré majiteľ zverejnil
 * v správe webu (sofia-ceny.ts). Obrázky vyrába scripts/kroky/sofia.mjs.
 * Používa to blok na hlavnej stránke (SofiaBlok.astro) a stránka /bezpecnostne-dvere-sofia/.
 */
import type { ImageMetadata } from 'astro';
import { getImage } from 'astro:assets';
import zdroj from '../data/sofia.json';
import { slug } from './dvere-rozbal';
import { upravSofiu, type SuborSofia } from './sofia-ceny';
import { zverejneneCeny } from './zverejnene-ceny';

/** Cenník tak, ako ho dal majiteľ, bez zmien zo správy. */
export const povodnaSofia = zdroj as unknown as Omit<typeof zdroj, keyof SuborSofia> & SuborSofia;
const { sofia: udaje, neplatne, zmenene } = upravSofiu(povodnaSofia, zverejneneCeny.upravy);
for (const kluc of neplatne) console.warn(`Úprava ceny „${kluc}“ sa nepoužila – v sofia.json je medzitým iná cena.`);

type Obrazky = Record<string, { default: ImageMetadata }>;
const dvere = import.meta.glob<{ default: ImageMetadata }>('../assets/sofia/*.webp', { eager: true }) as Obrazky;
const vzorky = import.meta.glob<{ default: ImageMetadata }>('../assets/sofia/vzorky/*.webp', { eager: true }) as Obrazky;

export interface CenaZarubne {
  zarubna: string;
  cena: number;
}

export interface FarbaSofia {
  id: string;
  nazov: string;
  /** Celé dvere v tejto farbe; `null` = obrázok nemáme. */
  obrazok: ImageMetadata | null;
  vzorka: ImageMetadata;
  /** Ktorý riadok cien pre ňu platí (poradie v `riadky`). */
  riadok: number;
}

export interface RiadokSofia {
  /** Popis riadka v tabuľke cien: „Dekor dreva“, „Biela“. */
  skupina: string;
  farby: string[];
  ceny: CenaZarubne[];
  dodanie?: string;
}

export interface TypSofia {
  id: string;
  nazov: string;
  /** Názov do dopytu: „Bezpečnostné dvere SOFIA Style“. */
  celyNazov: string;
  stitok?: string;
  popis: string;
  /** Detail namiesto celých dverí a farba, ktorá je na ňom. */
  detail?: { obrazok: ImageMetadata; farba: string };
  farby: FarbaSofia[];
  riadky: RiadokSofia[];
  cenaOd: number;
}

/** „Šedá (RAL 7031)“ → „seda“ */
const idFarby = (nazov: string) => slug(nazov.replace(/\s*\(.*\)/, ''));

/** Retro nemá vlastné obrázky tmavého duba a bielej; rovnomenné farby ukážu vzorku z typu Modern. */
function vzorkaFarby(typ: string, farba: string): ImageMetadata {
  const vzorka = vzorky[`../assets/sofia/vzorky/${typ}--${farba}.webp`] ?? vzorky[`../assets/sofia/vzorky/modern--${farba}.webp`];
  if (!vzorka) throw new Error(`SOFIA: chýba vzorka „${typ}--${farba}“ – spustite „node scripts/kroky/sofia.mjs“.`);
  return vzorka.default;
}

export const typySofia: TypSofia[] = udaje.typy.map((typ) => {
  const farby = typ.riadky.flatMap((riadok, i) =>
    riadok.farby.map((nazov): FarbaSofia => {
      const id = idFarby(nazov);
      const obrazok = dvere[`../assets/sofia/${typ.id}--${id}.webp`]?.default ?? null;
      if (!obrazok && !typ.detail) throw new Error(`SOFIA ${typ.nazov}: chýba obrázok farby „${nazov}“.`);
      return { id, nazov, obrazok, vzorka: vzorkaFarby(typ.id, id), riadok: i };
    }),
  );
  return {
    id: typ.id,
    nazov: typ.nazov,
    celyNazov: `${udaje.nazov} ${typ.nazov}`,
    stitok: typ.stitok,
    popis: typ.popis,
    detail: typ.detail ? { obrazok: dvere[`../assets/sofia/${typ.id}--detail.webp`]!.default, farba: typ.detail } : undefined,
    farby,
    riadky: typ.riadky.map((riadok) => ({ ...riadok, ceny: riadok.ceny.map(([zarubna, cena]) => ({ zarubna, cena })) })),
    cenaOd: Math.min(...typ.riadky.flatMap((riadok) => riadok.ceny.map(([, cena]) => cena))),
  };
});

export const sofia = {
  nazov: udaje.nazov,
  /** Cena „od“ na hlavnej stránke a v úvode – tak, ako ju určil majiteľ. */
  cenaOd: udaje.cenaOd,
  dph: udaje.dph,
  /** '2025-03-01' → '1. 3. 2025'. Keď majiteľ ceny zmenil, pôvodný dátum už neplatí a na webe nie je. */
  platnostCennika: zmenene ? '' : udaje.platnostCennika.split('-').map(Number).reverse().join('. '),
  prednosti: udaje.prednosti,
  vCene: udaje.vCene,
  parametre: udaje.parametre,
  montaz: udaje.montaz,
  /** Čo je v cene jednou vetou a farebné skupiny farieb – pre vyhľadávač /skladom/. */
  vyhladavac: udaje.vyhladavac as Omit<typeof udaje.vyhladavac, 'farebneSkupiny'> & { farebneSkupiny: Record<string, string[] | undefined> },
};

/** Dvere, ktoré sa striedajú na veľkom obrázku: typ, farba a najnižšia cena v tejto farbe. */
export const naHlavnej = udaje.naHlavnej.map((dvere) => {
  const typ = typySofia.find((t) => t.id === dvere.typ)!;
  const farba = typ.farby.find((f) => f.nazov === dvere.farba)!;
  return { typ, farba, obrazok: farba.obrazok!, cena: Math.min(...typ.riadky[farba.riadok]!.ceny.map((c) => c.cena)) };
});

/** Kam vedú odkazy na typy a ceny. */
export const STRANKA_SOFIA = 'bezpecnostne-dvere-sofia/';

/** Cenník a obrázky typov pre správu webu (sprava/dvere.json). */
export async function sofiaPreSpravu(): Promise<{ subor: SuborSofia; obrazky: Record<string, string> }> {
  const { nazov, cenaOd, typy, montaz } = povodnaSofia;
  const obrazky = await Promise.all(
    typySofia.map(async (typ) => [typ.id, (await getImage({ src: typ.farby[0]!.obrazok ?? typ.detail!.obrazok, width: 200, format: 'webp' })).src] as const),
  );
  return { subor: { nazov, cenaOd, typy, montaz }, obrazky: Object.fromEntries(obrazky) };
}
