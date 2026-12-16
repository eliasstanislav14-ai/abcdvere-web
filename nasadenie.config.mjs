/**
 * ADRESA WEBU – jediné miesto, kde sa prepína, na akej adrese web beží.
 *
 *   'github' = skúšobná adresa  https://eliasstanislav14-ai.github.io/abcdvere-web/
 *   'domena' = ostrá adresa     https://abcdvere.com/
 *
 * Prepnutie na ostrú doménu (až na konci, na pokyn Stanislava) – na poradí záleží:
 *   1. DNS záznamy vo Websupporte,
 *   2. doména v nastaveniach repozitára na GitHube (Settings → Pages → Custom domain);
 *      web sa nasadzuje cez Actions, preto GitHub súbor CNAME neberie do úvahy,
 *   3. v riadku nižšie zmeniť 'github' na 'domena' a nasadiť.
 * Čo treba upraviť mimo webu (Supabase, návod, telefón majiteľa), je v STAV.md.
 *
 * Skúšobné zostavenie pre doménu v počítači:  ABC_REZIM=domena npx astro build --outDir …
 */
export const REZIM = process.env.ABC_REZIM ?? 'domena';

const rezimy = {
  github: {
    site: 'https://eliasstanislav14-ai.github.io',
    base: '/abcdvere-web/',
    // Skúšobnú adresu nemajú vyhľadávače zobrazovať.
    indexovat: false,
  },
  domena: {
    site: 'https://abcdvere.com',
    base: '/',
    indexovat: true,
  },
};

export const nasadenie = rezimy[REZIM];
if (!nasadenie) throw new Error(`Neznámy režim adresy webu: ${REZIM}`);
