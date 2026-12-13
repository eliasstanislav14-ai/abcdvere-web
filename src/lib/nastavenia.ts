/**
 * NASTAVENIA PRE ZOSTAVENIE – údaje z firma.ts a recenzie.json na jednom mieste.
 *
 * Kontrolné skripty si môžu pri skúšobnom zostavení podstrčiť iné hodnoty
 * (premenná prostredia ABC_SKUSKA = text JSON s náhradnými hodnotami), aby sa dal overiť
 * rezervácia, formulár či hodnotenie bez skutočných údajov majiteľa. Na ostrom
 * webe sa táto premenná nikdy nenastavuje – platí len firma.ts a recenzie.json.
 *
 * Používa sa len pri zostavení (nie v prehliadači).
 */
import { firma } from '../data/firma';
import recenzieSubor from '../data/recenzie.json';
import type { ZverejneneCeny } from './zverejnene-ceny';

export interface Recenzia {
  meno: string;
  hviezdicky: number;
  text: string;
  /** Dátum sa na webe neukazuje (Google ho uvádza len ako „pred rokom“). */
  datum?: string;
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
  zazemie?: { adresa: string; verejnyKluc: string };
  hodnotenie?: Hodnotenie;
  /** Úpravy cien namiesto tých z databázy. */
  ceny?: ZverejneneCeny;
}

const prostredie = (globalThis as unknown as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
const skuska: Skuska = prostredie.ABC_SKUSKA ? (JSON.parse(prostredie.ABC_SKUSKA) as Skuska) : {};

/** Adresa a verejný kľúč zázemia (prázdne = zázemie ešte neexistuje). */
export const zazemie: { adresa: string; verejnyKluc: string } = skuska.zazemie ?? firma.zazemie;
export const jeZazemie = zazemie.adresa !== '' && zazemie.verejnyKluc !== '';

/** Len pri skúšobnom zostavení: ceny, ako keby ich zverejnil majiteľ. */
export const skusobneCeny = skuska.ceny;

/** Hodnotenie z Google a texty recenzií. */
export const hodnotenie: Hodnotenie = skuska.hodnotenie ?? {
  hodnotenie: recenzieSubor.hodnotenie,
  pocet: recenzieSubor.pocet,
  stavK: recenzieSubor.stavK,
  recenzie: recenzieSubor.recenzie as Recenzia[],
};
