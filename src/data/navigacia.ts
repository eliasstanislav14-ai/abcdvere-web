/**
 * MENU V HLAVIČKE – najviac 5 položiek (ZADANIE.md, kapitola 4).
 * Vedľa menu je vždy telefón a tlačidlo Rezervovať.
 *
 * `ciel` je miesto na hlavnej stránke (#…) alebo adresa podstránky (napr. 'katalogy/').
 */
export interface PolozkaMenu {
  text: string;
  ciel: string;
}

export const hlavneMenu: PolozkaMenu[] = [
  { text: 'Dvere skladom', ciel: 'skladom/' },
  { text: 'Sortiment', ciel: '#sortiment' },
  { text: 'Realizácie', ciel: '#realizacie' },
  { text: 'Katalógy', ciel: 'katalogy/' },
  { text: 'Kontakt', ciel: '#kontakt' },
];

/** Kam vedie tlačidlo Rezervovať. */
export const cielRezervacie = '#rezervacia';
