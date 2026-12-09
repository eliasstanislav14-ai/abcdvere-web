/**
 * MENU V HLAVIČKE – najviac 5 položiek (ZADANIE.md, kapitola 4).
 * Vedľa menu je vždy telefón a tlačidlo Rezervovať.
 *
 * `ciel` je miesto na hlavnej stránke (#…) alebo adresa podstránky (napr. 'katalogy/').
 * Sekcie hlavnej stránky pribudnú v etape 2, podstránky /skladom/ a /katalogy/
 * v etape 3 – potom sa tu ciele „Dvere skladom“ a „Katalógy“ prepnú na podstránky.
 */
export interface PolozkaMenu {
  text: string;
  ciel: string;
}

export const hlavneMenu: PolozkaMenu[] = [
  { text: 'Dvere skladom', ciel: '#skladom' },
  { text: 'Sortiment', ciel: '#sortiment' },
  { text: 'Realizácie', ciel: '#realizacie' },
  { text: 'Katalógy', ciel: '#katalogy' },
  { text: 'Kontakt', ciel: '#kontakt' },
];

/** Kam vedie tlačidlo Rezervovať. */
export const cielRezervacie = '#rezervacia';
