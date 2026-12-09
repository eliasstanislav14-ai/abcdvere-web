/**
 * NASTAVENIA PRE ZOSTAVENIE – údaje z firma.ts a recenzie.json na jednom mieste.
 *
 * Kontrolné skripty si môžu pri skúšobnom zostavení podstrčiť iné hodnoty
 * (premenná prostredia ABC_SKUSKA = text JSON s náhradnými hodnotami), aby sa dal overiť
 * kalendár, hodnotenie či výnimky bez skutočných účtov majiteľa. Na ostrom
 * webe sa táto premenná nikdy nenastavuje – platí len firma.ts a recenzie.json.
 *
 * Používa sa len pri zostavení (nie v prehliadači).
 */
import { firma } from '../data/firma';
import recenzieSubor from '../data/recenzie.json';
import { adresaCsv } from './vynimky';

export interface Recenzia {
  meno: string;
  hviezdicky: number;
  text: string;
  datum: string;
}

export interface Hodnotenie {
  /** Priemer hviezdičiek, napr. 4.6. null = zatiaľ nevyplnené. */
  hodnotenie: number | null;
  pocet: number | null;
  /** 'RRRR-MM-DD' */
  stavK: string;
  recenzie: Recenzia[];
}

interface Skuska {
  rezervaciaUrl?: string;
  formularKluc?: string;
  vynimkyCsvUrl?: string;
  hodnotenie?: Hodnotenie;
}

const prostredie = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
const skuska: Skuska = prostredie.ABC_SKUSKA ? (JSON.parse(prostredie.ABC_SKUSKA) as Skuska) : {};

/** Odkaz na rezerváciu (prázdny = náhradný stav s telefónom a „Zavolajte mi späť“). */
export const rezervaciaUrl: string = skuska.rezervaciaUrl ?? firma.odkazy.rezervaciaUrl;

/** Kľúč služby formulárov pre „Zavolajte mi späť“ (prázdny = skúšobný režim). */
export const formularKluc: string = skuska.formularKluc ?? firma.formular.kluc;

/** Adresa CSV s výnimkami z otváracích hodín (prázdna = vypnuté). */
export const vynimkyCsv: string = (() => {
  const odkaz = skuska.vynimkyCsvUrl ?? firma.vynimkyCsvUrl;
  return odkaz ? adresaCsv(odkaz) : '';
})();

/** Hodnotenie z Google a texty recenzií. */
export const hodnotenie: Hodnotenie = skuska.hodnotenie ?? {
  hodnotenie: recenzieSubor.hodnotenie,
  pocet: recenzieSubor.pocet,
  stavK: recenzieSubor.stavK,
  recenzie: recenzieSubor.recenzie as Recenzia[],
};
