/** ZÁLOŽKA WEB, SPOLOČNÉ – načítanie údajov a kúsky, ktoré používa viac obrazoviek. */
import type { ModelDveri } from '../lib/dvere-rozbal';
import { cenovka } from '../lib/hladac-vyber';
import { spojka, type Obrazovka } from './akcie';
import { sklonuj } from './data';
import { h, hlas } from './dom';
import { Odhlasene } from './prihlasenie';
import { jeNacitane, kartaZakaznika, nacitajVsetko, nacitajWeb, pocetZmien, sleduj, starostUdajov, stavZverejnenia } from './web-data';

const OBNOVIT_PO_MS = 30_000;
export const ADRESY_KATALOGOV = ['katalogy', 'katalog', 'novy-katalog', 'letaky', 'letak', 'novy-letak'];
const ADRESY_ZALOZKY = ['web', 'ceny', 'cena', 'sofia', 'zverejnit', 'zverejnenie', 'historia', ...ADRESY_KATALOGOV];

// --- Načítanie ---------------------------------------------------------------------------------

let nacitavam = false;
let nepodariloSa = false;

const naZalozkeWeb = () => ADRESY_ZALOZKY.includes(window.location.hash.slice(1).split('/')[0]!);

/** Keď sa dokončí zverejnenie: záložka Web sa prekreslí, inde sa to len oznámi. */
function strazZverejnenie() {
  sleduj(() => {
    if (naZalozkeWeb()) spojka.potichu();
    else if (stavZverejnenia() === 'hotove') hlas('Zverejnené zmeny sú už na webe');
  });
}

/** Načíta stav webu znova. Vráti, či sa niečo zmenilo. */
export async function obnovWeb(): Promise<boolean> {
  const zmena = await nacitajWeb();
  strazZverejnenie();
  return zmena;
}

async function priprav() {
  nacitavam = true;
  nepodariloSa = false;
  try {
    await nacitajVsetko();
    strazZverejnenie();
  } catch (chyba) {
    if (chyba instanceof Odhlasene) return spojka.odhlasene();
    nepodariloSa = true;
  } finally {
    nacitavam = false;
  }
  if (naZalozkeWeb()) spojka.kresli();
}

async function obnovPotichu() {
  nacitavam = true;
  try {
    if ((await obnovWeb()) && naZalozkeWeb()) spojka.potichu();
  } catch (chyba) {
    if (chyba instanceof Odhlasene) spojka.odhlasene();
  } finally {
    nacitavam = false;
  }
}

/** Obrazovka záložky Web: kým sa údaje načítavajú, ukáže sa čakanie. */
export function sUdajmi(titul: string, obrazovka: () => Obrazovka): Obrazovka {
  if (jeNacitane()) {
    if (starostUdajov() > OBNOVIT_PO_MS && !nacitavam) void obnovPotichu();
    return obrazovka();
  }
  if (!nacitavam && !nepodariloSa) void priprav();
  const skusZnova = () => {
    void priprav();
    spojka.kresli();
  };
  return {
    titul,
    zalozka: 'web',
    obsah: nepodariloSa
      ? h(
          'div',
          { class: 'formular' },
          h('p', { class: 'varovanie' }, 'Údaje sa nepodarilo načítať. Skontrolujte internet a skúste to znova.'),
          h('button', { type: 'button', class: 'tlacidlo tlacidlo--zlte', onclick: skusZnova }, 'Skúsiť znova'),
        )
      : h('p', { class: 'male', role: 'status' }, 'Načítavam…'),
  };
}

/** Niekto iný medzitým zmenil to isté: ukáže sa nový stav a povie sa prečo. */
export async function medzitym() {
  await obnovWeb().catch(() => false);
  spojka.kresli();
  hlas('Medzitým tu niečo zmenil iný správca. Pozrite si to, prosím, ešte raz.', true);
}

// --- Kúsky obrazoviek ------------------------------------------------------------------------------

/** 1 zmena · 3 zmeny · 5 zmien */
export const zmien = (pocet: number) => sklonuj(pocet, 'zmena', 'zmeny', 'zmien');
/** „3 zmeny ešte nie sú na webe“ */
export const cakaZmien = (pocet: number) => `${zmien(pocet)} ešte ${pocet >= 2 && pocet <= 4 ? 'nie sú' : 'nie je'} na webe`;

const obrazok = (src: string) => src && h('img', { src, alt: '', loading: 'lazy', decoding: 'async' });
export const mini = (src: string, skryte = false) => h('span', { class: 'mini', 'data-skryte': skryte }, obrazok(src));
export const vzorky = (adresy: string[]) => h('span', { class: 'dekory' }, adresy.map(obrazok));

/** Čierny pás dole: zmeny čakajú na zverejnenie. */
export const pasZmien = (): HTMLElement | false =>
  pocetZmien() > 0 &&
  h('div', { class: 'cakaju' }, h('span', null, cakaZmien(pocetZmien())), h('a', { class: 'tlacidlo tlacidlo--zlte', href: '#zverejnit' }, 'Pozrieť a zverejniť'));

/** „plné dvere“, „vchodové dvere do bytu“ alebo nič (typ katalóg neuvádza). */
export const typDveri = (model: ModelDveri) => (model.druh === 'vstupné' ? 'vchodové dvere do bytu' : model.typ && `${model.typ} dvere`);

/** Karta dverí tak, ako ju uvidí zákazník. */
export function kartaWebu(model: ModelDveri): HTMLElement {
  const k = kartaZakaznika(model);
  return h(
    'div',
    { class: 'wk' },
    h('p', { class: 'wk__stav' }, k.skladom),
    h(
      'div',
      { class: 'wk__javisko' },
      h('span', { class: 'wk__zvislo' }, k.dekor),
      k.obrazok && h('img', { src: k.obrazok, alt: '' }),
      h('p', { class: 'wk__cena', 'data-na-obrazku': true }, h('span', null, k.jeSet ? 'set od' : 'komplet od'), h('strong', null, cenovka(k.cena)), h('span', null, 's DPH')),
    ),
    h(
      'div',
      { class: 'wk__text' },
      h('span', { class: 'male' }, [model.znacka, typDveri(model)].filter(Boolean).join(', ')),
      h('b', null, model.nazov),
      h('span', null, k.vCene),
      vzorky(k.vzorky.slice(0, 12)),
    ),
  );
}
