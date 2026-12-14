/**
 * ZVEREJNENÉ ÚPRAVY – ceny, katalógy a letáky, ktoré majiteľ zverejnil v správe webu.
 *
 * Z databázy ich načíta scripts/zo-spravy.mjs pred zostavením webu. Keď databáza neodpovie,
 * zostavenie sa zastaví a na internete ostane starý web.
 */
import { zverejnene } from 'virtual:zo-spravy';
import type { Upravy } from './upravy';

export interface ZverejneneCeny {
  /** Číslo zverejnenia, 0 = majiteľ ešte nič nezmenil. */
  cislo: number;
  kedy: string | null;
  upravy: Upravy;
}

export const zverejneneCeny: ZverejneneCeny = zverejnene;
