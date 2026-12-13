/**
 * MODELY DVERÍ – načítanie dátového súboru src/data/dvere.json a obrázkov krídel.
 *
 * Ceny, dekory a texty sa menia v dvere.json; k nim sa pridajú úpravy, ktoré majiteľ
 * zverejnil v správe webu (zverejnene-ceny.ts). Obrázky krídel a vzorky dekorov
 * vyrába skript scripts/priprav-podklady.mjs do src/assets/modely a src/assets/vzorky
 * (názov súboru = model--dekor.webp).
 */
import type { ImageMetadata } from 'astro';
import udaje from '../data/dvere.json';
import { rozbal, slug, type ModelDveri, type Subor } from './dvere-rozbal';
import { uprav } from './upravy';
import { zverejneneCeny } from './zverejnene-ceny';

const { subor: upraveny, neplatne } = uprav(udaje as unknown as Subor, zverejneneCeny.upravy);
for (const kluc of neplatne) console.warn(`Úprava ceny „${kluc}“ sa nepoužila – v dvere.json je medzitým iná ponuka.`);

/** Dáta o dverách vrátane úprav majiteľa – z tohto sa zostavuje celý web. */
export const subor: Subor = upraveny;

const kridla = import.meta.glob<{ default: ImageMetadata }>('../assets/modely/*.webp', { eager: true });

/** Všetky modely z letákov a z Akciového katalógu (pre vyhľadávač /skladom/). */
export const vsetkyModely: ModelDveri[] = rozbal(subor);
export const farebneSkupiny = subor.farebneSkupiny;
export const vydanieKatalogu: string = subor.vydanieKatalogu;

export interface Dekor {
  id: string;
  nazov: string;
  /** Cena setu alebo kompletu v € s DPH. */
  cena: number;
  /** Cena kompletu so zárubňou pre hrubší múr (len skladové dvere). */
  cenaHrubyMur?: number;
  /** Cena samotného krídla. */
  kridlo?: number;
  novinka?: boolean;
  /** Katalóg Erkado pri dekore uvádza povrch AntiFinger (s. 4, poznámka 1). */
  bezOdtlackov?: boolean;
}

/** Model tak, ako ho potrebuje hlavná stránka: len ponuka skladom, jeden riadok na dekor. */
export interface Model {
  id: string;
  nazov: string;
  znacka: string;
  rad: string;
  zdroj: string;
  /** 'velky' = jeden z troch najpredávanejších, 'maly' = ďalšie modely na hlavnej stránke. */
  naHlavnej: 'velky' | 'maly';
  vCene: string;
  sirky: string;
  mur: string;
  murHruby?: string;
  dodanie?: string;
  poznamka: string;
  dekory: Dekor[];
}

/**
 * Modely na hlavnej stránke v poradí z dátového súboru (kapitola 5.2 zadania).
 * Pri každom dekore platí prvá (základná) ponuka skladom; príplatkové vyhotovenia
 * (plná doska, bezfalcové) ukazuje až vyhľadávač.
 */
const modelyHlavnej: Model[] = subor.hlavnaStranka.map((polozka) => {
  const model = vsetkyModely.find((m) => m.id === slug(polozka.model))!;
  const skladom = model.ponuky.filter((ponuka) => ponuka.dostupnost === 'skladom');
  const zakladna = skladom[0];
  const dekory: Dekor[] = [];
  for (const ponuka of skladom) {
    for (const dekor of ponuka.dekory) {
      if (dekory.some((d) => d.id === dekor.id)) continue;
      // Z objednávky na sklad presunul ponuku majiteľ – ukážu sa len dekory, ku ktorým máme obrázok dverí.
      if (ponuka.presunuta && !kridla[`../assets/modely/${model.id}--${dekor.id}.webp`]) continue;
      dekory.push({
        id: dekor.id,
        nazov: dekor.nazov,
        cena: ponuka.ceny[0].cena,
        cenaHrubyMur: ponuka.ceny[1]?.cena,
        kridlo: ponuka.kridlo,
        novinka: ponuka.stitok === 'Novinka',
        bezOdtlackov: dekor.bezOdtlackov,
      });
    }
  }
  const viacMurov = zakladna.ceny.length > 1;
  return {
    id: model.id,
    nazov: model.nazov,
    znacka: model.znacka,
    rad: polozka.rad,
    zdroj: [...new Set(skladom.map((ponuka) => ponuka.zdroj))].join('; '),
    naHlavnej: polozka.velkost,
    vCene: viacMurov ? `${zakladna.vCene} pre múr ${zakladna.ceny[0].mur}` : zakladna.vCene,
    sirky: zakladna.sirky ?? '',
    mur: zakladna.ceny[0].mur,
    murHruby: zakladna.ceny[1]?.mur,
    dodanie: zakladna.dodanie,
    poznamka: polozka.poznamka,
    dekory,
  };
});
/** Model, ku ktorému po úpravách neostal dekor s obrázkom, sa na hlavnej stránke vynechá. */
export const modely = modelyHlavnej.filter((model) => model.dekory.length > 0);

export const vetaPodCenami: string = subor.vetaPodCenami;

/** „Skladom, do 7 pracovných dní“ – ten istý text ako na páse karty vo vyhľadávači. */
export const textSkladom = (dodanie?: string): string => (dodanie && subor.lehoty.skladom[dodanie]?.dlhy) || 'Skladom';

/** Kedy sa ceny naposledy zmenili: v dátovom súbore alebo v správe webu. */
const denZverejnenia = zverejneneCeny.kedy ? new Intl.DateTimeFormat('sv', { timeZone: 'Europe/Bratislava' }).format(new Date(zverejneneCeny.kedy)) : '';

/** '2026-12-09' → '9. 12. 2026' */
export const cenyAktualizovane: string = (denZverejnenia > subor.aktualizovane ? denZverejnenia : subor.aktualizovane)
  .split('-')
  .map(Number)
  .reverse()
  .join('. ');

const vzorky = import.meta.glob<{ default: ImageMetadata }>('../assets/vzorky/*.webp', { eager: true });

function najdi(zoznam: Record<string, { default: ImageMetadata }>, priecinok: string, model: string, dekor: string) {
  const obrazok = zoznam[`../assets/${priecinok}/${model}--${dekor}.webp`];
  if (!obrazok) {
    throw new Error(`Chýba obrázok ${priecinok}/${model}--${dekor}.webp – spustite „npm run priprav-podklady“.`);
  }
  return obrazok.default;
}

export const obrazokKridla = (model: string, dekor: string) => najdi(kridla, 'modely', model, dekor);
export const obrazokVzorky = (model: string, dekor: string) => najdi(vzorky, 'vzorky', model, dekor);

/** 245 → '245 €' (s pevnou medzerou). */
export const cenaText = (cena: number) => `${cena} €`;

/** Doplnkové ceny pri dekore: hrubší múr a samotné krídlo. */
export function detailCeny(model: Model, dekor: Dekor): string {
  const casti: string[] = [];
  if (dekor.cenaHrubyMur && model.murHruby) casti.push(`múr ${model.murHruby}: ${cenaText(dekor.cenaHrubyMur)}`);
  if (dekor.kridlo) casti.push(`samotné krídlo: ${cenaText(dekor.kridlo)}`);
  const text = casti.join(' · ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}
