/**
 * ADRESY STARÉHO WEBU abcdvere.com a kam z nich človek príde (schválil Stanislav 15. 12. 2026).
 *
 * GitHub Pages nevie presmerovať na serveri, preto má každá stará adresa malú stránku, ktorá hneď
 * pokračuje ďalej (src/pages/[stara]/index.astro). Google ju berie ako trvalé presmerovanie.
 * Keď na starej adrese vznikne nová stránka, treba ju odtiaľto vymazať – inak sa web nezostaví.
 *
 * Adresy /, /katalogy a /ochrana-osobnych-udajov ostali rovnaké.
 */
const ciele: Record<string, string[]> = {
  'skladom/': [
    'interierove-dvere',
    'interierove-dvere-so-zarubnou',
    'dvere',
    'dvere-1',
    'abc-dvere-1',
    'kategorie',
    'worldwide-shipping-1',
    'worldwide-shipping-2',
    'worldwide-shipping-3',
    'worldwide-shipping-4',
  ],
  'bezpecnostne-dvere-sofia/': ['bezpecnostne-dvere'],
  '#sortiment': [
    'posuvne-interierove-dvere',
    'atypicke-dvere',
    'podlahy',
    'podlahy-1',
    'laminatove-podlahy',
    'kompozitne-podlahy',
    'doplnky',
  ],
  'katalogy/#skupina-vchodove-a-okna': ['okna', 'okna-plastove'],
  'realizacie/': ['referencie', 'prva-referencia', 'druha-referencia', 'tretia-referencia'],
  '#spolupraca': ['odborna-montaz'],
  '#kontakt': ['kontakt', 'reklamacie', 'vseobecne-obchodne-podmienky', 'odstupenie-od-zmluvy-a-reklamacia'],
  '#showroom': ['o-nas', 'o-nas-1'],
  '': ['domov', 'informacne-sekcie', 'sponzori', 'kosik', 'oblubene', 'profil'],
};

export const presmerovania = Object.entries(ciele).flatMap(([ciel, stare]) => stare.map((stara) => ({ stara, ciel })));
