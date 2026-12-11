/**
 * TVORBA PRVKOV STRÁNKY V PREHLIADAČI (zoznam dopytu, správa webu).
 *
 * Všetko, čo napísal človek (meno, poznámka…), sa vkladá výhradne ako obyčajný
 * text – nikdy ako kód.
 */
export type Dieta = Node | string | number | null | undefined | false | Dieta[];
type Vlastnosti = Record<string, unknown>;

function vloz(rodic: Node, dieta: Dieta) {
  if (dieta === null || dieta === undefined || dieta === false) return;
  if (Array.isArray(dieta)) for (const d of dieta) vloz(rodic, d);
  else rodic.appendChild(dieta instanceof Node ? dieta : document.createTextNode(String(dieta)));
}

/** h('p', { class: 'male' }, 'text') – vytvorí prvok. Vlastnosti „on…“ sú reakcie na udalosti. */
export function h<K extends keyof HTMLElementTagNameMap>(znacka: K, vlastnosti: Vlastnosti | null, ...deti: Dieta[]): HTMLElementTagNameMap[K] {
  const prvok = document.createElement(znacka);
  for (const [kluc, hodnota] of Object.entries(vlastnosti ?? {})) {
    if (hodnota === null || hodnota === undefined || hodnota === false) continue;
    if (kluc.startsWith('on') && typeof hodnota === 'function') prvok.addEventListener(kluc.slice(2), hodnota as EventListener);
    else prvok.setAttribute(kluc, hodnota === true ? '' : String(hodnota));
  }
  vloz(prvok, deti);
  return prvok;
}
