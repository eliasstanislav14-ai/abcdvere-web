/** ZÁLOŽKA WEB – úvod, zverejnenie zmien, jeho priebeh a história. Ceny sú v ceny.ts, katalógy a letáky v katalogy.ts. */
import { cesta } from '../lib/cesta';
import { coPotvrdit, jeKatalogova, klucKatalogu, klucLetaku } from '../lib/katalogy-upravy';
import type { Pozor } from '../lib/kontrola-pdf';
import { jeSofia, type Upravy } from '../lib/upravy';
import { popisZmien, rozdielyOdLetakov, rovnake, spojUpravy, vymenuj, type Zmena } from '../lib/zmeny-cien';
import { sVydanim } from '../lib/zmeny-katalogov';
import { urob, type Obrazovka } from './akcie';
import { kedy, sklonuj, velkePrve } from './data';
import { h, hlas, ikona, opytajSa, type Dieta } from './dom';
import { kartaPreZakaznika, obrazokZmeny } from './katalogy';
import { kartaSofie, obrazokSofie } from './sofia';
import { dvere, katalogyPodla, obrazokModelu, pohladNaDvere, stavZverejnenia, web, zmenyMedzi, type Web } from './web-data';
import { cakaZmien, kartaWebu, medzitym, mini, obnovWeb, sUdajmi } from './web-spolocne';

const malePrve = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);
/** Akuzatív: „zverejniť 1 zmenu · 3 zmeny · 5 zmien“. */
const zmienKoho = (pocet: number) => sklonuj(pocet, 'zmenu', 'zmeny', 'zmien');
const tlacidlo = (udalost: Event) => udalost.currentTarget as HTMLButtonElement;

// --- Úvod záložky ------------------------------------------------------------------------------

/** Keď posledné zverejnenie ešte nie je na internete. */
function priebehStrucne(): Dieta {
  const stav = stavZverejnenia();
  if (stav === 'hotove' || stav === 'nezname') return null;
  const [nadpis, text] = {
    caka: ['Nový web sa pripravuje', 'Zmeny budú na webe zvyčajne do 4 minút, niekedy to trvá dlhšie.'],
    nevyslo: ['Posledné zmeny sa nedostali na web', 'Nič sa nestratilo, dá sa to skúsiť znova.'],
    kluc: ['Zverejnenie teraz nejde', 'Dajte vedieť Stanislavovi. Vaše zmeny sú uložené a na web sa dostanú samy, zvyčajne do druhého dňa.'],
  }[stav] as [string, string];
  return h(
    'div',
    { class: `varovanie${stav === 'nevyslo' ? ' varovanie--cervene' : ''}` },
    h('h2', null, nadpis),
    h('p', null, text),
    h('a', { class: 'tlacidlo', href: '#zverejnenie' }, 'Pozrieť'),
  );
}

export const obrazovkaWeb = () =>
  sUdajmi('Ceny a katalógy', () => {
    const { zmeny, poZmene, upravy } = pohladNaDvere();
    const skladom = [...poZmene.values()].filter((model) => model.cenaOdSkladom).length;
    const { skupiny, letaky } = katalogyPodla(upravy);
    const katalogov = skupiny.flatMap((s) => s.katalogy).filter((k) => !k.skryty).length;
    const letakov = letaky.filter((l) => !l.skryty).length;
    const mena = [...new Set(zmeny.map((z) => z.nazov))];
    const riadok = (kam: string, nadpis: string, popis: string) =>
      h('a', { class: 'riadok', href: kam }, h('span', null, h('strong', null, nadpis), h('span', { class: 'male skrat' }, popis)), ikona('dalej'));
    return {
      titul: 'Ceny a katalógy',
      podtitul: `Naposledy zverejnené ${web.historia[0] ? kedy(web.historia[0].kedy) : denPovodnych()}`,
      zalozka: 'web',
      obsah: h(
        'div',
        { class: 'dve-stlpce' },
        h(
          'div',
          { class: 'stlpec' },
          priebehStrucne(),
          zmeny.length > 0 &&
            h(
              'div',
              { class: 'karta karta--nova' },
              h('h2', null, cakaZmien(zmeny.length)),
              h('p', null, `${mena.length > 4 ? `${mena.slice(0, 3).join(', ')} a ďalšie` : vymenuj(mena)}. Zákazníci zatiaľ vidia pôvodný stav.`),
              h('div', { class: 'karta__akcie' }, h('a', { class: 'tlacidlo tlacidlo--zlte', href: '#zverejnit' }, 'Pozrieť a zverejniť')),
            ),
          h(
            'div',
            null,
            riadok('#ceny', 'Ceny dverí', `${sklonuj(skladom, 'model', 'modely', 'modelov')} skladom, spolu ${poZmene.size}`),
            riadok('#katalogy', 'Katalógy a letáky', `${sklonuj(katalogov, 'katalóg', 'katalógy', 'katalógov')} a ${sklonuj(letakov, 'leták', 'letáky', 'letákov')}`),
          ),
        ),
        h(
          'section',
          { class: 'skupina-blok', 'aria-labelledby': 'zverejnene' },
          h('h2', { class: 'skupina', id: 'zverejnene' }, 'Čo sa zverejnilo'),
          h(
            'div',
            null,
            web.historia.slice(0, 3).map((v) => riadok('#historia', kedy(v.kedy), v.popis)),
            web.historia.length < 3 && riadok('#historia', denPovodnych(), povodneCeny()),
          ),
          h('p', { class: 'male' }, 'Každé zverejnenie sa sem zapíše a dá sa vrátiť.'),
        ),
      ),
    };
  });

// --- Zverejniť -----------------------------------------------------------------------------------

/** Koľko kariet ukázať na ukážku. */
const NAJVIAC_KARIET = 3;

/** `stav` = údaje, z ktorých je obrazovka nakreslená; na pozadí sa medzitým mohli zmeniť. */
async function zahod(zmena: Zmena, stav: Web, spustac: HTMLButtonElement) {
  const ano = await opytajSa({
    nadpis: `Zahodiť zmenu ${zmena.nazov}?`,
    text: h('p', null, 'Na webe ostane to, čo je tam teraz.'),
    ano: 'Áno, zahodiť',
    nebezpecne: true,
  });
  if (!ano) return;
  const { kluc } = zmena;
  const odpoved = await urob(
    'sprava_web_uloz',
    { zmeny: [{ kluc, hodnota: stav.upravy[kluc] ?? null, predtym: stav.navrh[kluc] ?? null }] },
    { hotovo: 'Zmena je zahodená', tlacidlo: spustac, obnov: obnovWeb },
  );
  if (odpoved?.vysledok === 'medzitym') await medzitym();
}

/**
 * Ceny v zlotých a súhlas výrobcu musí majiteľ pred zverejnením potvrdiť, pri každom súbore zvlášť.
 * Vráti, čo potvrdil, alebo null, keď zverejniť nechce. Bez toho zverejnenie odmietne aj databáza.
 */
async function potvrd(stare: Upravy, nove: Upravy): Promise<Pozor[] | null> {
  const { skupiny, letaky } = katalogyPodla(nove);
  const potvrdene: Pozor[] = [];
  for (const { kluc, pozor } of coPotvrdit(stare, nove)) {
    const letak = letaky.find((l) => klucLetaku(l.id) === kluc);
    const katalog = skupiny.flatMap((s) => s.katalogy).find((k) => klucKatalogu(k.id) === kluc);
    const nazov = letak ? `Leták ${letak.nazov}` : katalog ? sVydanim(katalog) : '';
    for (const co of pozor) {
      const ano = await opytajSa(
        co === 'zlote'
          ? { nadpis: `Tento ${letak ? 'leták' : 'katalóg'} má ceny v zlotých`, text: [h('p', null, h('strong', null, nazov)), h('p', null, 'Zákazníci ich uvidia. Naozaj zverejniť?')], ano: 'Áno, zverejniť', nie: 'Nezverejniť' }
          : { nadpis: 'Máte písomný súhlas výrobcu?', text: [h('p', null, h('strong', null, nazov)), h('p', null, 'Výrobca v ňom zakazuje zverejnenie na internete bez písomného súhlasu.')], ano: 'Áno, súhlas mám', nie: 'Nemám, nezverejniť' },
      );
      if (!ano) return null;
      potvrdene.push(co);
    }
  }
  return potvrdene;
}

async function zverejni(zmeny: Zmena[], stav: Web, spustac: HTMLButtonElement) {
  const potvrdene = await potvrd(stav.upravy, spojUpravy(stav.upravy, stav.navrh));
  if (!potvrdene) return;
  const odpoved = await urob(
    'sprava_web_zverejni',
    { navrh: stav.navrh, cislo: stav.cislo, popis: popisZmien(zmeny), potvrdene },
    { kam: '#zverejnenie', tlacidlo: spustac, obnov: obnovWeb },
  );
  if (odpoved?.vysledok === 'subor') hlas('Jeden z nahratých súborov už v úložisku nie je. Vyberte ho pri katalógu alebo letáku znova.', true);
  else if (odpoved && odpoved.vysledok !== 'ok') await medzitym();
}

function upozornenieNaLetaky(zmeny: Zmena[], upravy: Upravy): Dieta {
  const rozdiely = rozdielyOdLetakov(dvere.subor, zmeny, upravy);
  if (rozdiely.length === 0) return null;
  const veci = rozdiely.flatMap((r) => r.veci.map((v) => `${r.zdroj}: ${v.nazov} za ${v.naLetaku}, na webe bude ${v.naWebe}`));
  const letak = rozdiely.some((r) => r.jeLetak);
  const katalog = rozdiely.some((r) => !r.jeLetak);
  return h(
    'div',
    { class: 'varovanie' },
    h('p', null, h('strong', null, `${[letak && 'Na letáku', katalog && `${letak ? 'v' : 'V'} katalógu`].filter(Boolean).join(' a ')} ostane stará cena.`), ' Zákazník ju tam uvidí.'),
    h('ul', null, veci.slice(0, 5).map((vec) => h('li', null, vec)), veci.length > 5 && h('li', null, `a ďalšie: ${veci.length - 5}`)),
    letak && h('a', { class: 'tlacidlo', href: '#letaky' }, 'Vymeniť alebo skryť leták'),
  );
}

/** Pri zmene, ktorú bude treba pred zverejnením potvrdiť. */
const CO_POTVRDIT: Record<Pozor, string> = { zlote: 'Má ceny v zlotých, zákazníci ich uvidia.', suhlas: 'Treba písomný súhlas výrobcu.' };

const riadkyZmeny = (zmena: Zmena) =>
  zmena.riadky.map(({ co, bolo, bude }) => [
    co && h('span', { class: 'male' }, co),
    h('span', { class: 'z-na' }, bolo && [h('span', { class: 'len-pre-citacky' }, 'bolo '), h('span', { class: 'bolo' }, bolo), h('span', { class: 'len-pre-citacky' }, ' bude ')], bude),
  ]);

export const obrazovkaZverejnit = () =>
  sUdajmi('Zverejniť zmeny', () => {
    const { zmeny, upravy, poZmene, modely } = pohladNaDvere();
    const stav = web;
    const spolocne = { titul: 'Zverejniť zmeny', zalozka: 'web', spat: ['#web', 'Web'] } satisfies Partial<Obrazovka>;
    if (zmeny.length === 0) {
      return {
        ...spolocne,
        obsah: h(
          'div',
          { class: 'formular' },
          h('p', { class: 'prazdne' }, 'Nič nečaká na zverejnenie. Na webe je všetko, čo ste uložili.'),
          h('a', { class: 'tlacidlo', href: '#ceny' }, 'Upraviť ceny'),
        ),
      };
    }
    const obrazok = (zmena: Zmena) => {
      if (jeKatalogova(zmena.kluc)) return obrazokZmeny(zmena.kluc);
      if (jeSofia(zmena.kluc)) return mini(obrazokSofie(zmena.kluc));
      const model = modely.find((m) => m.id === zmena.modely[0]);
      return mini(model ? obrazokModelu(model) : '');
    };
    // Na ukážku jeden model z každej zmeny, potom cenník SOFIA, katalógy a letáky.
    const ukazaneModely = [...new Set(zmeny.flatMap((z) => z.modely.find((id) => poZmene.has(id)) ?? []))];
    const naPotvrdenie = new Map(coPotvrdit(web.upravy, upravy).map(({ kluc, pozor }) => [kluc, pozor]));
    const ukazky = [...ukazaneModely.map((id) => () => kartaWebu(poZmene.get(id)!)), ...(zmeny.some((z) => jeSofia(z.kluc)) ? [() => kartaSofie(upravy)] : []), ...zmeny.flatMap(({ kluc }) => (kartaPreZakaznika(kluc) ? [() => kartaPreZakaznika(kluc)] : []))];
    return {
      ...spolocne,
      podtitul: 'Pozrite si ich ešte raz. Zákazníci ich zatiaľ nevidia.',
      obsah: h(
        'div',
        { class: 'dve-stlpce zverejnit' },
        h(
          'div',
          { class: 'stlpec' },
          h(
            'section',
            { class: 'skupina-blok', 'aria-labelledby': 'co-sa-zmeni' },
            h('h2', { class: 'skupina', id: 'co-sa-zmeni' }, 'Čo sa zmení na webe'),
            h(
              'ul',
              null,
              zmeny.map((zmena) =>
                h(
                  'li',
                  { class: 'zmena' },
                  obrazok(zmena),
                  h(
                    'div',
                    null,
                    h('strong', null, zmena.nazov),
                    zmena.popis && h('span', { class: 'male' }, zmena.popis),
                    riadkyZmeny(zmena),
                    naPotvrdenie.get(zmena.kluc)?.map((co) => h('span', { class: 'z-pozor' }, CO_POTVRDIT[co])),
                    h(
                      'button',
                      { type: 'button', class: 'odkaz', onclick: (e: Event) => void zahod(zmena, stav, tlacidlo(e)) },
                      'Zahodiť túto zmenu',
                      h('span', { class: 'len-pre-citacky' }, ` – ${zmena.nazov}`),
                    ),
                  ),
                ),
              ),
            ),
          ),
          upozornenieNaLetaky(zmeny, upravy),
        ),
        h(
          'section',
          { class: 'skupina-blok', 'aria-labelledby': 'uvidi' },
          h('h2', { class: 'skupina', id: 'uvidi' }, 'Takto to uvidí zákazník'),
          h(
            'div',
            { class: 'nahlad nahlad--karty' },
            ukazky.length === 0 && h('p', null, zmeny.some((z) => !jeKatalogova(z.kluc)) ? 'Tieto dvere na webe nebudú.' : 'Na webe nepribudne nič nové.'),
            ukazky.slice(0, NAJVIAC_KARIET).map((karta) => karta()),
            ukazky.length > NAJVIAC_KARIET && h('p', { class: 'male' }, `a ďalšie: ${ukazky.length - NAJVIAC_KARIET}`),
          ),
        ),
        h(
          'div',
          { class: 'stlpec' },
          h(
            'div',
            { class: 'akcie-hore' },
            h(
              'button',
              { type: 'button', class: 'tlacidlo tlacidlo--zlte tlacidlo--siroke', onclick: (e: Event) => void zverejni(zmeny, stav, tlacidlo(e)) },
              `Zverejniť ${zmienKoho(zmeny.length)} na web`,
            ),
          ),
          h('p', { class: 'male' }, 'Na webe budú zvyčajne do 4 minút, niekedy to trvá dlhšie. Keby niečo nesedelo, dá sa to vrátiť späť.'),
        ),
      ),
    };
  });

/** Stránka, na ktorej je zverejnená zmena vidieť. */
function kamSaPozriet(zmeny: Zmena[]): string {
  const vsetky = (patri: (kluc: string) => boolean) => zmeny.length > 0 && zmeny.every((z) => patri(z.kluc));
  if (vsetky(jeKatalogova)) return 'katalogy/';
  if (vsetky(jeSofia)) return 'bezpecnostne-dvere-sofia/';
  // Zmena jediného modelu: vyhľadávač sa otvorí rovno na ňom, aj keď je to jeden z typov (Laurencia 3).
  const [model, ...dalsie] = new Set(zmeny.flatMap((z) => z.modely));
  return model && dalsie.length === 0 ? `skladom/?dvere=${model}` : 'skladom/';
}

// --- Priebeh zverejnenia --------------------------------------------------------------------------

const ZNAKY = { je: ['✓', 'hotové'], ide: ['', 'prebieha'], zle: ['!', 'nepodarilo sa'], este: ['', 'ešte nie'] } as const;
const krok = (stav: keyof typeof ZNAKY, text: string, podrobnosti?: string) =>
  h(
    'li',
    { class: stav },
    h('i', { 'aria-hidden': 'true' }, ZNAKY[stav][0]),
    h('span', null, text, h('span', { class: 'len-pre-citacky' }, ` – ${ZNAKY[stav][1]}`), podrobnosti && h('span', { class: 'male' }, podrobnosti)),
  );

async function skusZnova(udalost: Event) {
  const odpoved = await urob('sprava_web_znova', undefined, { tlacidlo: tlacidlo(udalost), obnov: obnovWeb });
  if (odpoved?.vysledok === 'ok') hlas('Skúšame to znova');
}

export const obrazovkaZverejnenie = () =>
  sUdajmi('Zverejnenie', () => {
    const [posledna, predosla] = web.historia;
    if (!posledna) return obrazovkaWeb();
    const obrazovka = (titul: string, podtitul: string, ...obsah: Dieta[]): Obrazovka => ({
      titul,
      podtitul,
      zalozka: 'web',
      spat: ['#web', 'Web'],
      obsah: h('div', { class: 'formular' }, obsah),
    });
    const ulozene = [krok('je', 'Zmeny sú uložené'), krok('je', 'Zmeny sú skontrolované')];
    const cas = velkePrve(kedy(posledna.kedy));
    const zverejnene = zmenyMedzi(predosla?.upravy ?? {}, posledna.upravy);

    switch (stavZverejnenia()) {
      case 'hotove':
        return obrazovka(
          'Je to na webe',
          cas,
          h(
            'div',
            { class: 'hotovo', role: 'status' },
            h('h2', null, `Zákazníci vidia ${zmienKoho(zverejnene.length)}`),
            h('p', null, posledna.popis),
          ),
          h(
            'div',
            { class: 'akcie-hore' },
            h('a', { class: 'tlacidlo', href: cesta(kamSaPozriet(zverejnene)), target: '_blank', rel: 'noopener' }, 'Otvoriť web'),
            !predosla?.chybaSubor && h('button', { type: 'button', class: 'tlacidlo tlacidlo--tiche', onclick: (e: Event) => void vrat(posledna.cislo - 1, tlacidlo(e)) }, 'Vrátiť späť'),
          ),
          h('p', { class: 'male' }, 'Kto mal web otvorený tesne predtým, uvidí zmeny najneskôr o 10 minút.'),
        );
      case 'kluc':
        return obrazovka(
          'Zverejnenie teraz nejde',
          cas,
          h(
            'div',
            { class: 'varovanie', role: 'status' },
            h('h2', null, 'Dajte vedieť Stanislavovi'),
            h('p', null, 'Vaše zmeny sú uložené, nič sa nestratilo. Na web sa dostanú samy, zvyčajne do druhého dňa.'),
          ),
          h('button', { type: 'button', class: 'tlacidlo tlacidlo--tiche', onclick: (e: Event) => void skusZnova(e) }, 'Skúsiť znova'),
          h('p', { class: 'male' }, 'Pre Stanislava: treba obnoviť kľúč na zverejňovanie, postup je v návode.'),
        );
      case 'nevyslo':
        return obrazovka(
          'Nepodarilo sa zverejniť',
          cas,
          h(
            'div',
            { class: 'varovanie varovanie--cervene', role: 'alert' },
            h('h2', null, 'Web ostal taký, ako bol'),
            h('p', null, 'Zákazníci vidia to, čo predtým. Vaše zmeny sú uložené, nič sa nestratilo.'),
          ),
          h('ul', { class: 'kroky' }, ulozene, krok('zle', 'Nový web sa nepripravil', 'Služba, ktorá ho pripravuje, neodpovedá.')),
          h('div', { class: 'akcie-hore' }, h('button', { type: 'button', class: 'tlacidlo tlacidlo--zlte tlacidlo--siroke', onclick: (e: Event) => void skusZnova(e) }, 'Skúsiť znova')),
          h('p', { class: 'male' }, 'Ak to nepôjde ani teraz, web to do druhého dňa skúsi sám. Keby tam zmeny neboli ani potom, dajte vedieť Stanislavovi.'),
        );
      default:
        return obrazovka(
          'Zverejňujem…',
          'Zvyčajne to trvá do 4 minút, niekedy dlhšie.',
          h('ul', { class: 'kroky' }, ulozene, krok('ide', 'Pripravuje sa nový web'), krok('este', 'Na webe')),
          h('p', { class: 'male' }, 'Správu môžete pokojne zavrieť, dokončí sa to aj bez vás.'),
        );
    }
  });

// --- História ---------------------------------------------------------------------------------------

/** '2026-12-09' → '9. 12. 2026' – odkedy platí pôvodný stav. */
const denPovodnych = () => dvere.subor.aktualizovane.split('-').map(Number).reverse().join('. ');
const povodneCeny = () => `Pôvodné ceny z letákov a z katalógu ${dvere.subor.vydanieKatalogu.replace('Akciový katalóg ', '')}`;

const verzia = (cislo: number) => web.historia.find((v) => v.cislo === cislo);
const upravyVerzie = (cislo: number): Upravy | undefined => (cislo === 0 ? {} : verzia(cislo)?.upravy);
/** „14. 12. 2026 o 14:32“ – v histórii vždy celý dátum, nie „dnes“. */
function casVerzie(cislo: number): string {
  const v = verzia(cislo);
  if (!v) return denPovodnych();
  const cast = (moznosti: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('sk', { timeZone: 'Europe/Bratislava', ...moznosti }).format(new Date(v.kedy));
  return `${cast({ day: 'numeric', month: 'numeric', year: 'numeric' })} o ${cast({ hour: 'numeric', minute: '2-digit' })}`;
}

async function vrat(kam: number, spustac: HTMLButtonElement) {
  const { cislo } = web;
  const ciel = upravyVerzie(kam);
  if (!ciel) return;
  const zmeny = zmenyMedzi(web.upravy, ciel);
  const riadok = (z: Zmena) => `${z.nazov}: ${vymenuj(z.riadky.map((r) => (r.bolo ? `${r.bolo} → ${r.bude}` : malePrve(r.bude))))}`;
  const ano = await opytajSa({
    nadpis: `Vrátiť web na stav z ${casVerzie(kam)}?`,
    text: [h('p', null, 'Zmení sa toto:'), h('ul', null, zmeny.slice(0, 8).map((z) => h('li', null, riadok(z))), zmeny.length > 8 && h('li', null, `a ďalšie: ${zmeny.length - 8}`))],
    ano: 'Áno, vrátiť a zverejniť',
  });
  if (!ano) return;
  const potvrdene = await potvrd(web.upravy, ciel);
  if (!potvrdene) return;
  const odpoved = await urob(
    'sprava_web_vrat',
    { kam, cislo, potvrdene, popis: `Vrátené na stav z ${casVerzie(kam)}` },
    { kam: '#zverejnenie', tlacidlo: spustac, obnov: obnovWeb },
  );
  if (odpoved?.vysledok === 'subor') hlas('Na tento stav sa vrátiť nedá, jeho PDF už nie je uložené.', true);
  else if (odpoved && odpoved.vysledok !== 'ok') await medzitym();
}

export const obrazovkaHistoria = () =>
  sUdajmi('Čo sa zverejnilo', () => {
    const riadok = (cislo: number, nadpis: string, popis: string) =>
      h(
        'li',
        { class: 'riadok' },
        h('span', null, h('strong', null, nadpis), h('span', { class: 'male' }, popis)),
        cislo === web.cislo && h('span', { class: 'znacka' }, stavZverejnenia() === 'hotove' ? 'teraz' : 'ešte nie je na webe'),
        verzia(cislo)?.chybaSubor
          ? h('span', { class: 'male riadok__pod' }, 'Vrátiť sa nedá, vtedajšie PDF už nie je uložené.')
          : !rovnake(upravyVerzie(cislo), web.upravy) &&
          h(
            'span',
            { class: 'riadok__akcie' },
            h('button', { type: 'button', class: 'odkaz', onclick: (e: Event) => void vrat(cislo, tlacidlo(e)) }, 'Vrátiť', h('span', { class: 'len-pre-citacky' }, ` web na stav: ${nadpis}`)),
          ),
      );
    return {
      titul: 'Čo sa zverejnilo',
      podtitul: 'Web sa dá vrátiť na ktorýkoľvek z týchto stavov.',
      zalozka: 'web',
      spat: ['#web', 'Web'],
      obsah: h(
        'div',
        { class: 'formular' },
        priebehStrucne(),
        h('ul', null, web.historia.map((v) => riadok(v.cislo, `${casVerzie(v.cislo)}, ${v.kto}`, v.popis)), riadok(0, denPovodnych(), povodneCeny())),
      ),
    };
  });
