/**
 * MODELY DVERÍ – načítanie dátového súboru src/data/dvere.json a obrázkov krídel.
 *
 * Ceny, dekory a texty sa menia len v dvere.json. Obrázky krídel a vzorky dekorov
 * vyrába skript scripts/priprav-podklady.mjs do src/assets/modely a src/assets/vzorky
 * (názov súboru = model--dekor.webp).
 */
import type { ImageMetadata } from 'astro';
import udaje from '../data/dvere.json';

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

export interface Model {
  id: string;
  nazov: string;
  znacka: string;
  rad: string;
  zdroj: string;
  /** 'velky' = jeden z troch najpredávanejších, 'maly' = ďalšie modely na hlavnej stránke. */
  naHlavnej: 'velky' | 'maly' | '';
  vCene: string;
  sirky: string;
  mur: string;
  murHruby?: string;
  dodanie?: string;
  poznamka: string;
  dekory: Dekor[];
}

export const modely = udaje.modely as Model[];
export const vetaPodCenami: string = udaje.vetaPodCenami;

/** '2026-12-09' → '9. 12. 2026' */
export const cenyAktualizovane: string = udaje.aktualizovane
  .split('-')
  .map(Number)
  .reverse()
  .join('. ');

const kridla = import.meta.glob<{ default: ImageMetadata }>('../assets/modely/*.webp', { eager: true });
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
export const cenaText = (cena: number) => `${cena} €`;

/** Doplnkové ceny pri dekore: hrubší múr a samotné krídlo. */
export function detailCeny(model: Model, dekor: Dekor): string {
  const casti: string[] = [];
  if (dekor.cenaHrubyMur && model.murHruby) casti.push(`múr ${model.murHruby}: ${cenaText(dekor.cenaHrubyMur)}`);
  if (dekor.kridlo) casti.push(`samotné krídlo: ${cenaText(dekor.kridlo)}`);
  const text = casti.join(' · ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}
