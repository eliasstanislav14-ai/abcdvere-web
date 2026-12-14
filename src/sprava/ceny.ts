/** CENY DVERÍ – zoznam modelov a úprava jedného modelu (záložka Web). */
import { dekoryRiadka, nazovZdroja, rozbal, slug, type ModelDveri } from '../lib/dvere-rozbal';
import { doRodin, type Rodina } from '../lib/rodiny';
import { cenyRiadka, klucModelu, OBJEDNAVKA, stitokRiadka, uprav, type MiestoRiadka, type Uprava, type Upravy } from '../lib/upravy';
import {
  euro, hodnotyRiadka, nazovCeny, nazovDostupnosti, nazovPonuky, podozriveCeny, rovnake, skratMena, spojUpravy, upravaZHodnot, type HodnotyRiadka,
} from '../lib/zmeny-cien';
import { urob } from './akcie';
import { cenovePolia } from './cenove-polia';
import { sklonuj } from './data';
import { h, hlas, ikona, pole, spinac, tlacidloFormulara, vyber, type Dieta } from './dom';
import { riadokSofie } from './sofia';
import { cenaOd, dvere, obrazokModelu, pohladNaDvere, vzorka, web, type Navrh } from './web-data';
import { kartaWebu, medzitym, mini, obnovWeb, pasZmien, sUdajmi, typDveri, vzorky } from './web-spolocne';

// --- Zoznam ------------------------------------------------------------------------------------

const FILTRE = [
  ['skladom', 'Skladom'],
  ['objednavka', 'Na objednávku'],
  ['zmenene', 'Zmenené'],
] as const;
type Filter = (typeof FILTRE)[number][0];

/** Naposledy zvolený filter a hľadaný text – ostanú aj po návrate z detailu. */
let filter: Filter = 'skladom';
let hladane = '';
/** Rodiny, ktoré si majiteľ otvoril (Laurencia 1 – 6) – ostanú otvorené aj po návrate z detailu. */
const otvorene = new Set<string>();

const bezDiakritiky = (text: string) => slug(text).replaceAll('-', ' ');
const dekorovModelu = (model: ModelDveri) => new Set(model.ponuky.flatMap((ponuka) => ponuka.dekory.map((dekor) => dekor.id))).size;

/** Modely, ktorých sa týkajú nezverejnené zmeny. */
const zmeneneModely = () => new Set(pohladNaDvere().zmeny.flatMap((zmena) => zmena.modely));

function vyhovuje(model: ModelDveri, podla: Filter, zmenene: Set<string>): boolean {
  if (podla === 'zmenene') return zmenene.has(model.id);
  return model.ponuky.some((ponuka) => ponuka.dostupnost === podla);
}

function riadokModelu(model: ModelDveri, zmenene: Set<string>, zvoleny: boolean): HTMLElement {
  const { naWebe, poZmene } = pohladNaDvere();
  const dnes = naWebe.get(model.id);
  const bude = poZmene.get(model.id);
  const [staraCena, novaCena] = [dnes && cenaOd(dnes), cenaOd(bude ?? model)];
  const ineCeny = staraCena !== undefined && bude !== undefined && staraCena !== novaCena;
  const znacka = !bude ? (dnes ? 'skryje sa' : 'skryté') : !dnes ? 'znova na webe' : ineCeny ? 'zmenená cena' : zmenene.has(model.id) ? 'zmenené' : '';
  return h(
    'a',
    { class: 'riadok riadok--obr', href: `#cena/${model.id}`, 'aria-current': zvoleny && 'true' },
    mini(obrazokModelu(model), !bude),
    h(
      'span',
      null,
      h('strong', null, model.nazov),
      h('span', { class: 'male' }, sklonuj(dekorovModelu(model), 'dekor', 'dekory', 'dekorov')),
      znacka && h('span', { class: `znacka${znacka === 'skryté' ? '' : ' znacka--zmenene'}` }, znacka),
    ),
    h(
      'span',
      { class: 'cena-vpravo' },
      ineCeny && h('span', { class: 'male bolo' }, h('span', { class: 'len-pre-citacky' }, 'bolo '), euro(staraCena)),
      h('strong', null, `od ${euro(novaCena)}`),
    ),
  );
}

/**
 * Modely jednej rodiny pod spoločným riadkom, tak ako ich na webe uvidí zákazník na jednej karte.
 * Cena sa mení vždy pri konkrétnom type.
 */
function riadokRodiny(rodina: Rodina, zmenene: Set<string>, zvoleny: string | undefined, otvor: boolean): HTMLElement {
  const { naWebe, poZmene } = pohladNaDvere();
  const cena = Math.min(...rodina.typy.map((model) => cenaOd(poZmene.get(model.id) ?? model)));
  const jeTu = rodina.typy.some((model) => model.id === zvoleny);
  const skryte = rodina.typy.filter((model) => !poZmene.has(model.id) && !naWebe.has(model.id)).length;
  return h(
    'details',
    { class: 'rodina', open: otvor || jeTu || otvorene.has(rodina.id) },
    h(
      'summary',
      {
        class: 'riadok riadok--obr',
        // Pamätá si len to, čo majiteľ otvoril sám; pri hľadaní sa rodiny otvárajú samy.
        onclick: (e: Event) => {
          if ((e.currentTarget as HTMLElement).closest('details')!.open) otvorene.delete(rodina.id);
          else otvorene.add(rodina.id);
        },
      },
      mini(obrazokModelu(rodina.typy[0]!)),
      h(
        'span',
        null,
        h('strong', null, rodina.nazov),
        h('span', { class: 'male' }, `${sklonuj(rodina.typy.length, 'typ', 'typy', 'typov')}${skryte > 0 ? `, ${sklonuj(skryte, 'skrytý', 'skryté', 'skrytých')}` : ''}`),
        rodina.typy.some((model) => zmenene.has(model.id)) && h('span', { class: 'znacka znacka--zmenene' }, 'zmenené'),
      ),
      h('span', { class: 'cena-vpravo' }, h('strong', null, `od ${euro(cena)}`)),
      ikona('dalej'),
    ),
    h('div', { class: 'rodina__typy' }, rodina.typy.map((model) => riadokModelu(model, zmenene, model.id === zvoleny))),
  );
}

function zoznam(zvoleny?: string): HTMLElement {
  const { modely } = pohladNaDvere();
  const zmenene = zmeneneModely();
  const obsah = h('div', { class: 'skupina-blok' });
  const pocet = h('p', { class: 'len-pre-citacky', role: 'status' });
  const sofia = riadokSofie();
  const filtre = h(
    'nav',
    { class: 'filtre', 'aria-label': 'Ktoré dvere ukázať' },
    FILTRE.map(([kluc, text]) => h('a', { class: 'filter', href: `#ceny/${kluc}`, 'data-filter': kluc }, `${text} ${modely.filter((model) => vyhovuje(model, kluc, zmenene)).length}`)),
  );

  function ukaz() {
    const slova = bezDiakritiky(hladane).split(' ').filter(Boolean);
    // Hľadá sa vo všetkých dverách, nech je zapnutý ktorýkoľvek filter.
    const maSlova = (text: string) => slova.every((slovo) => ` ${bezDiakritiky(text)}`.includes(` ${slovo}`));
    const najdene = modely.filter((model) => (slova.length > 0 ? maSlova(`${model.nazov} ${model.znacka}`) : vyhovuje(model, filter, zmenene)));
    sofia.hidden = !maSlova(dvere.sofia.subor.nazov);
    const znacky = [...new Set(najdene.map((model) => model.znacka))];
    for (const odkaz of filtre.children) {
      if (slova.length === 0 && odkaz.getAttribute('data-filter') === filter) odkaz.setAttribute('aria-current', 'true');
      else odkaz.removeAttribute('aria-current');
    }
    pocet.textContent = slova.length > 0 ? `Našli sa ${sklonuj(najdene.length + (sofia.hidden ? 0 : 1), 'model', 'modely', 'modelov')}.` : '';
    obsah.replaceChildren(
      ...znacky.map((znacka, i) =>
        h(
          'section',
          { class: 'skupina-blok', 'aria-labelledby': `znacka-${i}` },
          h('h2', { class: 'skupina', id: `znacka-${i}` }, znacka),
          h(
            'div',
            null,
            // Keď z rodiny vyhovuje len jeden typ, ukáže sa rovno on.
            doRodin(dvere.subor.rodiny, najdene.filter((model) => model.znacka === znacka)).map((rodina) =>
              rodina.typy.length > 1
                ? riadokRodiny(rodina, zmenene, zvoleny, slova.length > 0 || filter === 'zmenene')
                : riadokModelu(rodina.typy[0]!, zmenene, rodina.typy[0]!.id === zvoleny),
            ),
          ),
        ),
      ),
    );
    if (najdene.length === 0 && slova.length === 0) obsah.append(h('p', { class: 'prazdne' }, 'Pri týchto dverách ste zatiaľ nič nezmenili.'));
    else if (najdene.length === 0 && sofia.hidden) obsah.append(h('p', { class: 'prazdne' }, 'Také dvere tu nie sú. Skúste iný názov.'));
  }
  ukaz();

  const hladaj = (e: Event) => {
    hladane = (e.currentTarget as HTMLInputElement).value;
    ukaz();
  };
  return h(
    'div',
    { class: 'skupina-blok zoznam' },
    h(
      'div',
      { class: 'hladat' },
      h('label', { class: 'len-pre-citacky', for: 'hladat' }, 'Hľadať model'),
      h('input', { id: 'hladat', type: 'search', value: hladane, placeholder: 'Hľadať model, napríklad Kleopatra', autocomplete: 'off', enterkeyhint: 'search', oninput: hladaj }),
    ),
    sofia,
    filtre,
    pocet,
    obsah,
  );
}

export const obrazovkaCeny = (zvolenyFilter: string) =>
  sUdajmi('Ceny dverí', () => {
    const novy = FILTRE.find(([kluc]) => kluc === zvolenyFilter)?.[0];
    if (novy) {
      filter = novy;
      hladane = '';
    }
    return {
      titul: 'Ceny dverí',
      podtitul: 'Vyberte dvere, ktoré chcete upraviť.',
      zalozka: 'web',
      spat: ['#web', 'Web'],
      pas: pasZmien(),
      obsah: h('div', { class: 'dve-stlpce' }, zoznam()),
    };
  });

// --- Úprava modelu -------------------------------------------------------------------------------

interface Ponuka {
  kluc: string;
  miesto: MiestoRiadka;
  /** Ako je to na webe teraz. */
  dnes: HodnotyRiadka;
  /** Ako je to vo formulári. */
  hodnoty: HodnotyRiadka;
}

/**
 * Zmeny vo formulári oproti úpravám, s ktorými sa otvoril. Keby medzitým to isté zmenil iný
 * správca, databáza to podľa `predtym` zistí a jeho zmenu neprepíše.
 */
function rozdiely(ponuky: Ponuka[], id: string, ukazat: boolean, upravy: Upravy): { kluc: string; hodnota: Uprava | null; predtym: Uprava | null }[] {
  return [
    ...ponuky.map(({ kluc, miesto, hodnoty }) => ({ kluc, hodnota: upravaZHodnot(miesto, hodnoty) as Uprava | null })),
    { kluc: klucModelu(id), hodnota: ukazat ? null : ({ skryty: true } as const) },
  ]
    .map((zmena) => ({ ...zmena, predtym: upravy[zmena.kluc] ?? null }))
    .filter(({ hodnota, predtym }) => !rovnake(hodnota, predtym));
}

function formularModelu(model: ModelDveri): { prvok: HTMLElement; neulozene: () => boolean } {
  const { subor } = dvere;
  const { miesta, upravy } = pohladNaDvere();
  const ponuky: Ponuka[] = [...miesta]
    .filter(([, { blok }]) => blok.modely.some((m) => slug(m.nazov) === model.id))
    .map(([kluc, miesto]) => ({ kluc, miesto, dnes: hodnotyRiadka(subor, kluc, miesto, web.upravy), hodnoty: hodnotyRiadka(subor, kluc, miesto, upravy) }));
  let ukazat = !upravy[klucModelu(model.id)];
  const nahlad = h('div', { class: 'nahlad nahlad--karty' });

  const podlaKluca = new Map(ponuky.map((ponuka) => [ponuka.kluc, ponuka]));
  const polia = cenovePolia({
    otazky: (kluc) => {
      const { miesto, dnes, hodnoty } = podlaKluca.get(kluc)!;
      return podozriveCeny(miesto, dnes.ceny, hodnoty.ceny);
    },
    priZmene: () => ukazNahlad(),
    uloz: () => formular.requestSubmit(ulozit),
  });

  /** Náhľad karty podľa toho, čo je práve vo formulári. */
  function ukazNahlad() {
    const zmeny: Navrh = Object.fromEntries(rozdiely(ponuky, model.id, ukazat, upravy).map(({ kluc, hodnota }) => [kluc, hodnota]));
    // Stačí prepočítať rámčeky tohto modelu.
    const bloky = subor.bloky.filter((blok) => blok.modely.some((m) => slug(m.nazov) === model.id));
    const bude = rozbal(uprav({ ...subor, bloky, hlavnaStranka: [] }, spojUpravy(upravy, zmeny)).subor).find((m) => m.id === model.id);
    nahlad.replaceChildren(bude ? kartaWebu(bude) : h('p', null, 'Tieto dvere na webe nebudú.'));
  }

  function kartaPonuky(ponuka: Ponuka): HTMLElement {
    const { blok, riadok } = ponuka.miesto;
    const { hodnoty } = ponuka;
    const id = `ponuka-${ponuky.indexOf(ponuka)}`;
    const dekory = dekoryRiadka(subor, riadok, blok.zdroj);
    const zmenene = !rovnake(upravy[ponuka.kluc] ?? null, web.upravy[ponuka.kluc] ?? null);
    const dekorVolba = (dekor: (typeof dekory)[number]) =>
      h(
        'label',
        { class: 'volba' },
        h('input', {
          type: 'checkbox',
          checked: !hodnoty.skryte.includes(dekor.id),
          onchange: (e: Event) => {
            const ukaz = (e.currentTarget as HTMLInputElement).checked;
            // Poradie podľa katalógu, aby sa zapnutie a vypnutie toho istého nerátalo ako zmena.
            hodnoty.skryte = dekory.map((d) => d.id).filter((d) => (d === dekor.id ? !ukaz : hodnoty.skryte.includes(d)));
            ukazNahlad();
          },
        }),
        vzorka(dekor) && h('img', { src: vzorka(dekor), alt: '', loading: 'lazy' }),
        dekor.nazov,
      );
    return h(
      'section',
      { class: 'ponuka', 'data-zmenena': zmenene, 'aria-labelledby': id },
      h(
        'div',
        null,
        vzorky(dekory.slice(0, 12).map(vzorka)),
        h('h3', { id }, nazovPonuky(subor, blok, riadok)),
        h('p', { class: 'male' }, `${nazovDostupnosti(subor, ponuka.dnes.dostupnost)}. Cena podľa: ${nazovZdroja(subor, blok)}`),
      ),
      cenyRiadka(riadok).map((cena) => polia.riadok({ kluc: ponuka.kluc, dnes: ponuka.dnes.ceny, ceny: hodnoty.ceny }, cena.kluc, nazovCeny(ponuka.miesto, cena.kluc))),
      h(
        'details',
        { class: 'viac' },
        h('summary', null, `${stitokRiadka(riadok)}, dostupnosť a dekory`),
        h(
          'label',
          { class: 'volba' },
          h('input', { type: 'checkbox', checked: hodnoty.stitok, onchange: (e: Event) => { hodnoty.stitok = (e.currentTarget as HTMLInputElement).checked; } }),
          `Štítok „${stitokRiadka(riadok)}“`,
        ),
        pole(
          'Dostupnosť',
          vyber([...Object.keys(subor.lehoty.skladom), OBJEDNAVKA].map((hodnota) => [hodnota, nazovDostupnosti(subor, hodnota)] as const), hodnoty.dostupnost, {
            onchange: (e: Event) => {
              hodnoty.dostupnost = (e.currentTarget as HTMLSelectElement).value;
              ukazNahlad();
            },
          }),
        ),
        h('fieldset', { class: 'pole' }, h('legend', null, 'Ktoré dekory ukázať na webe'), dekory.map(dekorVolba)),
      ),
    );
  }

  /** Ponuky po rámčekoch; pri spoločnom rámčeku sa povie, že cena platí pre viac modelov. */
  const ramceky = [...new Set(ponuky.map((ponuka) => ponuka.miesto.blok))].map((blok): Dieta => [
    blok.modely.length > 1 &&
      h(
        'p',
        { class: 'spolocna-cena' },
        `Spoločná cena pre ${blok.modely.length} ${blok.modely.length < 5 ? 'modely' : 'modelov'}: ${skratMena(blok.modely.map((m) => m.nazov))}. Zmena sa prejaví pri všetkých, tak ako v katalógu.`,
      ),
    ponuky.filter((ponuka) => ponuka.miesto.blok === blok).map(kartaPonuky),
  ]);

  async function uloz(udalost: Event) {
    udalost.preventDefault();
    if (!polia.pripravene()) return;
    const zmeny = rozdiely(ponuky, model.id, ukazat, upravy);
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
    { class: 'stlpec', novalidate: true, onsubmit: (e: Event) => void uloz(e) },
    polia.suhrn,
    ramceky,
    h(
      'div',
      { class: 'nast nast--spinac' },
      h('div', null, h('strong', { id: 'ukazat-nazov' }, 'Ukázať tieto dvere na webe'), h('p', { class: 'male' }, 'Vypnite, keď je model vypredaný.')),
      spinac('ukazat', 'ukazat-nazov', ukazat, (e) => {
        ukazat = !ukazat;
        (e.currentTarget as HTMLElement).setAttribute('aria-checked', String(ukazat));
        ukazNahlad();
      }),
    ),
    h('section', { class: 'skupina-blok', 'aria-labelledby': 'nahlad-nadpis' }, h('h2', { class: 'skupina', id: 'nahlad-nadpis' }, 'Takto to uvidí zákazník'), nahlad),
    ulozit,
    h('p', { class: 'male' }, 'Na webe sa zatiaľ nič nezmení. Zmeny zverejníte naraz, keď budete mať hotovo.'),
  );
  ukazNahlad();

  return { prvok: formular, neulozene: () => polia.zleNapisane() || rozdiely(ponuky, model.id, ukazat, upravy).length > 0 };
}

export const obrazovkaCena = (id: string) =>
  sUdajmi('Ceny dverí', () => {
    const { modely, hlavnaStranka } = pohladNaDvere();
    const model = modely.find((m) => m.id === id);
    if (!model) return obrazovkaCeny('');
    const { prvok, neulozene } = formularModelu(model);
    const popis = [model.znacka, typDveri(model)].filter(Boolean).join(', ');
    return {
      titul: model.nazov,
      podtitul: `${popis}.${hlavnaStranka.has(model.id) ? ' Sú aj na hlavnej stránke.' : ''}`,
      zalozka: 'web',
      spat: ['#ceny', 'Ceny dverí'],
      formular: true,
      neulozene,
      pas: pasZmien(),
      obsah: h('div', { class: 'dve-stlpce s-detailom' }, zoznam(model.id), prvok),
    };
  });
