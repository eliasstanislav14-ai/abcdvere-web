/** OBRAZOVKA DNES – čo majiteľa čaká a čo je nové. */
import { firma } from '../data/firma';
import { stavOtvorenia } from '../lib/otvorene';
import { celyDen, posunDen } from '../lib/rezervacia';
import type { Obrazovka } from './akcie';
import { denKratko, dnes, hodiny, kedy, noveDopyty, noveRezervacie, platne, teraz, u, velkePrve, vynimky, type Dopyt, type Rezervacia } from './data';
import { h, ikona, odkazTel, type Dieta } from './dom';
import { rozsahDopytu, tlacidloVybavene } from './dopyty';
import { vyzvaUpozornenia } from './upozornenia';

/** Denná kontrola má bežať každý deň; tri dni bez nej znamenajú, že niečo nefunguje. */
const KONTROLA_NAJVIAC_MS = 3 * 86_400_000;

const tlacidloZavolat = (telefon: string | null, vyrazne = false) =>
  telefon &&
  h('a', { class: `tlacidlo ${vyrazne ? 'tlacidlo--zlte' : 'tlacidlo--tiche'}`, href: odkazTel(telefon), 'aria-label': `Zavolať ${telefon}` }, ikona('telefon'), 'Zavolať');

const navsteva = (r: Rezervacia) =>
  h(
    'article',
    { class: 'karta' },
    h('a', { class: 'karta__odkaz', href: `#rezervacia/${r.id}` }, h('span', { class: 'karta__cas' }, r.cas), h('strong', null, r.meno)),
    r.zaujem && h('p', { class: 'male skrat' }, r.zaujem),
    r.telefon && h('div', { class: 'karta__akcie' }, tlacidloZavolat(r.telefon)),
  );

const navstevy = (den: string): Dieta => {
  const zoznam = platne().filter((r) => r.den === den);
  return zoznam.length ? zoznam.map(navsteva) : h('p', { class: 'prazdne' }, 'Zatiaľ žiadna návšteva.');
};

const novaRezervacia = (r: Rezervacia) =>
  h(
    'a',
    { class: 'riadok', href: `#rezervacia/${r.id}` },
    h(
      'span',
      null,
      h('strong', null, `${velkePrve(denKratko(r.den))} o ${r.cas}`),
      r.stav === 'zrusena' && h('span', { class: 'znacka znacka--zrusene' }, 'Zrušené'),
      h('span', { class: 'male' }, `${r.meno} · ${kedy(r.zrusene ?? r.vytvorene)}`),
    ),
    ikona('dalej'),
  );

const novyDopyt = (d: Dopyt) =>
  h(
    'a',
    { class: 'riadok', href: `#dopyt/${d.id}` },
    h('span', null, h('strong', null, 'Dopyt'), `, ${rozsahDopytu(d)}`, h('span', { class: 'male' }, `${d.meno}, ${kedy(d.vytvorene)}`)),
    ikona('dalej'),
  );

const volanie = (d: Dopyt) =>
  h(
    'article',
    { class: 'karta karta--nova' },
    h('a', { class: 'karta__odkaz', href: `#dopyt/${d.id}` }, h('strong', null, d.meno)),
    h('p', { class: 'male skrat' }, [kedy(d.vytvorene), d.poznamka].filter(Boolean).join(' · ')),
    h('div', { class: 'karta__akcie' }, tlacidloZavolat(d.telefon, true), tlacidloVybavene(d)),
  );

/** Upozornenie, že sa z webu teraz nedá rezervovať. */
export function varovanieRezervacii(): Dieta {
  const { pozastavene, rezervacie_zapnute } = u.nastavenia;
  if (!rezervacie_zapnute) {
    return h(
      'div',
      { class: 'varovanie' },
      h('strong', null, 'Rezervácie z webu sú vypnuté'),
      h('p', null, 'Zákazníci namiesto kalendára vidia telefónne číslo.'),
      h('a', { class: 'tlacidlo tlacidlo--tiche', href: '#nastavenia' }, 'Otvoriť nastavenia'),
    );
  }
  return (
    pozastavene &&
    h(
      'div',
      { class: 'varovanie', role: 'alert' },
      h('strong', null, 'Rezervácie z webu sa samy pozastavili'),
      h('p', null, `${velkePrve(kedy(pozastavene))} ich prišlo nezvyčajne veľa za krátky čas. Pozrite sa, či sú skutočné, a potom ich znova zapnite.`),
      h('a', { class: 'tlacidlo tlacidlo--zlte', href: '#kontrola' }, 'Skontrolovať rezervácie'),
    )
  );
}

function kontrolaZazemia(): Dieta {
  const posledna = u.nastavenia.posledna_kontrola;
  if (posledna && teraz().getTime() - Date.parse(posledna) < KONTROLA_NAJVIAC_MS) {
    return h('p', { class: 'male' }, `Zázemie naposledy skontrolované: ${kedy(posledna)}.`);
  }
  return h('p', { class: 'varovanie' }, `Denná kontrola zázemia ${posledna ? `naposledy prebehla ${kedy(posledna)}` : 'ešte neprebehla'}. Dajte vedieť Stanislavovi.`);
}

const skupina = (nadpis: string, ...obsah: Dieta[]) => h('section', { class: 'skupina-blok' }, h('h2', { class: 'skupina' }, nadpis), obsah);

export function obrazovkaDnes(): Obrazovka {
  const stav = stavOtvorenia(teraz(), hodiny(), firma.sviatky, firma.casovePasmo, vynimky());
  const zajtra = posunDen(dnes(), 1);
  const rezervacie = noveRezervacie();
  const dopyty = noveDopyty().filter((d) => d.druh === 'dopyt');
  const volania = noveDopyty().filter((d) => d.druh === 'volanie');
  return {
    titul: 'Dnes',
    podtitul: velkePrve(celyDen(dnes())),
    zalozka: 'dnes',
    hore: h('a', { href: '#odhlasit' }, 'Odhlásiť sa'),
    obsah: [
      vyzvaUpozornenia(),
      h('p', { class: 'stav', 'data-otvorene': stav.otvorene }, h('i', { 'aria-hidden': 'true' }), stav.text),
      varovanieRezervacii(),
      h(
        'div',
        { class: 'dve-stlpce' },
        h(
          'div',
          { class: 'stlpec' },
          rezervacie.length > 0 && skupina(`Nové, ešte ste nevideli · ${rezervacie.length}`, h('div', null, rezervacie.map(novaRezervacia))),
          skupina('Návštevy dnes', navstevy(dnes())),
          skupina(`Zajtra · ${denKratko(zajtra)}`, navstevy(zajtra)),
        ),
        h(
          'div',
          { class: 'stlpec' },
          skupina(
            dopyty.length ? `Nové dopyty · ${dopyty.length}` : 'Nové dopyty',
            dopyty.length ? h('div', null, dopyty.map(novyDopyt)) : h('p', { class: 'prazdne' }, 'Žiadny nový dopyt.'),
          ),
          volania.length > 0 && skupina(`Zavolajte mi späť · ${volania.length}`, volania.map(volanie)),
        ),
      ),
      kontrolaZazemia(),
    ],
  };
}
