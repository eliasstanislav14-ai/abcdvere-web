/** CENY DVERÍ – zoznam modelov a úprava jedného modelu (záložka Web). */
import { dekoryRiadka, nazovZdroja, rozbal, slug, type ModelDveri } from '../lib/dvere-rozbal';
import { cenyRiadka, klucModelu, OBJEDNAVKA, stitokRiadka, uprav, type MiestoRiadka, type UpravaModelu, type UpravaRiadka, type Upravy } from '../lib/upravy';
import {
  citajCenu, euro, hodnotyRiadka, nazovCeny, nazovDostupnosti, nazovPonuky, podozriveCeny, rovnake, skratMena, spojUpravy, upravaZHodnot,
  type HodnotyRiadka, type Otazka,
} from '../lib/zmeny-cien';
import { urob } from './akcie';
import { sklonuj } from './data';
import { h, hlas, pole, spinac, tlacidloFormulara, vyber, type Dieta } from './dom';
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

function zoznam(zvoleny?: string): HTMLElement {
  const { modely } = pohladNaDvere();
  const zmenene = zmeneneModely();
  const obsah = h('div', { class: 'skupina-blok' });
  const pocet = h('p', { class: 'len-pre-citacky', role: 'status' });
  const filtre = h(
    'nav',
    { class: 'filtre', 'aria-label': 'Ktoré dvere ukázať' },
    FILTRE.map(([kluc, text]) => h('a', { class: 'filter', href: `#ceny/${kluc}`, 'data-filter': kluc }, `${text} ${modely.filter((model) => vyhovuje(model, kluc, zmenene)).length}`)),
  );

  function ukaz() {
    const slova = bezDiakritiky(hladane).split(' ').filter(Boolean);
    // Hľadá sa vo všetkých dverách, nech je zapnutý ktorýkoľvek filter.
    const najdene = modely.filter((model) =>
      slova.length > 0 ? slova.every((slovo) => ` ${bezDiakritiky(`${model.nazov} ${model.znacka}`)}`.includes(` ${slovo}`)) : vyhovuje(model, filter, zmenene),
    );
    const znacky = [...new Set(najdene.map((model) => model.znacka))];
    for (const odkaz of filtre.children) {
      if (slova.length === 0 && odkaz.getAttribute('data-filter') === filter) odkaz.setAttribute('aria-current', 'true');
      else odkaz.removeAttribute('aria-current');
    }
    pocet.textContent = slova.length > 0 ? `Našli sa ${sklonuj(najdene.length, 'model', 'modely', 'modelov')}.` : '';
    obsah.replaceChildren(
      ...znacky.map((znacka, i) =>
        h(
          'section',
          { class: 'skupina-blok', 'aria-labelledby': `znacka-${i}` },
          h('h2', { class: 'skupina', id: `znacka-${i}` }, znacka),
          h('div', null, najdene.filter((model) => model.znacka === znacka).map((model) => riadokModelu(model, zmenene, model.id === zvoleny))),
        ),
      ),
    );
    if (najdene.length === 0) obsah.append(h('p', { class: 'prazdne' }, slova.length > 0 ? 'Také dvere tu nie sú. Skúste iný názov.' : 'Zatiaľ ste nič nezmenili.'));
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
  /** Ako je to vo formulári. Ceny sa čítajú až z políčok. */
  hodnoty: HodnotyRiadka;
  polia: Map<string, { vstup: HTMLInputElement; oznam: HTMLElement }>;
}

/**
 * Zmeny vo formulári oproti úpravám, s ktorými sa otvoril. Keby medzitým to isté zmenil iný
 * správca, databáza to podľa `predtym` zistí a jeho zmenu neprepíše.
 */
function rozdiely(ponuky: Ponuka[], id: string, ukazat: boolean, upravy: Upravy): { kluc: string; hodnota: UpravaRiadka | UpravaModelu | null; predtym: UpravaRiadka | UpravaModelu | null }[] {
  return [
    ...ponuky.map(({ kluc, miesto, hodnoty }) => ({ kluc, hodnota: upravaZHodnot(miesto, hodnoty) as UpravaRiadka | UpravaModelu | null })),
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
    .map(([kluc, miesto]) => ({ kluc, miesto, dnes: hodnotyRiadka(subor, kluc, miesto, web.upravy), hodnoty: hodnotyRiadka(subor, kluc, miesto, upravy), polia: new Map() }));
  let ukazat = !upravy[klucModelu(model.id)];
  /** Ceny, ktoré majiteľ potvrdil, hoci vyzerajú ako preklep: „kluc/ceny.0/1790“. */
  const potvrdene = new Set<string>();
  /** Po prvom neúspešnom uložení sa políčka kontrolujú už pri písaní. */
  let kontrolujHned = false;

  const suhrn = h('div', { class: 'varovanie varovanie--cervene', role: 'alert', hidden: true });
  const nahlad = h('div', { class: 'nahlad nahlad--karty' });

  /** Prečíta ceny z políčok. Vráti, čo je zle napísané a na čo sa treba opýtať. */
  function precitaj(ponuka: Ponuka): { chyby: Map<string, string>; otazky: Map<string, Otazka> } {
    const chyby = new Map<string, string>();
    for (const [ktora, { vstup }] of ponuka.polia) {
      const cena = citajCenu(vstup.value);
      if (typeof cena === 'string') chyby.set(ktora, cena);
      else ponuka.hodnoty.ceny[ktora] = cena;
    }
    const otazky = podozriveCeny(ponuka.miesto, ponuka.dnes.ceny, ponuka.hodnoty.ceny);
    for (const ktora of otazky.keys()) {
      if (chyby.has(ktora) || potvrdene.has(`${ponuka.kluc}/${ktora}/${ponuka.hodnoty.ceny[ktora]}`)) otazky.delete(ktora);
    }
    return { chyby, otazky };
  }

  /** Ukáže pri políčkach chyby a otázky; vráti ich počet. */
  function skontroluj(): { chyby: number; otazky: number; prve: HTMLInputElement | null } {
    const spolu = { chyby: 0, otazky: 0, prve: null as HTMLInputElement | null };
    for (const ponuka of ponuky) {
      const { chyby, otazky } = precitaj(ponuka);
      spolu.chyby += chyby.size;
      spolu.otazky += otazky.size;
      for (const [ktora, { vstup, oznam }] of ponuka.polia) {
        const chyba = chyby.get(ktora);
        const otazka = otazky.get(ktora);
        if (chyba) vstup.setAttribute('aria-invalid', 'true');
        else vstup.removeAttribute('aria-invalid');
        if (chyba || otazka) spolu.prve ??= vstup;
        const potvrd = () => {
          potvrdene.add(`${ponuka.kluc}/${ktora}/${ponuka.hodnoty.ceny[ktora]}`);
          const ostava = skontroluj();
          suhrnChyb(ostava);
          // Posledná otázka je zodpovedaná – dokončí sa uloženie, ktoré majiteľ už chcel.
          if (ostava.prve) ostava.prve.focus();
          else formular.requestSubmit(ulozit);
        };
        oznam.replaceChildren(
          ...(chyba
            ? [h('p', { class: 'chyba' }, chyba)]
            : otazka
              ? [h('div', { class: 'varovanie' }, h('p', null, h('strong', null, otazka.nadpis), ` ${otazka.text}`), h('button', { type: 'button', class: 'tlacidlo', onclick: potvrd }, otazka.ano))]
              : []),
        );
      }
    }
    return spolu;
  }

  function suhrnChyb({ chyby, otazky }: { chyby: number; otazky: number }) {
    suhrn.hidden = chyby + otazky === 0;
    const veta = [chyby > 0 && `${sklonuj(chyby, 'cenu', 'ceny', 'cien')} opravte`, otazky > 0 && `${sklonuj(otazky, 'cenu', 'ceny', 'cien')} potvrďte`].filter(Boolean).join(' a ');
    suhrn.replaceChildren(h('h2', null, 'Ešte to nie je uložené'), h('p', null, `${veta}.`));
  }

  /** Náhľad karty podľa toho, čo je práve vo formulári. */
  function ukazNahlad() {
    const zmeny: Navrh = Object.fromEntries(rozdiely(ponuky, model.id, ukazat, upravy).map(({ kluc, hodnota }) => [kluc, hodnota]));
    // Stačí prepočítať rámčeky tohto modelu.
    const bloky = subor.bloky.filter((blok) => blok.modely.some((m) => slug(m.nazov) === model.id));
    const bude = rozbal(uprav({ ...subor, bloky, hlavnaStranka: [] }, spojUpravy(upravy, zmeny)).subor).find((m) => m.id === model.id);
    nahlad.replaceChildren(bude ? kartaWebu(bude) : h('p', null, 'Tieto dvere na webe nebudú.'));
  }

  function riadokCeny(ponuka: Ponuka, ktora: string): HTMLElement {
    const dnes = ponuka.dnes.ceny[ktora]!;
    const id = `${ponuka.kluc}-${ktora}`.replace(/[^a-z0-9-]/g, '-');
    const vstup = h('input', { id, inputmode: 'numeric', autocomplete: 'off', maxlength: 9, required: true, value: String(ponuka.hodnoty.ceny[ktora]), 'aria-describedby': `${id}-dnes ${id}-oznam` });
    const oznam = h('div', { id: `${id}-oznam`, class: 'cena-riadok__oznam' });
    const teraz = h('span', { class: 'male', id: `${id}-dnes` });
    const oznac = () => {
      const zmenena = citajCenu(vstup.value) !== dnes;
      vstup.toggleAttribute('data-zmenene', zmenena);
      teraz.textContent = zmenena ? `teraz na webe ${euro(dnes)}` : 'bez zmeny';
    };
    vstup.addEventListener('input', () => {
      oznac();
      if (kontrolujHned) suhrnChyb(skontroluj());
      else precitaj(ponuka);
      ukazNahlad();
    });
    ponuka.polia.set(ktora, { vstup, oznam });
    oznac();
    return h('div', { class: 'cena-riadok' }, h('div', null, h('label', { for: id }, nazovCeny(ponuka.miesto, ktora)), teraz), h('span', { class: 'cena-pole' }, vstup, h('span', { 'aria-hidden': 'true' }, '€')), oznam);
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
      cenyRiadka(riadok).map((cena) => riadokCeny(ponuka, cena.kluc)),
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
    kontrolujHned = true;
    const stav = skontroluj();
    suhrnChyb(stav);
    if (stav.prve) {
      stav.prve.focus({ preventScroll: true });
      // Aby bolo vidno aj vetu pod políčkom.
      stav.prve.closest('.cena-riadok')!.scrollIntoView({ block: 'center' });
      return;
    }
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
    suhrn,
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

  const zleNapisane = () => ponuky.some((ponuka) => precitaj(ponuka).chyby.size > 0);
  return { prvok: formular, neulozene: () => zleNapisane() || rozdiely(ponuky, model.id, ukazat, upravy).length > 0 };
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
