/**
 * KARTA MODELU na hlavnej stránke – údaje, ktoré si skript karty berie pri prepnutí typu
 * (ModelKarta.astro). Texty aj ceny sú hotové, skript nič nepočíta.
 */
export interface ObrazokKarty {
  src: string;
  srcset: string;
  sirka: number;
  vyska: number;
  /** Pohľad na pootvorené krídlo má iný tvar ako krídlo. */
  pohlad: 'ano' | 'nie';
}

/** Dekor; prázdne `src` = v tomto dekore dvere odfotené nemáme. */
export interface DekorKarty extends ObrazokKarty {
  id: string;
  nazov: string;
  /** „340 €“ */
  cena: string;
  detail: string;
  povrch: string;
  novinka: 'ano' | 'nie';
  vzorka: string;
}

export interface TypKarty {
  id: string;
  nazov: string;
  /** „Erkado · vyšší rad skladom“ */
  popisok: string;
  /** „Skladom, 7 až 10 pracovných dní“ */
  lehota: string;
  skladom: boolean;
  vCene: string;
  sirky: string;
  poznamka: string;
  /** Veta pod cenou: šírky, dodanie a poznámka. */
  doplnok: string;
  /** Obrázok, s ktorým sa typ ukáže, a dekor na ňom (prázdny = katalóg ho neuvádza). */
  obrazok: ObrazokKarty | null;
  naObrazku: string;
  dekory: DekorKarty[];
}
