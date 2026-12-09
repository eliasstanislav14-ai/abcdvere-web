/**
 * Zloží adresu stránky alebo súboru tak, aby fungovala na skúšobnej adrese
 * (…github.io/abcdvere-web/) aj na ostrej doméne (abcdvere.com/).
 *
 * Príklad: cesta('skladom/') → '/abcdvere-web/skladom/'
 */
export function cesta(ciel = ''): string {
  const zaklad = import.meta.env.BASE_URL.replace(/\/?$/, '/');
  return zaklad + ciel.replace(/^\//, '');
}
