/**
 * ÚVODNÁ OBRAZOVKA – texty a štyri dvere (ZADANIE.md, kapitoly 3.4 a 5.1).
 */
import { firma } from './firma';
import { cielRezervacie } from './navigacia';
import { stavShowroomu } from '../lib/showroom';

export type Dekor = 'zlty-lak' | 'dub-wotan' | 'kasmir' | 'colum-tmavy';

export interface DvereUvodu {
  /** Nápis zvislo na krídle – hovorí, čo sa po kliknutí stane. */
  text: string;
  dekor: Dekor;
  /** Miesto na hlavnej stránke (#…) alebo adresa podstránky. */
  ciel: string;
}

export const uvod = {
  nadpis: {
    prvaVeta: 'Interiérové dvere v Prešove.',
    /** Druhá veta je podfarbená žltým zvýrazňovačom. */
    zvyraznene: 'Skladom do 7 pracovných dní.',
  },
  podnadpis: 'Dvere, zárubňa a kľučka v jednej cene. So zameraním a montážou.',
  /**
   * Riadok o showroome. Ktorá veta sa ukáže, určuje prepínač `parkovanieZdarma`
   * pri práve platnej adrese v src/data/firma.ts.
   */
  riadok: {
    sParkovanim: 'Showroom na Čapajevovej v Prešove, parkovanie zdarma priamo pri predajni.',
    bezParkovania: 'Showroom na Čapajevovej v Prešove.',
  },

  dvere: [
    { text: 'Rezervovať návštevu showroomu', dekor: 'zlty-lak', ciel: cielRezervacie },
    { text: 'Najpredávanejšie modely skladom', dekor: 'dub-wotan', ciel: '#skladom' },
    { text: 'Katalógy na stiahnutie', dekor: 'kasmir', ciel: '#katalogy' },
    { text: 'Produkty a služby', dekor: 'colum-tmavy', ciel: '#sortiment' },
  ] satisfies DvereUvodu[],
};

/** Riadok o showroome podľa toho, či pri práve platnej adrese smieme písať o parkovaní. */
export function riadokOShowroome(teraz: Date = new Date()): string {
  const { adresa } = stavShowroomu(teraz, firma);
  return adresa.parkovanieZdarma ? uvod.riadok.sParkovanim : uvod.riadok.bezParkovania;
}
