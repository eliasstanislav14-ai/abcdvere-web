/** KATALÓGY A LETÁKY – zoznam, úprava katalógu a akciové letáky (záložka Web). */
import { slug } from '../lib/dvere-rozbal';
import {
  klucKatalogu, klucLetaku, klucPoradia, obsahLetaku, VELKE_PDF, velkostText,
  type StavKatalogu, type StavLetaku, type StavSkupiny, type SuborKatalogu, type UpravaKatalogu, type UpravaLetaku, type UpravaPoradia,
} from '../lib/katalogy-upravy';
import type { Pozor } from '../lib/kontrola-pdf';
import type { Uprava } from '../lib/upravy';
import { euro, rovnake, skratMena } from '../lib/zmeny-cien';
import { rozsah } from '../lib/zmeny-katalogov';
import { ChybaZazemia } from '../lib/zazemie';
import { spojka, urob, type Obrazovka } from './akcie';
import { h, hlas, ikona, opytajSa, pole, spinac, tlacidloFormulara, vyber, type Dieta } from './dom';
import { Odhlasene } from './prihlasenie';
import { pripravKatalog, pripravLetak, ZlySubor, type PripravenyLetak } from './subor';
import { Nahravanie, nahrajObrazok, zapamatajObrazok } from './ulozisko';
import { dvere, katalogy, katalogyPodla, obrazokSuboru, pohladNaDvere, web } from './web-data';
import { medzitym, obnovWeb, pasZmien, sUdajmi } from './web-spolocne';

const naWebe = () => katalogyPodla(web.upravy);
const poZmene = () => katalogyPodla(pohladNaDvere().upravy);
const ukazka = (kluc: string, cesta: string | null, skryte = false) => h('span', { class: 'mini mini--obalka', 'data-skryte': skryte }, obrazokSuboru(kluc, cesta));
/** „2026/10, 48 strán, 35 MB“ */
const udaje = (katalog: StavKatalogu) => [katalog.rok, rozsah(katalog)].filter(Boolean).join(', ');
const znacka = (text: string, zmena = false) => h('span', { class: `znacka${zmena ? ' znacka--zmenene' : ''}` }, text);
/** Text z políčka bez zbytočných medzier – taký ho prijme aj databáza. */
const cistyText = (vstup: HTMLInputElement | HTMLTextAreaElement) => vstup.value.replace(/\s+/g, ' ').trim();
const caka = (kluc: string) => kluc in web.navrh;

/** Na webe je, no ani zostavenie webu ho nevedelo dosť zmenšiť. */
const jeVelky = (katalog: StavKatalogu | undefined) => Boolean(katalog?.cesta && katalogy.udaje[katalog.cesta] && katalog.bajty > VELKE_PDF);

type Zapis = { kluc: string; hodnota: Uprava | null; predtym: Uprava | null };
const zapisy = (zmeny: [kluc: string, hodnota: Uprava | null][]): Zapis[] => {
  const { upravy } = pohladNaDvere();
  return zmeny.map(([kluc, hodnota]) => ({ kluc, hodnota, predtym: upravy[kluc] ?? null })).filter(({ hodnota, predtym }) => !rovnake(hodnota, predtym));
};
const neprazdna = <T extends object>(uprava: T): T | null => (Object.keys(uprava).length > 0 ? uprava : null);

// --- Zoznam -----------------------------------------------------------------------------------

function riadokKatalogu(katalog: StavKatalogu, zverejneny: StavKatalogu | undefined): HTMLElement {
  const kluc = klucKatalogu(katalog.id);
  const novePdf = katalog.cesta !== (zverejneny?.cesta ?? null);
  return h(
    'a',
    { class: 'riadok riadok--obr', href: `#katalog/${katalog.id}` },
    ukazka(kluc, katalog.cesta, katalog.skryty),
    h(
      'span',
      null,
      h('strong', null, katalog.nazov),
      h('span', { class: 'male' }, katalog.zamknuty ? 'čaká na súhlas výrobcu' : udaje(katalog)),
      caka(kluc) && znacka(!zverejneny ? 'nový katalóg čaká' : novePdf ? 'nové PDF čaká' : 'zmena čaká', true),
      jeVelky(katalog) && znacka('veľký súbor'),
      katalog.skryty && znacka('nie je na webe'),
    ),
    ikona('dalej'),
  );
}

export const obrazovkaKatalogy = () =>
  sUdajmi('Katalógy a letáky', () => {
    const { skupiny, letaky } = poZmene();
    const zverejnene = new Map(naWebe().skupiny.flatMap((s) => s.katalogy).map((k) => [k.id, k]));
    const vidno = letaky.filter((letak) => !letak.skryty);
    const prvy = vidno[0] ?? letaky[0]!;
    const blok = (id: string, nazov: string, ...obsah: Dieta[]) =>
      h('section', { class: 'skupina-blok', 'aria-labelledby': `skupina-${id}` }, h('h2', { class: 'skupina', id: `skupina-${id}` }, nazov), h('div', null, obsah));
    const skupina = (s: StavSkupiny) => blok(s.id, s.nazov, s.katalogy.map((katalog) => riadokKatalogu(katalog, zverejnene.get(katalog.id))));
    return {
      titul: 'Katalógy a letáky',
      podtitul: 'V tomto poradí ich vidí zákazník.',
      zalozka: 'web',
      spat: ['#web', 'Web'],
      pas: pasZmien(),
      obsah: h(
        'div',
        { class: 'dve-stlpce' },
        h(
          'div',
          { class: 'stlpec' },
          blok(
            'letaky',
            'Letáky',
            h(
              'a',
              { class: 'riadok riadok--obr', href: '#letaky' },
              ukazka(klucLetaku(prvy.id), prvy.cesta, vidno.length === 0),
              h(
                'span',
                null,
                h('strong', null, 'Akciové letáky'),
                h('span', { class: 'male' }, vidno.length > 0 ? skratMena(vidno.map((letak) => letak.nazov)) : 'Všetky sú skryté'),
                Object.keys(web.navrh).some((kluc) => kluc.startsWith('letak:')) && znacka('zmena čaká', true),
              ),
              ikona('dalej'),
            ),
          ),
          skupiny.slice(0, 2).map(skupina),
        ),
        h('div', { class: 'stlpec' }, skupiny.slice(2).map(skupina), h('a', { class: 'tlacidlo', href: '#novy-katalog' }, 'Pridať katalóg')),
      ),
    };
  });

// --- Spoločné časti formulárov --------------------------------------------------------------------

/** Obrázok s popisom pod ním; bez obrázka je na jeho mieste vysvetlenie. */
const obal = (obrazok: HTMLImageElement | null, prazdne: string, nadpis: string, popis: Dieta) =>
  h('figure', null, obrazok ?? h('div', { class: 'obalka-prazdna' }, prazdne), h('figcaption', null, h('strong', null, nadpis), h('span', null, popis)));

/** Červené hlásenie pri súbore s jedným tlačidlom. */
const chybaSuboru = (nadpis: string, texty: string[], tlacidlo: string, priTuknuti: () => void) =>
  h('div', { class: 'varovanie varovanie--cervene', role: 'alert' }, h('h2', null, nadpis), texty.filter(Boolean).map((text) => h('p', null, text)), h('button', { type: 'button', class: 'tlacidlo', onclick: priTuknuti }, tlacidlo));

/** Upozornenie hneď pri súbore. Samotné potvrdenie sa pýta až pri zverejnení (web.ts). */
const upozorneniaSuboru = (pozor: Pozor[], druh: 'katalóg' | 'leták') =>
  pozor.map((co) =>
    h(
      'div',
      { class: 'varovanie varovanie--cervene', role: 'status' },
      co === 'zlote'
        ? [h('h2', null, `Tento ${druh} má ceny v zlotých`), h('p', null, 'Zákazníci ich uvidia. Pred zverejnením sa na to ešte opýtame.')]
        : [h('h2', null, 'Treba písomný súhlas výrobcu'), h('p', null, 'Výrobca v katalógu zakazuje zverejnenie na internete bez písomného súhlasu. Pred zverejnením potvrdíte, že ho máte.')],
    ),
  );

const obrazokZBlobu = (blob: Blob) => {
  const src = URL.createObjectURL(blob);
  return { src, prvok: () => h('img', { alt: '', src }) };
};

/** Skryté políčko na súbor a tlačidlo, ktoré ho otvorí. */
function vyberSuboru(id: string, text: string, accept: string, priVybere: (subor: File) => void) {
  const policko = h('input', { type: 'file', accept, hidden: true, 'data-subor': true });
  policko.addEventListener('change', () => {
    const subor = policko.files?.[0];
    // Aby sa dal vybrať aj ten istý súbor znova.
    policko.value = '';
    if (subor) priVybere(subor);
  });
  const otvor = () => policko.click();
  return { otvor, prvok: h('div', null, policko, h('button', { id, type: 'button', class: 'tlacidlo', onclick: otvor }, text)) };
}

/** Chyba pod políčkom, napríklad chýbajúci názov. */
function povinne(vstup: HTMLInputElement, chyba: HTMLElement, text: string): boolean {
  const prazdne = cistyText(vstup) === '';
  chyba.textContent = prazdne ? text : '';
  chyba.hidden = !prazdne;
  if (prazdne) vstup.setAttribute('aria-invalid', 'true');
  else vstup.removeAttribute('aria-invalid');
  return !prazdne;
}

const spinacUkazat = (popis: string, zapnute: () => boolean, prepni: () => void) =>
  h(
    'div',
    { class: 'nast nast--spinac' },
    h('div', null, h('strong', { id: 'ukazat-nazov' }, 'Ukázať na webe'), h('p', { class: 'male' }, popis)),
    spinac('ukazat', 'ukazat-nazov', zapnute(), (e) => {
      prepni();
      (e.currentTarget as HTMLElement).setAttribute('aria-checked', String(zapnute()));
    }),
  );

const coSoSkrytym = (druh: 'katalóg' | 'leták', novy: boolean) => `Skrytý ${druh} ostane uložený.${novy ? '' : ' Pôvodný sa zmazať nedá, dá sa len skryť.'}`;

/** Zmazať sa dá len to, čo majiteľ sám pridal. Na webe sa to prejaví až po zverejnení, ako každá zmena. */
async function zmaz(druh: 'katalóg' | 'leták', kluc: string, nazov: string, kam: string, spustac: HTMLButtonElement, odchod = (_odchadza: boolean) => {}) {
  const zverejneny = Boolean(web.upravy[kluc]);
  const ano = await opytajSa({
    nadpis: druh === 'leták' ? `Zmazať leták ${nazov}?` : `Zmazať ${nazov}?`,
    text: h(
      'p',
      null,
      zverejneny
        ? 'Zmaže sa, až keď zmenu zverejníte. Keby ste si to potom rozmysleli, vrátite sa späť v časti Čo sa zverejnilo.'
        : 'Na webe ešte nebol, preto sa už nebude dať vrátiť. Keby ste ho chceli znova, pridáte ho ešte raz.',
    ),
    ano: 'Áno, zmazať',
    nebezpecne: true,
  });
  if (!ano) return;
  odchod(true);
  const odpoved = await urob(
    'sprava_web_uloz',
    { zmeny: zapisy([[kluc, null]]) },
    { hotovo: zverejneny ? 'Uložené do návrhu, zmaže sa po zverejnení' : `${druh === 'leták' ? 'Leták' : 'Katalóg'} je zmazaný`, tlacidlo: spustac, obnov: obnovWeb, kam },
  );
  if (odpoved?.vysledok === 'ok') {
    // Zmazaný leták zmizne aj so svojím tlačidlom, kurzor sa preto vráti na nadpis.
    if (document.activeElement === document.body) document.querySelector('h1')?.focus({ preventScroll: true });
    return;
  }
  odchod(false);
  if (odpoved?.vysledok === 'medzitym') await medzitym();
}

const zatialNic = () => h('p', { class: 'male' }, 'Na webe sa zatiaľ nič nezmení. Zmeny zverejníte naraz, keď budete mať hotovo.');

// --- Katalóg ----------------------------------------------------------------------------------------

/** Nový katalóg dostane označenie podľa názvu; dva rovnaké nesmú byť. */
function noveId(nazov: string, obsadene: Set<string>): string {
  const zaklad = slug(nazov).slice(0, 50).replace(/-+$/, '') || 'katalog';
  for (let i = 1; ; i++) {
    const id = i === 1 ? zaklad : `${zaklad}-${i}`;
    if (!obsadene.has(id)) return id;
  }
}

interface Formular {
  prvok: HTMLElement;
  neulozene: () => boolean;
  zrus: () => void;
}

/** `katalog` = null: pridáva sa nový. */
function formularKatalogu(katalog: StavKatalogu | null): Formular {
  const { upravy } = pohladNaDvere();
  const { skupiny } = poZmene();
  const vsetky = (stav: { skupiny: StavSkupiny[] }) => stav.skupiny.flatMap((s) => s.katalogy);
  const zverejneny = vsetky(naWebe()).find((k) => k.id === katalog?.id && !k.skryty);
  const povodny = vsetky(katalogyPodla({})).find((k) => k.id === katalog?.id);
  const rozpracovany = katalog ? (upravy[klucKatalogu(katalog.id)] as UpravaKatalogu | undefined) : undefined;
  const skupina = skupiny.find((s) => s.katalogy.some((k) => k.id === katalog?.id));

  // Katalóg, ktorý čaká na súhlas výrobcu, na webe nikdy nebol; po nahratí sa má ukázať.
  let ukazat = !katalog?.skryty || katalog.zamknuty;
  const pozorDoteraz: Pozor[] = katalog?.zamknuty ? ['suhlas'] : (katalog?.pozor ?? []);
  let pozor = pozorDoteraz;
  let saDvermi = katalog?.saDvermi ?? true;
  const terajsiePoradie = skupina?.katalogy.map((k) => k.id) ?? [];
  let poradie = terajsiePoradie;
  let odchadza = false;

  // --- Súbor ---
  let nahrate: (SuborKatalogu & { hotove: boolean }) | null = null;
  let zrusenie = new AbortController();
  const novyObal = h('div', { class: 'obal-novy' });
  const oSubore = h('div', { class: 'o-subore' });
  const oPozore = h('div', { class: 'stlpec' });
  const ukazPozor = (nove: Pozor[]) => {
    pozor = nove;
    oPozore.replaceChildren(...upozorneniaSuboru(pozor, 'katalóg'));
    oPozore.hidden = pozor.length === 0;
  };
  const cakaju = katalog && katalog.cesta !== (zverejneny?.cesta ?? null) ? katalog : null;

  function ukazObal(obrazok: HTMLImageElement | null, popis: Dieta) {
    novyObal.replaceChildren(obal(obrazok, 'Tu sa ukáže obálka nového katalógu', 'Nový súbor', popis));
  }
  const vyberPdf = vyberSuboru('vybrat-subor', cakaju ? 'Vybrať iný súbor' : katalog && !katalog.zamknuty ? 'Vybrať nové PDF' : 'Vybrať PDF', 'application/pdf,.pdf', (subor) => void spracuj(subor));
  const ostava = zverejneny ? `Na webe ostáva katalóg${zverejneny.rok ? ` ${zverejneny.rok}` : ''}.` : '';
  function zaciatok() {
    ukazObal(cakaju && obrazokSuboru(klucKatalogu(cakaju.id), cakaju.cesta, true), cakaju ? rozsah(cakaju) : '');
    oSubore.replaceChildren(vyberPdf.prvok);
  }

  async function spracuj(subor: File) {
    zrusenie.abort();
    zrusenie = new AbortController();
    const { signal } = zrusenie;
    nahrate = null;
    chybaPdf.hidden = true;
    ukazPozor(pozorDoteraz);
    ukazObal(null, subor.name);
    oSubore.replaceChildren(h('p', { class: 'nahrava', role: 'status' }, 'Kontrolujem súbor…'));
    let pripraveny: Awaited<ReturnType<typeof pripravKatalog>>;
    try {
      pripraveny = await pripravKatalog(subor);
    } catch (chyba) {
      if (signal.aborted) return;
      oSubore.replaceChildren(
        chyba instanceof ZlySubor
          ? chybaSuboru(chyba.nadpis, [chyba.message, chyba.rada, ostava], 'Vybrať iný súbor', vyberPdf.otvor)
          : chybaSuboru('Súbor sa nepodarilo skontrolovať', ['Skontrolujte internet a skúste to znova.', ostava], 'Skúsiť znova', () => void spracuj(subor)),
        h('div', { hidden: true }, vyberPdf.prvok),
      );
      return;
    }
    if (signal.aborted) return;
    const { strany, bajty, obalka } = pripraveny;
    // Katalóg vedený ako „čaká na súhlas“ ho potrebuje, aj keby to v novom vydaní napísané nebolo.
    ukazPozor(povodny?.zamknuty && !pripraveny.pozor.includes('suhlas') ? [...pripraveny.pozor, 'suhlas'] : pripraveny.pozor);
    const cesta = `katalog/${crypto.randomUUID()}`;
    const { src, prvok } = obrazokZBlobu(obalka);
    nahrate = { cesta, strany, bajty, hotove: false };
    ukazObal(prvok(), rozsah(pripraveny));
    const nahravanie = new Nahravanie(`${cesta}.pdf`, subor);
    let obalkaJe = false;
    let bezi = false;

    const stlpec = h('i', null);
    const pocitadlo = h('p', { class: 'nahrava' });
    const priebeh = h(
      'div',
      { class: 'pole' },
      pocitadlo,
      h('div', { class: 'priebeh', role: 'progressbar', 'aria-label': 'Nahrávanie katalógu', 'aria-valuemin': 0, 'aria-valuemax': 100 }, stlpec),
      h('p', { class: 'male' }, 'Nechajte túto stránku otvorenú. Keď vypadne internet, nahrávanie bude pokračovať tam, kde skončilo.'),
    );
    const naPriebeh = (prislo: number) => {
      const percent = Math.round((prislo / bajty) * 100);
      const mb = (b: number) => velkostText(b).replace(' MB', '');
      pocitadlo.textContent = `Nahráva sa, ${mb(prislo)} z ${mb(bajty)} MB`;
      stlpec.style.width = `${percent}%`;
      priebeh.querySelector('[role=progressbar]')!.setAttribute('aria-valuenow', String(percent));
    };
    async function nahravaj() {
      if (bezi) return;
      bezi = true;
      naPriebeh(0);
      oSubore.replaceChildren(priebeh);
      try {
        if (!obalkaJe) await nahrajObrazok(`${cesta}.jpg`, obalka, signal);
        obalkaJe = true;
        await nahravanie.pokracuj(naPriebeh, signal);
        nahrate!.hotove = true;
        zapamatajObrazok(`${cesta}.jpg`, src);
        oSubore.replaceChildren(
          h('div', { class: 'hotovo', role: 'status' }, h('p', null, 'Súbor je nahratý. Doplňte vydanie a uložte návrh.'), h('p', { class: 'male' }, 'Pri zverejnení sa sám zmenší, pokiaľ to ide bez straty kvality.')),
          vyberPdf.prvok,
        );
        vyberPdf.prvok.querySelector('button')!.textContent = 'Vybrať iný súbor';
      } catch (chyba) {
        if (signal.aborted) return;
        if (chyba instanceof Odhlasene) return spojka.odhlasene();
        const internet = chyba instanceof ChybaZazemia && chyba.stav === 0;
        oSubore.replaceChildren(
          chybaSuboru(
            internet ? 'Nahrávanie sa prerušilo' : 'Súbor sa nepodarilo nahrať',
            [internet ? 'Nič sa nestratilo. Keď bude internet, pokračujte tam, kde ste skončili.' : 'Skúste to o chvíľu znova. Ak to nepôjde, dajte vedieť Stanislavovi.', ostava],
            internet ? 'Pokračovať' : 'Skúsiť znova',
            () => void nahravaj(),
          ),
        );
      } finally {
        bezi = false;
      }
    }
    // Keď sa internet vráti, pokračuje sa samo.
    window.addEventListener('online', () => nahrate?.cesta === cesta && !nahrate.hotove && void nahravaj(), { signal });
    // Zatvorenie stránky počas nahrávania by ho zastavilo.
    window.addEventListener('beforeunload', (udalost) => nahrate && !nahrate.hotove && udalost.preventDefault(), { signal });
    await nahravaj();
  }

  // --- Políčka ---
  const nazov = h('input', { maxlength: 80, autocomplete: 'off', value: katalog?.nazov ?? '' });
  const rok = h('input', { maxlength: 20, autocomplete: 'off', value: katalog?.rok ?? '', placeholder: katalog ? null : 'napríklad 2026' });
  const popis = h('textarea', { maxlength: 200, rows: 2 }, katalog?.popis);
  const chybaNazvu = h('p', { class: 'chyba', hidden: true });
  const chybaPdf = h('p', { class: 'chyba', hidden: true }, 'Vyberte súbor PDF.');
  const ktoraSkupina = vyber(skupiny.map((s) => [s.id, s.nazov] as const), skupiny.at(-1)!.id);
  nazov.addEventListener('input', () => chybaNazvu.hidden || povinne(nazov, chybaNazvu, 'Napíšte názov katalógu.'));

  /** Čo sa má uložiť: len to, čím sa katalóg líši od pôvodného. */
  function uprava(): UpravaKatalogu | null {
    const hodnoty = { nazov: cistyText(nazov), rok: cistyText(rok), popis: cistyText(popis) };
    const u: UpravaKatalogu = {};
    if (povodny) {
      for (const co of ['nazov', 'rok', 'popis'] as const) if (hodnoty[co] !== povodny[co]) u[co] = hodnoty[co];
    } else {
      Object.assign(u, { nazov: hodnoty.nazov, novy: rozpracovany?.novy ?? { skupina: ktoraSkupina.value, dvere: saDvermi } });
      if (hodnoty.rok) u.rok = hodnoty.rok;
      if (hodnoty.popis) u.popis = hodnoty.popis;
    }
    const subor = nahrate ? { cesta: nahrate.cesta, strany: nahrate.strany, bajty: nahrate.bajty, ...(pozor.length > 0 && { pozor }) } : rozpracovany?.subor;
    if (subor) u.subor = subor;
    if (!ukazat) u.skryty = true;
    return neprazdna(u);
  }
  function zmenaPoradia(): [string, UpravaPoradia | null][] {
    // V uloženom poradí môže chýbať neskôr pridaný katalóg alebo v ňom ostal zmazaný. To ešte nie je zmena.
    if (!skupina || rovnake(poradie, terajsiePoradie)) return [];
    const kluc = klucPoradia(skupina.id);
    const prirodzene = katalogyPodla(Object.fromEntries(Object.entries(upravy).filter(([k]) => k !== kluc))).skupiny.find((s) => s.id === skupina.id)!.katalogy.map((k) => k.id);
    return [[kluc, rovnake(poradie, prirodzene) ? null : { ids: poradie }]];
  }
  const zmeny = (id: string) => zapisy([[klucKatalogu(id), uprava()], ...zmenaPoradia()]);

  // --- Poradie v skupine ---
  const castPoradia = h('div', { class: 'stlpec' });
  function ukazPoradie() {
    if (!skupina || !katalog || katalog.zamknuty) return;
    // Katalóg, ktorý čaká na súhlas výrobcu, zákazník nevidí a v poradí sa neráta.
    const pohyblive = poradie.filter((id) => !skupina.katalogy.find((k) => k.id === id)!.zamknuty);
    const miesto = pohyblive.indexOf(katalog.id);
    if (pohyblive.length < 2) return;
    const posun = (o: number, text: string) =>
      pohyblive[miesto + o] !== undefined &&
      h('button', {
        type: 'button',
        class: 'tlacidlo',
        onclick: () => {
          const sused = pohyblive[miesto + o]!;
          poradie = poradie.filter((id) => id !== katalog.id);
          poradie.splice(poradie.indexOf(sused) + (o > 0 ? 1 : 0), 0, katalog.id);
          ukazPoradie();
          ([...castPoradia.querySelectorAll('button')].find((b) => b.textContent === text) ?? castPoradia.querySelector('button'))?.focus({ preventScroll: true });
        },
      }, text);
    castPoradia.replaceChildren(
      h('p', { role: 'status' }, h('strong', null, `${miesto + 1}. miesto`), ` z ${pohyblive.length} v skupine ${skupina.nazov}`),
      h('div', { class: 'akcie-hore' }, posun(-1, 'Posunúť vyššie') || '', posun(1, 'Posunúť nižšie') || ''),
    );
  }

  async function uloz(udalost: Event) {
    udalost.preventDefault();
    const maNazov = povinne(nazov, chybaNazvu, 'Napíšte názov katalógu.');
    const maSubor = (katalog !== null && !katalog.zamknuty) || nahrate !== null;
    chybaPdf.hidden = maSubor;
    if (nahrate && !nahrate.hotove) {
      oSubore.scrollIntoView({ block: 'center' });
      return hlas('Počkajte, kým sa súbor nahrá celý. Potom návrh uložte.', true);
    }
    if (!maSubor) {
      oSubore.scrollIntoView({ block: 'center' });
      return document.getElementById('vybrat-subor')?.focus({ preventScroll: true });
    }
    if (!maNazov) return nazov.focus();
    if (nahrate && zverejneny?.rok && cistyText(rok) === zverejneny.rok) {
      const ostane = await opytajSa({
        nadpis: `Ostáva vydanie ${zverejneny.rok}?`,
        text: h('p', null, 'Vybrali ste nový súbor, ale vydanie je rovnaké ako pri katalógu, ktorý je teraz na webe.'),
        ano: 'Áno, vydanie sa nemení',
        nie: 'Opraviť vydanie',
      });
      if (!ostane) return rok.focus();
    }
    const obsadene = new Set([...vsetky(poZmene()), ...vsetky(naWebe())].map((k) => k.id));
    const zoznam = zmeny(katalog?.id ?? noveId(cistyText(nazov), obsadene));
    if (zoznam.length === 0) return hlas('Nič sa nezmenilo, netreba ukladať.');
    formular.inert = true;
    odchadza = true;
    const odpoved = await urob(
      'sprava_web_uloz',
      { zmeny: zoznam },
      { hotovo: 'Uložené do návrhu', tlacidlo: tlacidloFormulara(udalost), obnov: obnovWeb, kam: katalog ? undefined : '#katalogy' },
    );
    if (odpoved?.vysledok === 'ok') return;
    odchadza = false;
    formular.inert = false;
    if (odpoved?.vysledok === 'medzitym') await medzitym();
    else ulozit.focus({ preventScroll: true });
  }

  const ulozit = h('button', { id: 'ulozit', class: 'tlacidlo tlacidlo--zlte tlacidlo--siroke' }, 'Uložiť návrh');
  const formular = h(
    'form',
    { class: 'dve-stlpce', novalidate: true, onsubmit: (e: Event) => void uloz(e) },
    h(
      'div',
      { class: 'stlpec' },
      h(
        'div',
        { class: zverejneny ? 'vymena' : 'vymena vymena--jeden' },
        zverejneny && obal(obrazokSuboru(klucKatalogu(zverejneny.id), zverejneny.cesta, true), '', 'Teraz na webe', udaje(zverejneny)),
        novyObal,
      ),
      oPozore,
      oSubore,
      chybaPdf,
      zverejneny &&
        jeVelky(zverejneny) &&
        h(
          'div',
          { class: 'varovanie' },
          h('h2', null, `Tento súbor je veľký (${velkostText(zverejneny.bajty)})`),
          h('p', null, 'Zmenšiť sa viac nedal bez straty kvality. Zákazník ho na telefóne bude sťahovať dlho. Vypýtajte si od dodávateľa menšiu verziu na web a nahrajte ju sem.'),
        ),
      katalog?.id === 'akciovy-katalog' &&
        h(
          'div',
          { class: 'varovanie' },
          h('p', null, h('strong', null, 'Ceny dverí sa tým nezmenia.'), ` Na webe ostanú ceny z vydania ${dvere.subor.vydanieKatalogu.replace('Akciový katalóg ', '')}. Nový katalóg pošlite aj Stanislavovi, pripraví z neho ceny a nové modely.`),
        ),
    ),
    h(
      'div',
      { class: 'stlpec' },
      pole('Názov', nazov),
      chybaNazvu,
      pole('Vydanie alebo rok', rok),
      pole('Krátky popis', popis, 'nepovinné'),
      !katalog && pole('Kde na webe bude', ktoraSkupina),
      !katalog &&
        h(
          'label',
          { class: 'volba' },
          h('input', { type: 'checkbox', checked: saDvermi, onchange: (e: Event) => void (saDvermi = (e.currentTarget as HTMLInputElement).checked) }),
          'Sú v ňom dvere, zákazník si ho môže vybrať v dopyte',
        ),
      spinacUkazat(coSoSkrytym('katalóg', katalog?.novy !== false), () => ukazat, () => void (ukazat = !ukazat)),
      castPoradia,
      ulozit,
      zatialNic(),
      katalog?.novy &&
        h(
          'button',
          {
            id: 'zmazat',
            type: 'button',
            class: 'odkaz',
            onclick: (e: Event) => void zmaz('katalóg', klucKatalogu(katalog.id), katalog.nazov, '#katalogy', e.currentTarget as HTMLButtonElement, (ano) => void (odchadza = ano)),
          },
          'Zmazať katalóg',
        ),
    ),
  );
  zaciatok();
  ukazPozor(pozorDoteraz);
  ukazPoradie();
  const prazdny = () => !nahrate && cistyText(nazov) === '' && cistyText(rok) === '' && cistyText(popis) === '';
  return {
    prvok: formular,
    neulozene: () => !odchadza && (katalog ? nahrate !== null || zmeny(katalog.id).length > 0 : !prazdny()),
    zrus: () => zrusenie.abort(),
  };
}

export const obrazovkaKatalog = (id: string) =>
  sUdajmi('Katalógy a letáky', () => {
    const katalog = poZmene().skupiny.flatMap((s) => s.katalogy).find((k) => k.id === id);
    if (!katalog) return obrazovkaKatalogy();
    const teraz = naWebe().skupiny.flatMap((s) => s.katalogy).find((k) => k.id === id);
    const { prvok, neulozene, zrus } = formularKatalogu(katalog);
    return {
      titul: katalog.nazov,
      zalozka: 'web',
      spat: ['#katalogy', 'Katalógy a letáky'],
      pas: pasZmien(),
      podtitul: !teraz ? 'Ešte nie je na webe.' : teraz.skryty ? 'Na webe teraz nie je.' : teraz.rok ? `Na webe je vydanie ${teraz.rok}.` : 'Je na webe.',
      formular: true,
      neulozene,
      zrus,
      obsah: prvok,
    };
  });

export const obrazovkaNovyKatalog = () =>
  sUdajmi('Pridať katalóg', () => {
    const { prvok, neulozene, zrus } = formularKatalogu(null);
    return { titul: 'Pridať katalóg', podtitul: 'Na webe bude, až keď ho zverejníte.', zalozka: 'web', spat: ['#katalogy', 'Katalógy a letáky'], formular: true, neulozene, zrus, pas: pasZmien(), obsah: prvok };
  });

// --- Letáky ---------------------------------------------------------------------------------------------

const letakNemeniCeny = () =>
  h('div', { class: 'varovanie' }, h('p', null, h('strong', null, 'Nový leták nezmení ceny dverí.'), ' Keď sú na ňom iné ceny, upravte ich aj v časti ', h('a', { href: '#ceny' }, 'Ceny dverí'), '.'));
const cenyNaLetaku = (letak: StavLetaku) => letak.kod && obsahLetaku(dvere.subor, letak.kod).map(({ nazov, cena }) => `${nazov} ${euro(cena)}`).join(', ');

/** Skryť alebo znova ukázať leták rovno zo zoznamu. */
async function prepniLetak(letak: StavLetaku, spustac: HTMLButtonElement) {
  const kluc = klucLetaku(letak.id);
  const { skryty: _, ...ostatne } = (pohladNaDvere().upravy[kluc] ?? {}) as UpravaLetaku;
  const zmeny = zapisy([[kluc, neprazdna<UpravaLetaku>(letak.skryty ? ostatne : { ...ostatne, skryty: true })]]);
  const odpoved = await urob('sprava_web_uloz', { zmeny }, { hotovo: 'Uložené do návrhu', tlacidlo: spustac, obnov: obnovWeb });
  if (odpoved?.vysledok === 'medzitym') await medzitym();
}

export const obrazovkaLetaky = () =>
  sUdajmi('Akciové letáky', () => {
    const zverejnene = new Map(naWebe().letaky.map((letak) => [letak.id, letak]));
    const karta = (letak: StavLetaku) => {
      const kluc = klucLetaku(letak.id);
      const teraz = zverejnene.get(letak.id);
      return h(
        'li',
        null,
        h(
          'figure',
          { 'data-skryte': letak.skryty },
          obrazokSuboru(kluc, letak.cesta, true),
          h(
            'figcaption',
            null,
            h('strong', null, letak.nazov),
            h('span', { class: 'male' }, cenyNaLetaku(letak)),
            caka(kluc) && znacka(!teraz ? 'nový leták čaká' : letak.cesta !== teraz.cesta ? 'nový obrázok čaká' : 'zmena čaká', true),
            letak.skryty && znacka('skrytý'),
            h(
              'span',
              { class: 'riadok__akcie' },
              h('a', { class: 'odkaz', href: `#letak/${letak.id}` }, 'Vymeniť', h('span', { class: 'len-pre-citacky' }, ` ${letak.nazov}`)),
              h(
                'button',
                { type: 'button', class: 'odkaz', id: `prepnut-${letak.id}`, onclick: (e: Event) => void prepniLetak(letak, e.currentTarget as HTMLButtonElement) },
                letak.skryty ? 'Ukázať' : 'Skryť',
                h('span', { class: 'len-pre-citacky' }, ` ${letak.nazov}`),
              ),
              letak.novy &&
                h(
                  'button',
                  { type: 'button', class: 'odkaz', onclick: (e: Event) => void zmaz('leták', kluc, letak.nazov, '#letaky', e.currentTarget as HTMLButtonElement) },
                  'Zmazať',
                  h('span', { class: 'len-pre-citacky' }, ` ${letak.nazov}`),
                ),
            ),
          ),
        ),
      );
    };
    return {
      titul: 'Akciové letáky',
      podtitul: 'Na webe sú ako obrázky a spolu v jednom PDF.',
      zalozka: 'web',
      spat: ['#katalogy', 'Katalógy a letáky'],
      pas: pasZmien(),
      obsah: h('div', { class: 'stlpec' }, letakNemeniCeny(), h('ul', { class: 'letaky' }, poZmene().letaky.map(karta)), h('div', { class: 'akcie-hore' }, h('a', { class: 'tlacidlo', href: '#novy-letak' }, 'Pridať leták'))),
    };
  });

/** `letak` = null: pridáva sa nový. */
function formularLetaku(letak: StavLetaku | null): Formular {
  const { upravy } = pohladNaDvere();
  const zverejneny = naWebe().letaky.find((l) => l.id === letak?.id && !l.skryty);
  const povodny = katalogyPodla({}).letaky.find((l) => l.id === letak?.id);
  const rozpracovany = letak ? (upravy[klucLetaku(letak.id)] as UpravaLetaku | undefined) : undefined;
  const cakaju = letak && letak.cesta !== (zverejneny?.cesta ?? null) ? letak : null;

  let ukazat = !letak?.skryty;
  let odchadza = false;
  let obrazok: Blob | null = null;
  const pozorDoteraz: Pozor[] = letak?.pozor ?? [];
  let pozor = pozorDoteraz;
  let otvoreny: PripravenyLetak | null = null;
  /** Poradie výberu – keď majiteľ rýchlo vyberie iný súbor, starší výsledok sa zahodí. */
  let vyberov = 0;

  const novyObal = h('div', { class: 'obal-novy' });
  const oSubore = h('div', { class: 'o-subore' });
  const oPozore = h('div', { class: 'stlpec' });
  const ukazPozor = (nove: Pozor[]) => {
    pozor = nove;
    oPozore.replaceChildren(...upozorneniaSuboru(pozor, 'leták'));
    oPozore.hidden = pozor.length === 0;
  };
  const ukazObal = (prvok: HTMLImageElement | null, popisObrazka: string) => novyObal.replaceChildren(obal(prvok, 'Tu sa ukáže nový leták', letak ? 'Nový obrázok' : 'Leták', popisObrazka));
  const vyberObrazok = vyberSuboru('vybrat-subor', letak && !cakaju ? 'Vybrať nový obrázok' : letak ? 'Vybrať iný súbor' : 'Vybrať obrázok', 'image/jpeg,image/png,application/pdf,.pdf', (subor) => void spracuj(subor));

  async function spracuj(subor: File) {
    const tento = ++vyberov;
    otvoreny?.zavri();
    otvoreny = null;
    obrazok = null;
    chybaObrazka.hidden = true;
    ukazPozor(pozorDoteraz);
    ukazObal(null, subor.name);
    oSubore.replaceChildren(h('p', { class: 'nahrava', role: 'status' }, 'Kontrolujem súbor…'));
    try {
      const pripraveny = await pripravLetak(subor);
      if (tento !== vyberov) return pripraveny.zavri();
      otvoreny = pripraveny;
      ukazPozor(pripraveny.pozor);
      const ukazStranu = async (cislo: number) => {
        const blob = await pripraveny.strana(cislo);
        if (tento !== vyberov) return;
        obrazok = blob;
        ukazObal(obrazokZBlobu(blob).prvok(), pripraveny.strany > 1 ? `strana ${cislo} z ${pripraveny.strany}` : '');
      };
      await ukazStranu(1);
      if (tento !== vyberov) return;
      vyberObrazok.prvok.querySelector('button')!.textContent = 'Vybrať iný súbor';
      oSubore.replaceChildren(
        pripraveny.strany > 1
          ? pole(
              'Ktorá strana PDF je leták?',
              vyber(Array.from({ length: pripraveny.strany }, (_, i) => [String(i + 1), `Strana ${i + 1}`] as const), '1', { onchange: (e: Event) => void ukazStranu(Number((e.currentTarget as HTMLSelectElement).value)) }),
            )
          : '',
        vyberObrazok.prvok,
      );
    } catch (chyba) {
      if (tento !== vyberov) return;
      oSubore.replaceChildren(
        chyba instanceof ZlySubor
          ? chybaSuboru(chyba.nadpis, [chyba.message, chyba.rada], 'Vybrať iný súbor', vyberObrazok.otvor)
          : chybaSuboru('Súbor sa nepodarilo skontrolovať', ['Skontrolujte internet a skúste to znova.'], 'Skúsiť znova', () => void spracuj(subor)),
        h('div', { hidden: true }, vyberObrazok.prvok),
      );
    }
  }

  const nazov = h('input', { maxlength: 80, autocomplete: 'off', value: letak?.nazov ?? '' });
  const chybaNazvu = h('p', { class: 'chyba', hidden: true });
  const chybaObrazka = h('p', { class: 'chyba', hidden: true }, 'Vyberte obrázok letáku.');
  nazov.addEventListener('input', () => chybaNazvu.hidden || povinne(nazov, chybaNazvu, 'Napíšte názov letáku.'));

  function uprava(cesta?: string): UpravaLetaku | null {
    const u: UpravaLetaku = {};
    if (!povodny) u.novy = true;
    if (!povodny || cistyText(nazov) !== povodny.nazov) u.nazov = cistyText(nazov);
    const subor = cesta ? { cesta, ...(pozor.length > 0 && { pozor }) } : rozpracovany?.subor;
    if (subor) u.subor = subor;
    if (!ukazat) u.skryty = true;
    return neprazdna(u);
  }
  // Čas v označení drží nové letáky v poradí, v akom ich majiteľ pridal.
  const id = letak?.id ?? `n-${Date.now().toString(36)}`;

  async function uloz(udalost: Event) {
    udalost.preventDefault();
    const maNazov = povinne(nazov, chybaNazvu, 'Napíšte názov letáku.');
    chybaObrazka.hidden = letak !== null || obrazok !== null;
    if (!chybaObrazka.hidden) return document.getElementById('vybrat-subor')?.focus();
    if (!maNazov) return nazov.focus();
    const tlacidlo = tlacidloFormulara(udalost);
    let cesta: string | undefined;
    formular.inert = true;
    if (obrazok) {
      cesta = `letak/${crypto.randomUUID()}`;
      if (tlacidlo) tlacidlo.disabled = true;
      try {
        await nahrajObrazok(`${cesta}.jpg`, obrazok);
        zapamatajObrazok(`${cesta}.jpg`, URL.createObjectURL(obrazok));
      } catch (chyba) {
        formular.inert = false;
        if (tlacidlo) tlacidlo.disabled = false;
        if (chyba instanceof Odhlasene) return spojka.odhlasene();
        return hlas('Obrázok sa nepodarilo nahrať. Skontrolujte internet a skúste to znova.', true);
      }
    }
    const zmeny = zapisy([[klucLetaku(id), uprava(cesta)]]);
    if (zmeny.length === 0) {
      formular.inert = false;
      return hlas('Nič sa nezmenilo, netreba ukladať.');
    }
    odchadza = true;
    const odpoved = await urob('sprava_web_uloz', { zmeny }, { hotovo: 'Uložené do návrhu', tlacidlo, obnov: obnovWeb, kam: '#letaky' });
    if (odpoved?.vysledok === 'ok') return;
    odchadza = false;
    formular.inert = false;
    if (odpoved?.vysledok === 'medzitym') await medzitym();
    else ulozit.focus({ preventScroll: true });
  }

  const ulozit = h('button', { id: 'ulozit', class: 'tlacidlo tlacidlo--zlte tlacidlo--siroke' }, 'Uložiť návrh');
  const formular = h(
    'form',
    { class: 'dve-stlpce', novalidate: true, onsubmit: (e: Event) => void uloz(e) },
    h(
      'div',
      { class: 'stlpec' },
      h('div', { class: zverejneny ? 'vymena' : 'vymena vymena--jeden' }, zverejneny && obal(obrazokSuboru(klucLetaku(zverejneny.id), zverejneny.cesta, true), '', 'Teraz na webe', cenyNaLetaku(zverejneny)), novyObal),
      oPozore,
      oSubore,
      chybaObrazka,
    ),
    h('div', { class: 'stlpec' }, pole('Názov', nazov), chybaNazvu, letakNemeniCeny(), spinacUkazat(coSoSkrytym('leták', letak?.novy !== false), () => ukazat, () => void (ukazat = !ukazat)), ulozit, zatialNic()),
  );
  ukazObal(cakaju && obrazokSuboru(klucLetaku(cakaju.id), cakaju.cesta, true), '');
  oSubore.replaceChildren(vyberObrazok.prvok);
  ukazPozor(pozorDoteraz);
  return {
    prvok: formular,
    neulozene: () => !odchadza && (obrazok !== null || (letak ? zapisy([[klucLetaku(id), uprava()]]).length > 0 : cistyText(nazov) !== '')),
    zrus: () => {
      vyberov++;
      otvoreny?.zavri();
    },
  };
}

const obrazovkaLetaku = (titul: string, podtitul: string, letak: StavLetaku | null): Obrazovka => {
  const { prvok, neulozene, zrus } = formularLetaku(letak);
  return { titul, podtitul, zalozka: 'web', spat: ['#letaky', 'Akciové letáky'], formular: true, neulozene, zrus, pas: pasZmien(), obsah: prvok };
};

export const obrazovkaLetak = (id: string) =>
  sUdajmi('Akciové letáky', () => {
    const letak = poZmene().letaky.find((l) => l.id === id);
    if (!letak) return obrazovkaLetaky();
    const teraz = naWebe().letaky.find((l) => l.id === id);
    return obrazovkaLetaku(letak.nazov, !teraz ? 'Ešte nie je na webe.' : teraz.skryty ? 'Na webe teraz nie je.' : 'Tento leták je na webe.', letak);
  });

export const obrazovkaNovyLetak = () => sUdajmi('Pridať leták', () => obrazovkaLetaku('Pridať leták', 'Na webe bude, až keď ho zverejníte.', null));

// --- Na obrazovku Zverejniť ---------------------------------------------------------------------------------

/** Obálka alebo leták k zmene; `kluc` je kľúč úpravy. */
export function obrazokZmeny(kluc: string): HTMLElement {
  const [druh, id] = kluc.split(':');
  const najdi = ({ skupiny, letaky }: ReturnType<typeof naWebe>) =>
    druh === 'letak' ? letaky.find((l) => l.id === id) : druh === 'katalog' ? skupiny.flatMap((s) => s.katalogy).find((k) => k.id === id) : skupiny.find((s) => s.id === id)?.katalogy.find((k) => !k.skryty);
  // Zmazaný už v návrhu nie je, ukáže sa ten, ktorý je zatiaľ na webe.
  const vec = najdi(poZmene()) ?? najdi(naWebe());
  if (!vec) return h('span', { class: 'mini mini--obalka' });
  return ukazka(druh === 'letak' ? klucLetaku(vec.id) : klucKatalogu(vec.id), vec.cesta, vec.skryty);
}

/** Koľko bude mať nahraté PDF po zmenšení, ešte nevieme; radšej nič než nesprávne číslo. */
const velkostNaWebe = (katalog: StavKatalogu) => (katalog.cesta && !katalogy.udaje[katalog.cesta] ? '' : `,\u00a0${velkostText(katalog.bajty).replace(' ', '\u00a0')}`);

/** Ako katalóg alebo leták uvidí zákazník. Skrytý ani poradie nemá čo ukázať. */
export function kartaPreZakaznika(kluc: string): HTMLElement | null {
  const { skupiny, letaky } = poZmene();
  const [druh, id] = kluc.split(':');
  if (druh === 'letak') {
    const letak = letaky.find((l) => l.id === id && !l.skryty);
    return letak ? h('div', { class: 'wk wk--letak' }, obrazokSuboru(kluc, letak.cesta, true)) : null;
  }
  const katalog = druh === 'katalog' && skupiny.flatMap((s) => s.katalogy).find((k) => k.id === id && !k.skryty);
  if (!katalog) return null;
  return h(
    'div',
    { class: 'wk wk--katalog' },
    obrazokSuboru(kluc, katalog.cesta, true),
    h('div', { class: 'wk__text' }, h('span', { class: 'male' }, [katalog.rok, rozsah(katalog).split(',')[0]].filter(Boolean).join(' · ')), h('b', null, katalog.nazov), katalog.popis && h('span', null, katalog.popis), h('span', { class: 'wk__stiahnut' }, `Stiahnuť katalóg (PDF${velkostNaWebe(katalog)})`)),
  );
}
