/**
 * ÚVODNÁ OBRAZOVKA – texty a štyri dvere (ZADANIE.md, kapitoly 3.4 a 5.1).
 */
import { cielRezervacie } from './navigacia';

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
  riadok: 'Showroom na Čapajevovej v Prešove, parkovanie zdarma priamo pri predajni.',

  dvere: [
    { text: 'Rezervovať návštevu showroomu', dekor: 'zlty-lak', ciel: cielRezervacie },
    { text: 'Najpredávanejšie modely skladom', dekor: 'dub-wotan', ciel: '#skladom' },
    { text: 'Katalógy na stiahnutie', dekor: 'kasmir', ciel: '#katalogy' },
    { text: 'Produkty a služby', dekor: 'colum-tmavy', ciel: '#sortiment' },
  ] satisfies DvereUvodu[],
};
