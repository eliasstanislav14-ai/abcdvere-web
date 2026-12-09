/**
 * ADRESA WEBU – jediné miesto, kde sa prepína, na akej adrese web beží.
 *
 *   'github' = skúšobná adresa  https://eliasstanislav14-ai.github.io/abcdvere-web/
 *   'domena' = ostrá adresa     https://abcdvere.com/
 *
 * Prepnutie na ostrú doménu (až na konci, po schválení majiteľom):
 * v riadku nižšie zmeniť 'github' na 'domena'. Nič iné netreba meniť.
 */
export const REZIM = 'github';

const rezimy = {
  github: {
    site: 'https://eliasstanislav14-ai.github.io',
    base: '/abcdvere-web/',
    // Súbor CNAME sa vytvára len pre vlastnú doménu.
    domena: null,
    // Skúšobnú adresu nemajú vyhľadávače zobrazovať.
    indexovat: false,
  },
  domena: {
    site: 'https://abcdvere.com',
    base: '/',
    domena: 'abcdvere.com',
    indexovat: true,
  },
};

export const nasadenie = rezimy[REZIM];
