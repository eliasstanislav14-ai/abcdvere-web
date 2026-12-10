/** OBRAZOVKA HODINY A DOVOLENKA – bežné hodiny a výnimky s náhľadom, ako to uvidí zákazník (6.8). */
import { firma } from '../data/firma';
import { riadkyHodin } from '../lib/hodiny-web';
import { DNI_OD_PONDELKA, NAZOV_DNA, stavOtvorenia } from '../lib/otvorene';
import { najblizsiaVynimka, popisVynimky, vynimkaDna, type Vynimka } from '../lib/vynimky';
import { urob, type Obrazovka } from './akcie';
import { denKratko, dnes, hodiny, jeBuduca, minuty, naCas, platne, sklonuj, u, velkePrve, type Rezervacia, type VynimkaSpravy } from './data';
import { h, nacas, opytajSa, pole, prepinac, tlacidloFormulara } from './dom';

const naVynimku = (v: VynimkaSpravy): Vynimka => ({
  od: v.od,
  do: v.do,
  otvorene: v.otvorene,
  hodiny: v.otvorene && v.casOd && v.casDo ? { od: v.casOd, do: v.casDo } : null,
  oznam: v.oznam,
});

/** Návštevy, ktoré sa do výnimky nezmestia: celý deň zatvorené, alebo mimo jej hodín. */
const ohrozene = (v: Vynimka): Rezervacia[] =>
  platne().filter(
    (r) =>
      jeBuduca(r) &&
      r.den >= v.od &&
      r.den <= v.do &&
      (!v.hodiny || minuty(r.cas) < minuty(v.hodiny.od) || minuty(r.cas) + r.dlzka > minuty(v.hodiny.do)),
  );

async function zrusOhrozene(rezervacie: Rezervacia[], tlacidlo: HTMLButtonElement) {
  const suhlas = await opytajSa({
    nadpis: `Naozaj zrušiť ${sklonuj(rezervacie.length, 'návštevu', 'návštevy', 'návštev')}?`,
    text: [
      h('p', null, 'Zákazníci správu nedostanú, zavolajte im. ', h('strong', null, 'Späť sa to vrátiť nedá.')),
      h('ul', null, rezervacie.map((r) => h('li', null, `${denKratko(r.den)} o ${r.cas} – ${r.meno}${r.telefon ? `, ${r.telefon}` : ''}`))),
    ],
    ano: 'Áno, zrušiť',
    nebezpecne: true,
  });
  if (suhlas) await urob('sprava_zrus_rezervacie', { id: rezervacie.map((r) => r.id) }, { hotovo: 'Zrušené. Nezabudnite zákazníkom zavolať.', tlacidlo });
}

async function zmazVynimku(v: VynimkaSpravy, popis: string, tlacidlo: HTMLButtonElement) {
  const suhlas = await opytajSa({
    nadpis: `Zmazať výnimku ${popis}?`,
    text: h('p', null, 'V tie dni budú znova platiť bežné otváracie hodiny.'),
    ano: 'Áno, zmazať',
    nebezpecne: true,
  });
  if (suhlas) await urob('sprava_zmaz_vynimku', { id: v.id }, { hotovo: 'Výnimka je zmazaná', kam: '#hodiny', tlacidlo });
}

// --- Výnimka s náhľadom ----------------------------------------------------------------------

function castVynimka(upravovana: VynimkaSpravy | null): { formular: HTMLElement; nahlad: HTMLElement } {
  let otvorene = upravovana?.otvorene ?? false;
  const od = h('input', { type: 'date', required: true, value: upravovana?.od ?? '', min: upravovana ? null : dnes() });
  const koniec = h('input', { type: 'date', required: true, value: upravovana?.do ?? '' });
  const casOd = h('input', { type: 'time', value: upravovana?.casOd && nacas(upravovana.casOd) });
  const casDo = h('input', { type: 'time', value: upravovana?.casDo && nacas(upravovana.casDo) });
  const oznam = h('input', { maxlength: 240, value: upravovana?.oznam, autocomplete: 'off' });
  const casy = h('div', { class: 'vedla' }, pole('Otvorené od', casOd), pole('Do', casDo));
  const varovanie = h('div', { class: 'varovanie', role: 'status', hidden: true });
  const nahlad = h('section', { class: 'skupina-blok' });

  /** Výnimka, ako je práve vyplnená; null, kým nie je úplná. */
  function rozpisana(): Vynimka | null {
    if (!od.value || (otvorene && (!casOd.value || !casDo.value))) return null;
    return {
      od: od.value,
      do: koniec.value >= od.value ? koniec.value : od.value,
      otvorene,
      hodiny: otvorene ? { od: naCas(minuty(casOd.value)), do: naCas(minuty(casDo.value)) } : null,
      oznam: oznam.value.trim(),
    };
  }

  function ukazVarovanie(nova: Vynimka | null) {
    const zasiahnute = nova ? ohrozene(nova) : [];
    varovanie.hidden = zasiahnute.length === 0;
    varovanie.replaceChildren(
      h('strong', null, `Na tieto dni už máte: ${sklonuj(zasiahnute.length, 'návšteva', 'návštevy', 'návštev')}`),
      ...zasiahnute.map((r) => h('a', { href: `#rezervacia/${r.id}` }, `${velkePrve(denKratko(r.den))} o ${r.cas} – ${r.meno}`)),
      h(
        'button',
        { type: 'button', class: 'tlacidlo tlacidlo--nebezpecne', onclick: (e: Event) => void zrusOhrozene(zasiahnute, e.currentTarget as HTMLButtonElement) },
        'Zrušiť tieto návštevy',
      ),
    );
  }

  /** Náhľad: ako web vyzerá v prvý deň výnimky okolo obeda (keď nič nie je rozpísané, dnes). */
  function ukazNahlad(nova: Vynimka | null) {
    // Poradie podľa čísla: pri prekrytí platí novšia výnimka – rovnako ako na webe.
    const vsetky = [...u.vynimky].sort((a, b) => a.id - b.id).flatMap((v) => (v.id !== upravovana?.id ? [naVynimku(v)] : nova ? [nova] : []));
    if (nova && !upravovana) vsetky.push(nova);

    const den = nova?.od ?? dnes();
    const stav = stavOtvorenia(new Date(`${den}T11:00:00Z`), hodiny(), firma.sviatky, firma.casovePasmo, vsetky);
    const pas = vynimkaDna(vsetky, den)?.oznam;
    const najblizsia = najblizsiaVynimka(vsetky, den);
    const mimoriadne = najblizsia && popisVynimky(najblizsia, den);
    nahlad.replaceChildren(
      h('h2', { class: 'skupina' }, `Takto to uvidí zákazník · ${denKratko(den)}`),
      h(
        'div',
        { class: 'nahlad' },
        pas && h('p', { class: 'nahlad__oznam' }, h('b', null, 'Oznam'), pas),
        h('p', { class: 'stav', 'data-otvorene': stav.otvorene }, h('i', { 'aria-hidden': 'true' }), stav.text),
        h('dl', { class: 'nahlad__hodiny' }, riadkyHodin(hodiny()).map((r) => h('div', null, h('dt', null, r.dni), h('dd', null, r.cas)))),
        mimoriadne && h('p', { class: 'nahlad__mimoriadne' }, h('b', null, 'Mimoriadne'), h('span', null, h('strong', null, mimoriadne.kedy), `: ${mimoriadne.stav}`)),
        nova &&
          h(
            'p',
            { class: 'male' },
            nova.hodiny ? `Rezervácia ponúkne len časy ${nova.hodiny.od} – ${nova.hodiny.do}.` : 'Rezervácia v tieto dni neponúkne žiadny čas.',
          ),
      ),
    );
  }

  function obnov() {
    casy.hidden = !otvorene;
    casOd.required = casDo.required = otvorene;
    koniec.min = od.value || dnes();
    const nova = rozpisana();
    ukazVarovanie(nova);
    ukazNahlad(nova);
  }

  od.addEventListener('change', () => {
    if (!koniec.value || koniec.value < od.value) koniec.value = od.value;
  });
  for (const policko of [od, koniec, casOd, casDo, oznam]) {
    policko.addEventListener('input', obnov);
    policko.addEventListener('change', obnov);
  }

  const formular = h(
    'form',
    {
      class: 'formular',
      onsubmit: (e: Event) => {
        e.preventDefault();
        const p = { ...(upravovana ? { id: upravovana.id } : {}), od: od.value, do: koniec.value, otvorene, casOd: casOd.value, casDo: casDo.value, oznam: oznam.value };
        void urob('sprava_vynimka', p, { hotovo: 'Výnimka je uložená', kam: '#hodiny', tlacidlo: tlacidloFormulara(e) });
      },
    },
    h('h2', { class: 'skupina' }, upravovana ? 'Zmeniť výnimku' : 'Pridať dovolenku alebo výnimku'),
    h('div', { class: 'vedla' }, pole('Prvý deň', od), pole('Posledný deň', koniec)),
    prepinac('V tieto dni', 'otvorene', [['nie', 'Zatvorené'], ['ano', 'Otvorené inak']], otvorene ? 'ano' : 'nie', (volba) => {
      otvorene = volba === 'ano';
      obnov();
    }),
    casy,
    pole('Oznam navrchu webu', oznam, 'nepovinné'),
    varovanie,
    h('button', { class: 'tlacidlo tlacidlo--zlte tlacidlo--siroke' }, 'Uložiť výnimku'),
    upravovana && h('a', { class: 'tlacidlo tlacidlo--tiche', href: '#hodiny' }, 'Nechať tak'),
  );
  obnov();
  return { formular, nahlad };
}

// --- Naplánované výnimky ------------------------------------------------------------------------

function castNaplanovane(): HTMLElement {
  const riadok = (v: VynimkaSpravy) => {
    const { kedy, stav } = popisVynimky(naVynimku(v), dnes());
    return h(
      'div',
      { class: 'riadok' },
      h('span', null, h('strong', null, kedy), ` ${stav}`, v.oznam && h('span', { class: 'male skrat' }, v.oznam)),
      h(
        'span',
        { class: 'riadok__akcie' },
        h('a', { href: `#vynimka/${v.id}`, 'aria-label': `Zmeniť výnimku ${kedy}` }, 'Zmeniť'),
        h(
          'button',
          { type: 'button', class: 'odkaz', 'aria-label': `Zmazať výnimku ${kedy}`, onclick: (e: Event) => void zmazVynimku(v, kedy, e.currentTarget as HTMLButtonElement) },
          'Zmazať',
        ),
      ),
    );
  };
  return h(
    'section',
    { class: 'skupina-blok' },
    h('h2', { class: 'skupina' }, 'Naplánované výnimky'),
    u.vynimky.length ? h('div', null, u.vynimky.map(riadok)) : h('p', { class: 'prazdne' }, 'Žiadne.'),
    h('p', { class: 'male' }, 'Štátne sviatky netreba zadávať, web ich pozná sám.'),
  );
}

// --- Bežné hodiny -----------------------------------------------------------------------------------

function castBezne(): HTMLElement {
  const bezne = hodiny();
  const dni = DNI_OD_PONDELKA.map((den, i) => {
    const casy = bezne[den];
    const otvorene = h('input', { type: 'checkbox', checked: casy !== null });
    const od = h('input', { type: 'time', 'aria-label': `${NAZOV_DNA[den]} od`, value: nacas(casy?.od ?? '9:00') });
    const koniec = h('input', { type: 'time', 'aria-label': `${NAZOV_DNA[den]} do`, value: nacas(casy?.do ?? '15:00') });
    const polia = h('span', { class: 'cas-pole' }, od, '–', koniec);
    const zatvorene = h('span', { class: 'male' }, 'zatvorené');
    const prepni = () => {
      polia.hidden = od.disabled = koniec.disabled = !otvorene.checked;
      od.required = koniec.required = otvorene.checked;
      zatvorene.hidden = otvorene.checked;
    };
    otvorene.addEventListener('change', prepni);
    prepni();
    return {
      riadok: h('div', { class: 'hodiny-riadok' }, h('label', null, otvorene, h('strong', null, NAZOV_DNA[den])), polia, zatvorene),
      udaj: () => ({ den: i + 1, ...(otvorene.checked ? { od: od.value, do: koniec.value } : {}) }),
    };
  });
  return h(
    'form',
    {
      class: 'formular',
      onsubmit: (e: Event) => {
        e.preventDefault();
        void urob('sprava_hodiny', { hodiny: dni.map((d) => d.udaj()) }, { hotovo: 'Otváracie hodiny sú uložené', tlacidlo: tlacidloFormulara(e) });
      },
    },
    h('h2', { class: 'skupina' }, 'Bežné otváracie hodiny'),
    h('div', null, dni.map((d) => d.riadok)),
    h('p', { class: 'male' }, 'Podľa nich sa ponúkajú aj časy rezervácie. Už dohodnuté návštevy ostanú.'),
    h('button', { class: 'tlacidlo' }, 'Uložiť hodiny'),
  );
}

export function obrazovkaHodiny(id: string): Obrazovka {
  const { formular, nahlad } = castVynimka(u.vynimky.find((v) => String(v.id) === id) ?? null);
  return {
    titul: 'Hodiny a dovolenka',
    zalozka: 'hodiny',
    formular: true,
    obsah: h('div', { class: 'dve-stlpce dve-stlpce--hodiny' }, formular, h('div', { class: 'stlpec' }, nahlad, castNaplanovane()), castBezne()),
  };
}
