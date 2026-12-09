/**
 * ÚVODNÁ OBRAZOVKA – texty a štyri dvere (ZADANIE.md, kapitoly 3.4 a 5.1).
 */
import { firma } from './firma';
import { cielRezervacie } from './navigacia';
import type { NazovIkony } from '../lib/ikony';
import { stavShowroomu } from '../lib/showroom';

export type Dekor = 'zlty-lak' | 'dub-wotan' | 'kasmir' | 'colum-tmavy';

export interface DvereUvodu {
  /** Celý názov – čítajú ho čítačky obrazovky a vyhľadávače. */
  nazov: string;
  /** Jedno krátke slovo veľkým písmom pod nálepkou. */
  slovo: string;
  /**
   * Malý dovetok pod slovom, rozdelený na dve časti. Na úzkych dverách
   * (telefón) je každá časť na vlastnom riadku, na širokých sú vedľa seba.
   */
  dovetok: [string, string];
  /** Obrázok v okrúhlej nálepke (sada je v src/lib/ikony.ts). */
  ikona: NazovIkony;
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
    {
      nazov: 'Rezervovať návštevu showroomu',
      slovo: 'Rezervácia',
      dovetok: ['návštevy', 'showroomu'],
      ikona: 'kalendar',
      dekor: 'zlty-lak',
      ciel: cielRezervacie,
    },
    {
      nazov: 'Najpredávanejšie modely skladom',
      slovo: 'Skladom',
      dovetok: ['dvere', 'do 7 dní'],
      ikona: 'balik',
      dekor: 'dub-wotan',
      ciel: 'skladom/?dostupnost=skladom',
    },
    {
      nazov: 'Katalógy na stiahnutie',
      slovo: 'Katalógy',
      dovetok: ['a letáky na', 'stiahnutie'],
      ikona: 'kniha',
      dekor: 'kasmir',
      ciel: 'katalogy/',
    },
    {
      nazov: 'Produkty a služby',
      slovo: 'Sortiment',
      dovetok: ['produkty', 'a služby'],
      ikona: 'dvere',
      dekor: 'colum-tmavy',
      ciel: '#sortiment',
    },
  ] satisfies DvereUvodu[],
};

/**
 * Riadok o showroome pred presťahovaním a po ňom. Či je v ňom zmienka o parkovaní,
 * určuje prepínač `parkovanieZdarma` pri danej adrese. Ktorý z dvoch riadkov sa
 * ukáže, rozhoduje dátum sťahovania (pri zostavení aj v prehliadači).
 */
export function riadkyOShowroome(teraz: Date = new Date()) {
  const { prestahovane } = stavShowroomu(teraz, firma);
  const text = (parkovanie: boolean) => (parkovanie ? uvod.riadok.sParkovanim : uvod.riadok.bezParkovania);
  return [
    { plati: 'pred', text: text(firma.adresa.sucasna.parkovanieZdarma), skryty: prestahovane },
    { plati: 'po', text: text(firma.adresa.nova.parkovanieZdarma), skryty: !prestahovane },
  ];
}