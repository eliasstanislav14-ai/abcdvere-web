/** OBRAZOVKY DOPYTY – zoznam, detail, stav, poznámka a vývoz do tabuľky. */
import { urob, type Obrazovka } from './akcie';
import { dnes, kedy, sklonuj, u, volaj, type Dopyt, type PolozkaDopytu } from './data';
import { h, ikona, odkazMail, odkazTel, prepinac, type Dieta } from './dom';

const STAVY = [
  ['novy', 'Nový'],
  ['vybavujem', 'Vybavujem'],
  ['vybavene', 'Vybavené'],
] as const;
const FILTRE = [
  ['novy', 'Nové'],
  ['vybavujem', 'Vybavujem'],
  ['vybavene', 'Vybavené'],
  ['vsetky', 'Všetky'],
] as const;

const nazovStavu = (d: Dopyt) => STAVY.find(([stav]) => stav === d.stav)![1];
const spoj = (casti: unknown[], oddelovac = ', ') => casti.filter(Boolean).join(oddelovac);
const kusov = (p: PolozkaDopytu) => Number.parseInt(p.pocet ?? '', 10) || 1;
const nazovPolozky = (p: PolozkaDopytu) => spoj([p.nazov, p.dekor]);
/** Podrobnosti položky okrem názvu a poznámky: „strana 42, šírka 80 cm, pravé“. */
const podrobnosti = (p: PolozkaDopytu) => spoj([p.popis, p.sirka && `šírka ${p.sirka} cm`, p.otvaranie]);

/** Koľko toho zákazník chce: „4 položky, 8 kusov“. */
export function rozsahDopytu(d: Dopyt): string {
  const kusy = d.polozky.reduce((spolu, p) => spolu + kusov(p), 0);
  return spoj([sklonuj(d.polozky.length, 'položka', 'položky', 'položiek'), sklonuj(kusy, 'kus', 'kusy', 'kusov')]);
}

const MONTAZ: Record<string, string> = { áno: 'chce aj montáž', nie: 'bez montáže', 'ešte neviem': 'montáž ešte nevie' };
const montaz = (d: Dopyt) => d.montaz && (MONTAZ[d.montaz] ?? `montáž: ${d.montaz}`);

export const tlacidloVybavene = (d: Dopyt) =>
  h(
    'button',
    {
      type: 'button',
      class: 'tlacidlo tlacidlo--tiche',
      onclick: (e: Event) => void urob('sprava_dopyt', { id: d.id, stav: 'vybavene' }, { hotovo: 'Označené ako vybavené', tlacidlo: e.currentTarget as HTMLButtonElement }),
    },
    'Vybavené',
  );

// --- Zoznam --------------------------------------------------------------------------------

/** Naposledy zvolený filter – ostane aj po návrate z detailu. */
let filter = 'novy';

const znacka = (d: Dopyt) => h('span', { class: `znacka znacka--${d.stav}` }, nazovStavu(d));

const karta = (d: Dopyt, zvoleny: boolean) =>
  h(
    'a',
    { class: `karta karta--odkaz${d.stav === 'novy' ? ' karta--nova' : ''}`, href: `#dopyt/${d.id}`, 'aria-current': zvoleny && 'true' },
    h('span', { class: 'karta__riadok' }, h('strong', null, d.meno), znacka(d)),
    h('strong', null, d.druh === 'volanie' ? 'Zavolajte mi späť' : rozsahDopytu(d)),
    h('span', { class: 'male skrat' }, d.druh === 'volanie' ? d.poznamka : spoj(d.polozky.map((p) => p.nazov))),
    h('span', { class: 'male' }, spoj([d.mesto, kedy(d.vytvorene)])),
  );

function zoznam(zvoleny?: string): HTMLElement {
  const vo = (stav: string) => u.dopyty.filter((d) => stav === 'vsetky' || d.stav === stav);
  return h(
    'div',
    { class: 'skupina-blok zoznam' },
    h(
      'nav',
      { class: 'filtre', 'aria-label': 'Ktoré dopyty ukázať' },
      FILTRE.map(([stav, text]) => h('a', { class: 'filter', href: `#dopyty/${stav}`, 'aria-current': filter === stav && 'true' }, spoj([text, vo(stav).length], ' '))),
    ),
    vo(filter).length
      ? vo(filter).map((d) => karta(d, d.id === zvoleny))
      : h('p', { class: 'prazdne' }, filter === 'novy' ? 'Žiadny nový dopyt.' : 'Zatiaľ tu nič nie je.'),
  );
}

// --- Detail --------------------------------------------------------------------------------

const riadok = (nazov: string, ...obsah: Dieta[]) => [h('dt', null, nazov), h('dd', null, obsah)];

const polozka = (p: PolozkaDopytu) =>
  h(
    'li',
    null,
    h('b', null, `${kusov(p)}×`),
    h(
      'div',
      null,
      h('strong', null, nazovPolozky(p)),
      podrobnosti(p) && h('p', { class: 'polozky__pod' }, podrobnosti(p)),
      p.poznamka && h('p', { class: 'polozky__poznamka' }, p.poznamka),
    ),
  );

function detail(d: Dopyt): HTMLElement {
  const poznamka = h('textarea', { id: 'poznamka-majitela', rows: 3, maxlength: 2000, placeholder: 'Napríklad: poslaná ponuka 11. 12.' }, d.poznamka_majitela);
  return h(
    'section',
    { class: 'detail', 'aria-labelledby': 'detail-nadpis' },
    h(
      'div',
      null,
      h('div', { class: 'karta__riadok' }, h('h2', { id: 'detail-nadpis' }, d.meno), h('span', { class: 'male' }, kedy(d.vytvorene))),
      h('p', { class: 'polozky__pod' }, d.druh === 'volanie' ? 'Zavolajte mi späť' : spoj([d.mesto, montaz(d)])),
    ),
    d.telefon && h('a', { class: 'zavolat', href: odkazTel(d.telefon) }, ikona('telefon'), `Zavolať ${d.telefon}`),
    d.email && h('a', { class: 'tlacidlo tlacidlo--tiche', href: odkazMail(d.email) }, ikona('mail'), 'Napísať e-mail'),
    d.polozky.length > 0 && h('div', null, h('h3', { class: 'skupina' }, rozsahDopytu(d)), h('ul', { class: 'polozky' }, d.polozky.map(polozka))),
    (d.poznamka || d.email) &&
      h(
        'dl',
        null,
        d.poznamka && riadok(d.druh === 'volanie' ? 'Záujem' : 'Poznámka zákazníka', d.poznamka),
        d.email && riadok('E-mail', d.email),
      ),
    prepinac('Stav', 'stav', STAVY, d.stav, (stav) =>
      // Rozpísaná poznámka sa uloží spolu so stavom, aby sa nestratila.
      void urob('sprava_dopyt', { id: d.id, stav, poznamka: poznamka.value }, { hotovo: 'Stav je uložený' }),
    ),
    h('div', { class: 'pole' }, h('label', { for: 'poznamka-majitela' }, 'Vaša poznámka', h('span', { class: 'male' }, ' (zákazník ju neuvidí)')), poznamka),
    h(
      'button',
      {
        type: 'button',
        class: 'tlacidlo',
        onclick: (e: Event) => void urob('sprava_dopyt', { id: d.id, poznamka: poznamka.value }, { hotovo: 'Poznámka je uložená', tlacidlo: e.currentTarget as HTMLButtonElement }),
      },
      'Uložiť poznámku',
    ),
  );
}

const spolocne = { titul: 'Dopyty', zalozka: 'dopyty' } satisfies Partial<Obrazovka>;

export function obrazovkaDopyty(zvolenyFilter: string): Obrazovka {
  if (FILTRE.some(([f]) => f === zvolenyFilter)) filter = zvolenyFilter;
  return {
    ...spolocne,
    hore: u.dopyty.length > 0 && h('button', { type: 'button', class: 'odkaz', onclick: stiahniCsv }, 'Stiahnuť do tabuľky'),
    obsah: h('div', { class: 'dve-stlpce' }, zoznam()),
  };
}

export function obrazovkaDopyt(id: string): Obrazovka | null {
  const d = u.dopyty.find((x) => x.id === id);
  if (!d) return null;
  // Zoznam vedľa detailu nech obsahuje aj práve otvorený dopyt.
  if (filter !== 'vsetky') filter = d.stav;
  if (!d.videne) {
    d.videne = true;
    void volaj('sprava_videne', { id }).catch(() => null);
  }
  return { ...spolocne, spat: ['#dopyty', 'Dopyty'], hore: h('span', { class: 'len-mobil' }, znacka(d)), obsah: h('div', { class: 'dve-stlpce s-detailom' }, zoznam(id), detail(d)) };
}

// --- Vývoz do tabuľky ---------------------------------------------------------------------

/** Políčko tabuľky. Text od zákazníka nesmie v Exceli fungovať ako vzorec, preto apostrof pred = + - @. */
function policko(text: string): string {
  const bezpecny = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${bezpecny.replaceAll('"', '""')}"`;
}

const casDoTabulky = (okamih: string) =>
  new Intl.DateTimeFormat('sk', { timeZone: 'Europe/Bratislava', dateStyle: 'short', timeStyle: 'short' }).format(new Date(okamih));

function dopytyCsv(): string {
  const hlavicka = ['Prijaté', 'Druh', 'Stav', 'Meno', 'Telefón', 'E-mail', 'Mesto', 'Montáž', 'Čo chce', 'Poznámka zákazníka', 'Vaša poznámka'];
  const riadky = u.dopyty.map((d) => [
    casDoTabulky(d.vytvorene),
    d.druh === 'volanie' ? 'Zavolajte mi späť' : 'Dopyt',
    nazovStavu(d),
    d.meno,
    d.telefon,
    d.email,
    d.mesto,
    d.montaz,
    d.polozky.map((p) => `${kusov(p)}× ${spoj([nazovPolozky(p), podrobnosti(p), p.poznamka], ' – ')}`).join(' | '),
    d.poznamka,
    d.poznamka_majitela,
  ]);
  return [hlavicka, ...riadky].map((r) => r.map((x) => policko(x ?? '')).join(';')).join('\r\n');
}

function stiahniCsv() {
  // Značka na začiatku súboru povie Excelu, že sú v ňom mäkčene a dĺžne.
  const adresa = URL.createObjectURL(new Blob(['﻿', dopytyCsv()], { type: 'text/csv;charset=utf-8' }));
  h('a', { href: adresa, download: `dopyty-${dnes()}.csv` }).click();
  window.setTimeout(() => URL.revokeObjectURL(adresa), 10_000);
}
