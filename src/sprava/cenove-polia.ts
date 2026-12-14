/**
 * POLÍČKA S CENAMI – spoločné pre úpravu dverí (ceny.ts) aj cenník SOFIA (sofia.ts).
 *
 * Zle napísaná cena sa neuloží a na cenu, ktorá vyzerá ako preklep, sa správa opýta.
 */
import { citajCenu, euro, type Otazka } from '../lib/zmeny-cien';
import { sklonuj } from './data';
import { h } from './dom';

export interface CenyVoFormulari {
  kluc: string;
  /** Ceny, ktoré sú na webe teraz. */
  dnes: Record<string, number>;
  /** Ceny vo formulári; zapisujú sa sem, čo je v políčku napísané správne. */
  ceny: Record<string, number>;
}

export function cenovePolia({ otazky, priZmene, uloz }: { otazky: (kluc: string) => Map<string, Otazka>; priZmene: () => void; uloz: () => void }) {
  const polia: { polozka: CenyVoFormulari; ktora: string; vstup: HTMLInputElement; oznam: HTMLElement }[] = [];
  /** Otázky, na ktoré majiteľ odpovedal „áno“. */
  const potvrdene = new Set<string>();
  /** Po prvom neúspešnom uložení sa políčka kontrolujú už pri písaní. */
  let kontrolujHned = false;
  const suhrn = h('div', { class: 'varovanie varovanie--cervene', role: 'alert', hidden: true });

  function precitaj(): void {
    for (const { polozka, ktora, vstup } of polia) {
      const cena = citajCenu(vstup.value);
      if (typeof cena === 'number') polozka.ceny[ktora] = cena;
    }
  }

  /** Ukáže pri políčkach chyby a otázky, hore ich počet. Vráti prvé políčko, na ktoré sa treba pozrieť. */
  function skontroluj(): HTMLInputElement | null {
    precitaj();
    let [chyb, otazok] = [0, 0];
    let prve: HTMLInputElement | null = null;
    for (const { polozka, ktora, vstup, oznam } of polia) {
      const cena = citajCenu(vstup.value);
      const chyba = typeof cena === 'string' ? cena : '';
      const otazka = chyba ? undefined : otazky(polozka.kluc).get(ktora);
      const id = `${polozka.kluc}/${ktora}/${otazka?.text}`;
      const opytajSa = otazka && !potvrdene.has(id) ? otazka : null;
      if (chyba) vstup.setAttribute('aria-invalid', 'true');
      else vstup.removeAttribute('aria-invalid');
      if (chyba) chyb += 1;
      if (opytajSa) otazok += 1;
      if (chyba || opytajSa) prve ??= vstup;
      const potvrd = () => {
        potvrdene.add(id);
        const dalsie = skontroluj();
        // Posledná otázka je zodpovedaná – dokončí sa uloženie, ktoré majiteľ už chcel.
        if (dalsie) dalsie.focus();
        else uloz();
      };
      oznam.replaceChildren(
        ...(chyba
          ? [h('p', { class: 'chyba' }, chyba)]
          : opytajSa
            ? [h('div', { class: 'varovanie' }, h('p', null, h('strong', null, opytajSa.nadpis), ` ${opytajSa.text}`), h('button', { type: 'button', class: 'tlacidlo', onclick: potvrd }, opytajSa.ano))]
            : []),
      );
    }
    suhrn.hidden = !prve;
    const veta = [chyb > 0 && `${sklonuj(chyb, 'cenu', 'ceny', 'cien')} opravte`, otazok > 0 && `${sklonuj(otazok, 'cenu', 'ceny', 'cien')} potvrďte`].filter(Boolean).join(' a ');
    suhrn.replaceChildren(h('h2', null, 'Ešte to nie je uložené'), h('p', null, `${veta}.`));
    return prve;
  }

  return {
    suhrn,

    /** Popisok, dnešná cena a políčko. */
    riadok(polozka: CenyVoFormulari, ktora: string, nazov: string): HTMLElement {
      const dnes = polozka.dnes[ktora]!;
      const id = `${polozka.kluc}-${ktora}`.replace(/[^a-z0-9-]/g, '-');
      const vstup = h('input', { id, inputmode: 'numeric', autocomplete: 'off', maxlength: 9, required: true, value: String(polozka.ceny[ktora]), 'aria-describedby': `${id}-dnes ${id}-oznam` });
      const oznam = h('div', { id: `${id}-oznam`, class: 'cena-riadok__oznam' });
      const teraz = h('span', { class: 'male', id: `${id}-dnes` });
      const oznac = () => {
        const zmenena = citajCenu(vstup.value) !== dnes;
        vstup.toggleAttribute('data-zmenene', zmenena);
        teraz.textContent = zmenena ? `teraz na webe ${euro(dnes)}` : 'bez zmeny';
      };
      vstup.addEventListener('input', () => {
        oznac();
        if (kontrolujHned) skontroluj();
        else precitaj();
        priZmene();
      });
      polia.push({ polozka, ktora, vstup, oznam });
      oznac();
      return h('div', { class: 'cena-riadok' }, h('div', null, h('label', { for: id }, nazov), teraz), h('span', { class: 'cena-pole' }, vstup, h('span', { 'aria-hidden': 'true' }, '€')), oznam);
    },

    /** Dá sa uložiť? Keď nie, kurzor skočí na prvé políčko, na ktoré sa treba pozrieť. */
    pripravene(): boolean {
      kontrolujHned = true;
      const prve = skontroluj();
      prve?.focus({ preventScroll: true });
      // Aby bolo vidno aj vetu pod políčkom.
      prve?.closest('.cena-riadok')!.scrollIntoView({ block: 'center' });
      return !prve;
    },

    zleNapisane: () => polia.some(({ vstup }) => typeof citajCenu(vstup.value) === 'string'),
  };
}
