/**
 * STAVEBNICA OBRAZOVIEK SPRÁVY
 *
 * Všetko, čo napísal zákazník (meno, poznámka…), sa do stránky vkladá výhradne ako
 * obyčajný text – nikdy ako kód. Preto tu nie je nič, čo by vkladalo HTML.
 */
import { h, type Dieta } from '../lib/dom';

export { h, type Dieta };
type Vlastnosti = Record<string, unknown>;

const TVARY = {
  dnes: 'M3 11l9-7 9 7M5 10v10h14V10',
  rezervacie: 'M4 5h16v15H4zM4 10h16M9 3v4M15 3v4',
  dopyty: 'M4 5h16v11H8l-4 4z',
  hodiny: 'M12 3.5a8.5 8.5 0 100 17 8.5 8.5 0 000-17zM12 7v5l3 2',
  web: 'M3 5h18v14H3zM3 9.5h18M6 7.2h.01M8.6 7.2h.01',
  telefon: 'M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a1 1 0 01-1 1A16 16 0 014 5a1 1 0 011-1z',
  mail: 'M3 5h18v14H3zM3 6l9 7 9-7',
  spat: 'M15 5l-7 7 7 7',
  dalej: 'M9 5l7 7-7 7',
  plocha: 'M7 3h10v18H7zM12 8v7M8.5 11.5h7',
  zvonec: 'M6 16V11a6 6 0 0112 0v5l1.5 2h-15zM10 21h4',
} as const;
export type NazovIkony = keyof typeof TVARY;

const SVG = 'http://www.w3.org/2000/svg';
export function ikona(nazov: NazovIkony): SVGElement {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'ikona');
  svg.setAttribute('aria-hidden', 'true');
  const ciara = document.createElementNS(SVG, 'path');
  ciara.setAttribute('d', TVARY[nazov]);
  svg.append(ciara);
  return svg;
}

/** Krátke hlásenie dole na obrazovke („Uložené“). */
export function hlas(text: string, chyba = false) {
  const okno = document.querySelector<HTMLElement>('[data-hlasenie]');
  if (!okno) return;
  okno.textContent = '';
  okno.toggleAttribute('data-chyba', chyba);
  okno.hidden = false;
  // Zmena obsahu o chvíľu neskôr – čítačky obrazovky ju vtedy spoľahlivo prečítajú.
  window.setTimeout(() => (okno.textContent = text), 30);
  window.clearTimeout(Number(okno.dataset.casovac));
  okno.dataset.casovac = String(window.setTimeout(() => (okno.hidden = true), chyba ? 9000 : 4000));
}

interface Otazka {
  nadpis: string;
  text?: Dieta;
  ano: string;
  nie?: string;
  /** Nevratná vec – červené tlačidlo. */
  nebezpecne?: boolean;
}

/** Opýta sa v okne a vráti, či človek súhlasil. */
export function opytajSa({ nadpis, text, ano, nie = 'Nechať tak', nebezpecne = false }: Otazka): Promise<boolean> {
  return new Promise((hotovo) => {
    const okno = h(
      'dialog',
      { class: 'dialog', 'aria-labelledby': 'dialog-nadpis' },
      h('h2', { id: 'dialog-nadpis' }, nadpis),
      text && h('div', { class: 'dialog__text' }, text),
      h('button', { type: 'button', class: `tlacidlo ${nebezpecne ? 'tlacidlo--cervene' : 'tlacidlo--zlte'}`, onclick: () => okno.close('ano') }, ano),
      // Prvé na rade pri ovládaní klávesnicou je tlačidlo, ktoré nič nepokazí.
      h('button', { type: 'button', class: 'tlacidlo tlacidlo--tiche', autofocus: true, onclick: () => okno.close() }, nie),
    );
    okno.addEventListener('close', () => {
      okno.remove();
      hotovo(okno.returnValue === 'ano');
    });
    document.body.append(okno);
    okno.showModal();
  });
}

// --- Časti formulárov ------------------------------------------------------------------

let poradie = 0;

/** Popisok + políčko. Políčko dostane číslo, aby ho popisok našiel. */
export function pole(popis: Dieta, policko: HTMLElement, poznamka?: string): HTMLElement {
  policko.id ||= `pole-${++poradie}`;
  return h('div', { class: 'pole' }, h('label', { for: policko.id }, popis, poznamka && h('span', { class: 'male' }, ` (${poznamka})`)), policko);
}

/** Vedľa seba stojace voľby, z ktorých platí jedna. */
export function prepinac(
  popis: string,
  nazov: string,
  moznosti: readonly (readonly [hodnota: string, text: string])[],
  zvolene: string,
  priZmene: (hodnota: string) => void,
): HTMLElement {
  return h(
    'fieldset',
    { class: 'pole prepinac' },
    h('legend', null, popis),
    h(
      'div',
      { class: 'prepinac__volby' },
      moznosti.map(([hodnota, text]) =>
        h(
          'label',
          null,
          h('input', { type: 'radio', name: nazov, value: hodnota, checked: hodnota === zvolene, onchange: () => priZmene(hodnota) }),
          h('span', null, text),
        ),
      ),
    ),
  );
}

export const vyber = (moznosti: readonly (readonly [hodnota: string, text: string])[], zvolene: string, vlastnosti: Vlastnosti = {}) =>
  h('select', vlastnosti, moznosti.map(([hodnota, text]) => h('option', { value: hodnota, selected: hodnota === zvolene }, text)));

/** Vypínač zapnuté/vypnuté. `nazov` = id prvku, ktorý hovorí, čo sa zapína. */
export const spinac = (id: string, nazov: string, zapnute: boolean, priTuknuti: (udalost: Event) => void) =>
  h('button', { id, type: 'button', class: 'spinac', role: 'switch', 'aria-checked': String(zapnute), 'aria-labelledby': nazov, onclick: priTuknuti });

/** Tlačidlo, ktorým sa formulár odoslal – počas ukladania sa vypne. */
export const tlacidloFormulara = (udalost: Event) => (udalost as SubmitEvent).submitter as HTMLButtonElement | null;

/** '9:00' → '09:00', ako to chce políčko s časom. */
export const nacas = (cas: string) => cas.padStart(5, '0');

/** Odkaz na zavolanie – do adresy sa dostanú len číslice a plus. */
export const odkazTel = (telefon: string) => `tel:${telefon.replace(/[^\d+]/g, '')}`;
export const odkazMail = (email: string) => `mailto:${encodeURIComponent(email).replaceAll('%40', '@')}`;
