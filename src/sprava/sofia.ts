/** CENNÍK SOFIA – všetky ceny bezpečnostných dverí SOFIA na jednej obrazovke (záložka Web). */
import { cenyPolozky, KLUC_MONTAZ, KLUC_OD, podozriveSofia, polozkySofie, upravaSofie, upravSofiu, type PolozkaSofie } from '../lib/sofia-ceny';
import type { Uprava, Upravy } from '../lib/upravy';
import { euro, rovnake, spojUpravy } from '../lib/zmeny-cien';
import { urob } from './akcie';
import { cenovePolia, type CenyVoFormulari } from './cenove-polia';
import { sklonuj } from './data';
import { h, hlas, tlacidloFormulara } from './dom';
import { dvere, pohladNaDvere, web, type Navrh } from './web-data';
import { medzitym, mini, obnovWeb, pasZmien, sUdajmi } from './web-spolocne';

export const obrazokSofie = (kluc?: string) => {
  const { subor, obrazky } = dvere.sofia;
  const typ = polozkySofie(subor).find((p) => p.kluc === kluc)?.typ ?? 'style';
  return obrazky[typ] ?? '';
};

const sofiaPodla = (upravy: Upravy) => upravSofiu(dvere.sofia.subor, upravy).sofia;

/** Riadok v zozname dverí. SOFIA má vlastný cenník, preto je nad filtrami a nie medzi modelmi. */
export function riadokSofie(): HTMLElement {
  const { zmeny, upravy } = pohladNaDvere();
  const [dnes, bude] = [sofiaPodla(web.upravy).cenaOd, sofiaPodla(upravy).cenaOd];
  const polozky = new Set(polozkySofie(dvere.sofia.subor).map((p) => p.kluc));
  return h(
    'a',
    { class: 'riadok riadok--obr', href: '#sofia', 'data-sofia': true },
    mini(obrazokSofie()),
    h(
      'span',
      null,
      h('strong', null, dvere.sofia.subor.nazov),
      h('span', { class: 'male' }, `${sklonuj(dvere.sofia.subor.typy.length, 'typ', 'typy', 'typov')} a montáž`),
      zmeny.some((z) => polozky.has(z.kluc)) && h('span', { class: 'znacka znacka--zmenene' }, 'zmenené'),
    ),
    h(
      'span',
      { class: 'cena-vpravo' },
      dnes !== bude && h('span', { class: 'male bolo' }, h('span', { class: 'len-pre-citacky' }, 'bolo '), euro(dnes)),
      h('strong', null, `od ${euro(bude)}`),
    ),
  );
}

/** Ceny SOFIA tak, ako ich uvidí zákazník na hlavnej stránke a na stránke SOFIA. */
export function kartaSofie(upravy: Upravy): HTMLElement {
  const sofia = sofiaPodla(upravy);
  return h(
    'div',
    { class: 'sk' },
    h('div', { class: 'sk__od' }, h('span', null, sofia.nazov), h('p', null, 'od ', h('strong', null, euro(sofia.cenaOd)), ' s DPH')),
    h(
      'div',
      { class: 'sk__cennik' },
      sofia.typy.map((typ) =>
        h(
          'div',
          null,
          h('b', null, typ.nazov),
          typ.riadky.map((riadok) =>
            h('p', null, h('span', null, riadok.skupina), h('span', { class: 'sk__ceny' }, riadok.ceny.map(([zarubna, cena]) => h('span', null, h('span', { class: 'male' }, zarubna.replace(' ', ' ')), ' ', euro(cena))))),
          ),
        ),
      ),
      h('div', null, h('b', null, 'Montáž'), h('p', null, h('span', null, 'bez DPH'), h('span', { class: 'sk__ceny' }, euro(sofia.montaz.cenaBezDph)))),
    ),
  );
}

/** Zmeny vo formulári oproti úpravám, s ktorými sa otvoril (ako v ceny.ts). */
function rozdiely(polozky: PolozkaSofie[], ceny: Map<string, Record<string, number>>, upravy: Upravy): { kluc: string; hodnota: Uprava | null; predtym: Uprava | null }[] {
  return polozky
    .map((polozka) => ({ kluc: polozka.kluc, hodnota: upravaSofie(polozka, ceny.get(polozka.kluc)!) as Uprava | null, predtym: upravy[polozka.kluc] ?? null }))
    .filter(({ hodnota, predtym }) => !rovnake(hodnota, predtym));
}

function formularSofie(): { prvok: HTMLElement; neulozene: () => boolean } {
  const { subor } = dvere.sofia;
  const { upravy } = pohladNaDvere();
  const polozky = polozkySofie(subor);
  const podla = (u: Upravy) => new Map(polozky.map((polozka) => [polozka.kluc, cenyPolozky(polozka, u)]));
  const [dnes, ceny] = [podla(web.upravy), podla(upravy)];
  const zmenene = () => rozdiely(polozky, ceny, upravy);

  const nahlad = h('div', { class: 'nahlad nahlad--karty' });
  const ukazNahlad = () => {
    const navrh: Navrh = Object.fromEntries(zmenene().map(({ kluc, hodnota }) => [kluc, hodnota]));
    nahlad.replaceChildren(kartaSofie(spojUpravy(upravy, navrh)));
  };
  const polia = cenovePolia({
    otazky: (kluc) => podozriveSofia(polozky, polozky.find((p) => p.kluc === kluc)!, dnes, ceny),
    priZmene: ukazNahlad,
    uloz: () => formular.requestSubmit(ulozit),
  });

  /** Políčka jednej položky; pri typoch s dvomi cenami ich uvedie „Dekor dreva“ alebo „Biela“. */
  const policka = (polozka: PolozkaSofie) => {
    const vstup: CenyVoFormulari = { kluc: polozka.kluc, dnes: dnes.get(polozka.kluc)!, ceny: ceny.get(polozka.kluc)! };
    return polozka.ceny.map((cena) => polia.riadok(vstup, cena.kluc, polozka.typ ? `${polozka.popis}, ${cena.nazov.toLowerCase()}` : cena.nazov));
  };
  const jeZmenena = (kluce: string[]) => kluce.some((kluc) => !rovnake(upravy[kluc] ?? null, web.upravy[kluc] ?? null));
  const ramcek = (id: string, nadpis: string, popis: string, obrazok: string, patria: PolozkaSofie[]) =>
    h(
      'section',
      { class: 'ponuka', 'data-zmenena': jeZmenena(patria.map((p) => p.kluc)), 'aria-labelledby': `sofia-${id}` },
      h('div', { class: 'ponuka__hlava' }, obrazok && mini(obrazok), h('div', null, h('h3', { id: `sofia-${id}` }, nadpis), h('p', { class: 'male' }, popis))),
      patria.map(policka),
    );
  const jedna = (kluc: string) => polozky.filter((p) => p.kluc === kluc);

  async function uloz(udalost: Event) {
    udalost.preventDefault();
    if (!polia.pripravene()) return;
    const zmeny = zmenene();
    if (zmeny.length === 0) return hlas('Nič sa nezmenilo, netreba ukladať.');
    // Kým sa ukladá, nedá sa písať – obrazovka sa potom prekreslí a napísané by sa stratilo.
    formular.inert = true;
    const odpoved = await urob('sprava_web_uloz', { zmeny }, { hotovo: 'Uložené do návrhu', tlacidlo: tlacidloFormulara(udalost), obnov: obnovWeb });
    formular.inert = false;
    if (!odpoved) ulozit.focus({ preventScroll: true });
    if (odpoved?.vysledok === 'medzitym') await medzitym();
  }

  const ulozit = h('button', { class: 'tlacidlo tlacidlo--zlte tlacidlo--siroke' }, 'Uložiť návrh');
  const formular = h(
    'form',
    { class: 'dve-stlpce', novalidate: true, onsubmit: (e: Event) => void uloz(e) },
    h(
      'div',
      { class: 'stlpec' },
      polia.suhrn,
      ramcek('od', 'Cena „od“', 'Veľká cena na hlavnej stránke a v úvode stránky SOFIA.', '', jedna(KLUC_OD)),
      subor.typy.map((typ) => ramcek(typ.id, typ.nazov, 'Ceny s DPH', dvere.sofia.obrazky[typ.id] ?? '', polozky.filter((p) => p.typ === typ.id))),
      ramcek('montaz', 'Montáž', 'Na webe je pri nej napísané, že cena je bez DPH.', '', jedna(KLUC_MONTAZ)),
    ),
    h(
      'div',
      { class: 'stlpec stlpec--drzi' },
      h('section', { class: 'skupina-blok', 'aria-labelledby': 'nahlad-nadpis' }, h('h2', { class: 'skupina', id: 'nahlad-nadpis' }, 'Takto to uvidí zákazník'), nahlad),
      ulozit,
      h('p', { class: 'male' }, 'Na webe sa zatiaľ nič nezmení. Zmeny zverejníte naraz, keď budete mať hotovo.'),
    ),
  );
  ukazNahlad();
  return { prvok: formular, neulozene: () => polia.zleNapisane() || zmenene().length > 0 };
}

export const obrazovkaSofia = () =>
  sUdajmi('Cenník SOFIA', () => {
    const { prvok, neulozene } = formularSofie();
    return {
      titul: 'Cenník SOFIA',
      podtitul: 'Bezpečnostné dvere do bytu. Sú aj na hlavnej stránke.',
      zalozka: 'web',
      spat: ['#ceny', 'Ceny dverí'],
      formular: true,
      neulozene,
      pas: pasZmien(),
      obsah: prvok,
    };
  });
