/** OBRAZOVKY REZERVÁCIE – zoznam, detail, pridanie, zablokovanie, mimoriadny termín a nastavenia. */
import { urob, type Obrazovka } from './akcie';
import { casyDna, denKratko, dnes, jeBuduca, kedy, minuty, naCas, obsadenost, platne, sklonuj, teraz, u, vCase, velkePrve, volaj, type Rezervacia } from './data';
import { varovanieRezervacii } from './dnes';
import { h, hlas, ikona, odkazMail, odkazTel, opytajSa, pole, prepinac, tlacidloFormulara, vyber, type Dieta } from './dom';
import { upozorneniaPripravene } from './upozornenia';

const spolocne = { zalozka: 'rezervacie', spat: ['#rezervacie', 'Rezervácie'] } satisfies Partial<Obrazovka>;
const navstev = (n: number) => sklonuj(n, 'návšteva', 'návštevy', 'návštev');
const hodnota = (formular: HTMLFormElement, nazov: string) => String(new FormData(formular).get(nazov) ?? '').trim();

// --- Zoznam ------------------------------------------------------------------------------

const clovek = (r: Rezervacia) =>
  h(
    'a',
    { class: 'obs__clovek', href: `#rezervacia/${r.id}` },
    h(
      'span',
      null,
      h('strong', null, r.meno),
      !r.videne && h('span', { class: 'znacka znacka--novy' }, 'Nová'),
      (r.zaujem || r.zdroj === 'rucne') && h('span', { class: 'male skrat' }, r.zaujem || 'Pridané ručne'),
    ),
    ikona('dalej'),
  );

function skupinaCasu(cas: string, zoznam: Rezervacia[]): HTMLElement {
  const { kapacita } = u.nastavenia;
  const pocet = obsadenost(zoznam[0]!.den, cas);
  return h(
    'div',
    { class: 'obs', 'data-plne': pocet >= kapacita },
    h(
      'p',
      { class: 'obs__hlava' },
      h('b', null, cas),
      h('span', { class: 'obs__bodky', 'aria-hidden': 'true' }, Array.from({ length: Math.max(kapacita, pocet) }, (_, i) => h('i', { 'data-je': i < pocet }))),
      h('span', { class: 'obs__pocet' }, `${pocet} z ${kapacita}${pocet >= kapacita ? ' – plné' : ''}`),
    ),
    zoznam.map(clovek),
  );
}

const pruh = (cas: string, text: string, akcia: string, priKliku: (tlacidlo: HTMLButtonElement) => void, druh = 'blok') =>
  h(
    'div',
    { class: `riadok riadok--${druh}` },
    h('span', null, cas && h('b', null, cas), text),
    h('button', { type: 'button', class: 'odkaz', onclick: (e: Event) => priKliku(e.currentTarget as HTMLButtonElement) }, akcia),
  );

/** Jeden deň: návštevy podľa času, medzi nimi zablokované časy a mimoriadne termíny. */
function den(datum: string): HTMLElement {
  const rezervacie = platne().filter((r) => r.den === datum);
  const casy = [...new Set(rezervacie.map((r) => r.cas))];
  const casti: [poradie: number, prvok: HTMLElement][] = casy.map((cas) => [minuty(cas), skupinaCasu(cas, rezervacie.filter((r) => r.cas === cas))]);
  for (const b of u.blokovania.filter((x) => x.den === datum)) {
    const text = `${b.od ? `Zablokované do ${b.do}` : 'Celý deň je zablokovaný'}${b.poznamka ? ` („${b.poznamka}“)` : ''}`;
    casti.push([
      b.od ? minuty(b.od) - 0.5 : -1,
      pruh(b.od ?? '', text, 'Odblokovať', (tlacidlo) => void urob('sprava_odblokuj', { id: b.id }, { hotovo: 'Čas je znova voľný', tlacidlo })),
    ]);
  }
  for (const m of u.mimoriadne.filter((x) => x.den === datum)) {
    casti.push([
      minuty(m.od) - 0.5,
      pruh(
        m.od,
        `Mimoriadny termín do ${m.do}`,
        'Zrušiť',
        (tlacidlo) => void urob('sprava_zrus_mimoriadny', { id: m.id }, { hotovo: 'Mimoriadny termín je zrušený', tlacidlo }),
        'mimoriadny',
      ),
    ]);
  }
  const zrusene = u.rezervacie.filter((r) => r.den === datum && r.zrusil === 'zakaznik');
  return h(
    'section',
    { class: 'skupina-blok' },
    h(
      'h2',
      { class: 'den-hlavicka' },
      h('span', null, datum === dnes() ? `Dnes, ${denKratko(datum)}` : velkePrve(denKratko(datum))),
      rezervacie.length > 0 && h('span', { class: 'male' }, navstev(rezervacie.length)),
    ),
    casti.sort((a, b) => a[0] - b[0]).map(([, prvok]) => prvok),
    zrusene.length > 0 &&
      h('p', { class: 'male' }, 'Zrušil zákazník: ', zrusene.map((r, i) => [i > 0 && ', ', h('a', { href: `#rezervacia/${r.id}` }, `${r.cas} ${r.meno}`)])),
  );
}

export function obrazovkaRezervacie(): Obrazovka {
  const dni = new Set([...u.rezervacie.filter((r) => r.stav === 'potvrdena' || r.zrusil === 'zakaznik'), ...u.blokovania, ...u.mimoriadne].map((x) => x.den));
  const buduce = [...dni].filter((d) => d >= dnes()).sort();
  const minule = [...dni].filter((d) => d < dnes()).sort().reverse();
  return {
    titul: 'Rezervácie',
    zalozka: 'rezervacie',
    hore: h('a', { href: '#nastavenia' }, 'Nastavenia'),
    obsah: [
      varovanieRezervacii(),
      h(
        'div',
        { class: 'akcie-hore' },
        h('a', { class: 'tlacidlo tlacidlo--zlte', href: '#pridat' }, '+ Pridať rezerváciu'),
        h('a', { class: 'tlacidlo tlacidlo--tiche', href: '#blokovat' }, 'Zablokovať čas alebo deň'),
        h('a', { class: 'tlacidlo tlacidlo--tiche', href: '#mimoriadny' }, 'Mimoriadny termín'),
      ),
      buduce.length ? buduce.map(den) : h('p', { class: 'prazdne' }, 'Zatiaľ žiadna návšteva.'),
      minule.length > 0 && h('details', { class: 'minule' }, h('summary', null, 'Posledných 30 dní'), minule.map(den)),
    ],
  };
}

// --- Detail a zrušenie --------------------------------------------------------------------

async function zrusit(r: Rezervacia, tlacidlo: HTMLButtonElement) {
  const suhlas = await opytajSa({
    nadpis: `Naozaj zrušiť návštevu – ${r.meno}, ${denKratko(r.den)} o ${r.cas}?`,
    text: [
      h('p', null, 'Čas sa na webe znova uvoľní. ', h('strong', null, 'Späť sa to vrátiť nedá.')),
      h('p', null, r.telefon ? `Zákazník správu nedostane, zavolajte mu na ${r.telefon}.` : 'Zákazník správu nedostane, dajte mu vedieť.'),
    ],
    ano: 'Áno, zrušiť návštevu',
    nebezpecne: true,
  });
  if (suhlas) await urob('sprava_zrus_rezervacie', { id: [r.id] }, { hotovo: 'Návšteva je zrušená', kam: '#rezervacie', tlacidlo });
}

const riadok = (nazov: string, ...obsah: Dieta[]) => [h('dt', null, nazov), h('dd', null, obsah)];

export function obrazovkaRezervacia(id: string): Obrazovka | null {
  const r = u.rezervacie.find((x) => x.id === id);
  if (!r) return null;
  if (!r.videne) {
    r.videne = true;
    void volaj('sprava_videne', { id }).catch(() => null);
  }
  return {
    ...spolocne,
    titul: `${velkePrve(denKratko(r.den))} o ${r.cas}`,
    podtitul: `${r.dlzka} minút · ${r.zdroj === 'web' ? 'rezervácia z webu' : 'pridané ručne'} ${kedy(r.vytvorene)}`,
    obsah: h(
      'div',
      { class: 'detail' },
      r.stav === 'zrusena' &&
        h('p', { class: 'varovanie' }, h('strong', null, `Zrušené – ${r.zrusil === 'zakaznik' ? 'zákazník to zrušil' : 'zrušili ste to vy'} ${r.zrusene ? kedy(r.zrusene) : ''}`)),
      r.telefon && h('a', { class: 'zavolat', href: odkazTel(r.telefon) }, ikona('telefon'), `Zavolať ${r.telefon}`),
      r.email && h('a', { class: 'tlacidlo tlacidlo--tiche', href: odkazMail(r.email) }, ikona('mail'), 'Napísať e-mail'),
      h(
        'dl',
        null,
        riadok('Meno', h('strong', null, r.meno)),
        r.telefon && riadok('Telefón', r.telefon),
        r.email && riadok('E-mail', r.email),
        r.zaujem && riadok('Záujem', r.zaujem),
      ),
      r.stav === 'potvrdena' &&
        jeBuduca(r) &&
        h('button', { type: 'button', class: 'tlacidlo tlacidlo--nebezpecne', onclick: (e: Event) => void zrusit(r, e.currentTarget as HTMLButtonElement) }, 'Zrušiť rezerváciu'),
    ),
  };
}

// --- Pridať ručne -------------------------------------------------------------------------

const INY_CAS = 'iny';

export function obrazovkaPridat(): Obrazovka {
  const denPole = h('input', { type: 'date', name: 'den', required: true, value: dnes(), min: dnes() });
  const casPole = h('select', { name: 'cas', required: true });
  const inyCas = h('input', { type: 'time', name: 'inyCas' });
  const inyRiadok = pole('Iný čas', inyCas);

  const prepniIny = () => {
    inyRiadok.hidden = casPole.value !== INY_CAS;
    inyCas.required = !inyRiadok.hidden;
  };
  const ponukniCasy = () => {
    const datum = denPole.value;
    const casy = datum ? casyDna(datum) : [];
    const vybrany = casPole.value;
    const zablokovany = (cas: string) =>
      u.blokovania.some((b) => b.den === datum && (!b.od || !b.do || (minuty(cas) < minuty(b.do) && minuty(cas) + u.nastavenia.dlzka_min > minuty(b.od))));
    casPole.replaceChildren(
      ...casy.map((cas) => {
        const pocet = obsadenost(datum, cas);
        return h('option', { value: cas }, `${cas}${zablokovany(cas) ? ' (zablokované)' : pocet > 0 ? ` (${pocet} z ${u.nastavenia.kapacita})` : ''}`);
      }),
      h('option', { value: INY_CAS }, casy.length ? 'Iný čas…' : 'Zatvorené – zadať čas'),
    );
    // Vybraný čas ostane aj po zmene dňa, ak ho ten deň má.
    if (casy.includes(vybrany) || vybrany === INY_CAS) casPole.value = vybrany;
    prepniIny();
  };
  denPole.addEventListener('change', ponukniCasy);
  casPole.addEventListener('change', prepniIny);
  ponukniCasy();

  async function odosli(udalost: Event) {
    udalost.preventDefault();
    const formular = udalost.currentTarget as HTMLFormElement;
    const tlacidlo = tlacidloFormulara(udalost);
    const cas = casPole.value === INY_CAS ? naCas(minuty(inyCas.value)) : casPole.value;
    const p = { den: denPole.value, cas, meno: hodnota(formular, 'meno'), telefon: hodnota(formular, 'telefon'), zaujem: hodnota(formular, 'zaujem') };
    const uspech = { hotovo: 'Rezervácia je pridaná', kam: '#rezervacie', tlacidlo };
    const odpoved = await urob('sprava_pridaj_rezervaciu', p, uspech);
    if (odpoved?.vysledok !== 'plne') return;
    const suhlas = await opytajSa({
      nadpis: `O ${cas} už máte ${odpoved.obsadene} z ${odpoved.kapacita}. Pridať aj ďalšiu návštevu?`,
      text: h('p', null, 'Na webe je tento čas pre zákazníkov plný. Vy ho môžete pridať aj tak.'),
      ano: 'Áno, pridať aj tak',
      nie: 'Vybrať iný čas',
    });
    if (suhlas) await urob('sprava_pridaj_rezervaciu', { ...p, nadPocet: true }, uspech);
  }

  return {
    ...spolocne,
    formular: true,
    titul: 'Pridať rezerváciu',
    obsah: h(
      'form',
      { class: 'formular', onsubmit: (e: Event) => void odosli(e) },
      h('div', { class: 'vedla' }, pole('Deň', denPole), pole('Čas', casPole)),
      inyRiadok,
      pole('Meno', h('input', { name: 'meno', required: true, maxlength: 100, autocomplete: 'off' })),
      pole('Telefón', h('input', { name: 'telefon', type: 'tel', maxlength: 30, autocomplete: 'off' }), 'nepovinné'),
      pole('O čo má záujem', h('textarea', { name: 'zaujem', rows: 2, maxlength: 1000 }), 'nepovinné'),
      h('button', { class: 'tlacidlo tlacidlo--zlte tlacidlo--siroke' }, 'Pridať rezerváciu'),
    ),
  };
}

// --- Zablokovať a mimoriadny termín ----------------------------------------------------------

export function obrazovkaBlokovat(): Obrazovka {
  let celyDen = false;
  const denPole = h('input', { type: 'date', name: 'den', required: true, value: dnes(), min: dnes() });
  const od = h('input', { type: 'time', name: 'od', required: true });
  const koniec = h('input', { type: 'time', name: 'do', required: true });
  const casy = h('div', { class: 'vedla' }, pole('Od', od), pole('Do', koniec));
  const varovanie = h('div', { class: 'varovanie', hidden: true, role: 'status' });

  const obnov = () => {
    casy.hidden = celyDen;
    od.required = koniec.required = !celyDen;
    const neuplne = !celyDen && (!od.value || !koniec.value);
    const zasiahnute = neuplne ? [] : vCase(denPole.value, celyDen ? null : od.value, celyDen ? null : koniec.value);
    varovanie.hidden = zasiahnute.length === 0;
    varovanie.replaceChildren(
      h('strong', null, `V tom čase už máte: ${navstev(zasiahnute.length)}`),
      ...zasiahnute.map((r) => h('a', { href: `#rezervacia/${r.id}` }, `${r.cas} – ${r.meno}`)),
      h('span', null, 'Zablokovanie ich nezruší. Zavolajte zákazníkom alebo ich zrušte v detaile.'),
    );
  };
  for (const policko of [denPole, od, koniec]) policko.addEventListener('input', obnov);

  return {
    ...spolocne,
    formular: true,
    titul: 'Zablokovať čas',
    obsah: h(
      'form',
      {
        class: 'formular',
        onsubmit: (e: Event) => {
          e.preventDefault();
          const poznamka = hodnota(e.currentTarget as HTMLFormElement, 'poznamka');
          const p = { den: denPole.value, od: od.value, do: koniec.value, celyDen, poznamka };
          void urob('sprava_blokuj', p, { hotovo: 'Čas je zablokovaný', kam: '#rezervacie', tlacidlo: tlacidloFormulara(e) });
        },
      },
      pole('Deň', denPole),
      prepinac('Čo zablokovať', 'rozsah', [['cast', 'Len časť dňa'], ['cely', 'Celý deň']], 'cast', (volba) => {
        celyDen = volba === 'cely';
        obnov();
      }),
      casy,
      pole('Poznámka pre vás', h('input', { name: 'poznamka', maxlength: 200, autocomplete: 'off' }), 'zákazník ju neuvidí'),
      varovanie,
      h('button', { class: 'tlacidlo tlacidlo--zlte tlacidlo--siroke' }, 'Zablokovať'),
      h('p', { class: 'male' }, 'Zákazníci na webe tieto časy neuvidia. Na dovolenku použite radšej časť Hodiny – ukáže sa aj v otváracích hodinách.'),
    ),
  };
}

export function obrazovkaMimoriadny(): Obrazovka {
  const { dlzka_min } = u.nastavenia;
  return {
    ...spolocne,
    formular: true,
    titul: 'Mimoriadny termín',
    obsah: h(
      'form',
      {
        class: 'formular',
        onsubmit: (e: Event) => {
          e.preventDefault();
          const f = e.currentTarget as HTMLFormElement;
          const p = { den: hodnota(f, 'den'), od: hodnota(f, 'od'), do: hodnota(f, 'do') };
          if (minuty(p.do) - minuty(p.od) < dlzka_min) return hlas(`Do tohto času sa návšteva (${dlzka_min} minút) nezmestí.`, true);
          void urob('sprava_mimoriadny', p, { hotovo: 'Mimoriadny termín je pridaný', kam: '#rezervacie', tlacidlo: tlacidloFormulara(e) });
        },
      },
      h('p', null, 'Pridá na web voľné časy mimo otváracích hodín, napríklad v sobotu. Otváracie hodiny na webe sa nezmenia.'),
      pole('Deň', h('input', { type: 'date', name: 'den', required: true, min: dnes() })),
      h(
        'div',
        { class: 'vedla' },
        pole('Od', h('input', { type: 'time', name: 'od', required: true })),
        pole('Do', h('input', { type: 'time', name: 'do', required: true })),
      ),
      h('button', { class: 'tlacidlo tlacidlo--zlte tlacidlo--siroke' }, 'Pridať termín'),
    ),
  };
}

// --- Nastavenia ----------------------------------------------------------------------------

/** Ponuka vo výbere; keby v databáze bola iná hodnota, pridá sa, aby sa nestratila. */
function ponuka(moznosti: [hodnota: number, text: string][], aktualna: number, jednotka: string): [string, string][] {
  const chyba = !moznosti.some(([x]) => x === aktualna);
  const vsetky: [number, string][] = chyba ? [...moznosti, [aktualna, `${aktualna} ${jednotka}`]] : moznosti;
  return vsetky.sort((a, b) => a[0] - b[0]).map(([x, text]) => [String(x), text]);
}

export function obrazovkaNastavenia(): Obrazovka {
  const n = u.nastavenia;
  let kapacita = n.kapacita;
  const zapnute = n.rezervacie_zapnute && !n.pozastavene;
  const dlzky = ponuka([[30, '30 minút'], [45, '45 minút'], [60, '1 hodina'], [90, 'hodina a pol'], [120, '2 hodiny']], n.dlzka_min, 'minút');
  const predstihy = ponuka(
    [[0, 'aj na poslednú chvíľu'], [60, '1 hodinu'], [120, '2 hodiny'], [180, '3 hodiny'], [360, '6 hodín'], [720, '12 hodín'], [1440, '1 deň'], [2880, '2 dni']],
    n.predstih_min,
    'minút',
  );
  const dni = ponuka([[7, '1 týždeň'], [14, '2 týždne'], [21, '3 týždne'], [28, '4 týždne'], [42, '6 týždňov'], [60, '60 dní']], n.dni_dopredu, 'dní');

  return {
    ...spolocne,
    formular: true,
    titul: 'Nastavenia rezervácií',
    obsah: [
      h(
        'div',
        { class: 'nast nast--spinac' },
        h(
          'div',
          null,
          h('strong', { id: 'spinac-nazov' }, 'Rezervácie z webu'),
          h('p', { class: 'male' }, zapnute ? 'Vypnutím ich hneď zastavíte. Zákazníci uvidia telefónne číslo.' : 'Teraz sú vypnuté. Zákazníci vidia telefónne číslo.'),
        ),
        h('button', {
          id: 'spinac',
          type: 'button',
          class: 'spinac',
          role: 'switch',
          'aria-checked': String(zapnute),
          'aria-labelledby': 'spinac-nazov',
          onclick: (e: Event) =>
            void urob(
              'sprava_nastav',
              { rezervacie_zapnute: !zapnute },
              { hotovo: `Rezervácie z webu sú ${zapnute ? 'vypnuté' : 'zapnuté'}`, tlacidlo: e.currentTarget as HTMLButtonElement },
            ),
        }),
      ),
      h(
        'form',
        {
          class: 'formular',
          onsubmit: (e: Event) => {
            e.preventDefault();
            const cislo = (nazov: string) => Number(hodnota(e.currentTarget as HTMLFormElement, nazov));
            const p = { kapacita, dlzka_min: cislo('dlzka'), predstih_min: cislo('predstih'), dni_dopredu: cislo('dni') };
            void urob('sprava_nastav', p, { hotovo: 'Nastavenia sú uložené', tlacidlo: tlacidloFormulara(e) });
          },
        },
        h(
          'div',
          { class: 'nast' },
          prepinac('Koľko návštev môže byť naraz', 'kapacita', ['1', '2', '3', '4', '5'].map((x) => [x, x] as const), String(kapacita), (x) => (kapacita = Number(x))),
          h('p', { class: 'male' }, 'Keď je čas plný, na webe sa prestane ponúkať. Zákazník počet miest nevidí. Ak číslo znížite, už dohodnuté návštevy ostanú.'),
        ),
        h(
          'div',
          { class: 'nast' },
          pole('Dĺžka návštevy', vyber(dlzky, String(n.dlzka_min), { name: 'dlzka' })),
          pole('Rezervovať najneskôr vopred', vyber(predstihy, String(n.predstih_min), { name: 'predstih' })),
          pole('Na koľko dopredu', vyber(dni, String(n.dni_dopredu), { name: 'dni' })),
        ),
        h('button', { class: 'tlacidlo tlacidlo--zlte tlacidlo--siroke' }, 'Uložiť'),
      ),
      upozorneniaPripravene() && h('p', null, h('a', { href: '#upozornenia' }, 'Upozornenia na telefón')),
      h('p', null, h('a', { href: '#heslo' }, 'Zmeniť heslo do správy')),
    ],
  };
}

// --- Kontrola po nezvyčajne veľkom počte rezervácií -----------------------------------------

export function obrazovkaKontrola(): Obrazovka {
  const denDozadu = teraz().getTime() - 86_400_000;
  const podozrive = platne()
    .filter((r) => r.zdroj === 'web' && jeBuduca(r) && Date.parse(r.vytvorene) > denDozadu)
    .sort((a, b) => b.vytvorene.localeCompare(a.vytvorene));

  async function zrusOznacene(udalost: Event) {
    udalost.preventDefault();
    const id = new FormData(udalost.currentTarget as HTMLFormElement).getAll('id').map(String);
    const tlacidlo = tlacidloFormulara(udalost);
    if (id.length === 0) return hlas('Označte, čo chcete zrušiť.', true);
    const suhlas = await opytajSa({
      nadpis: `Naozaj zrušiť označené návštevy (${id.length})?`,
      text: h('p', null, 'Časy sa na webe znova uvoľnia. ', h('strong', null, 'Späť sa to vrátiť nedá.')),
      ano: 'Áno, zrušiť',
      nebezpecne: true,
    });
    if (suhlas) await urob('sprava_zrus_rezervacie', { id }, { hotovo: 'Zrušené', tlacidlo });
  }

  return {
    ...spolocne,
    formular: true,
    titul: 'Kontrola rezervácií',
    podtitul: 'Z webu za posledných 24 hodín',
    obsah: [
      h(
        'form',
        { class: 'formular', onsubmit: (e: Event) => void zrusOznacene(e) },
        h('p', null, 'Označte tie, ktoré nie sú skutočné – napríklad nezmyselné mená alebo stále rovnaké číslo. Keď si nie ste istý, zavolajte.'),
        podozrive.length === 0 && h('p', { class: 'prazdne' }, 'Žiadne rezervácie.'),
        h(
          'div',
          null,
          podozrive.map((r) =>
            h(
              'label',
              { class: 'riadok riadok--volba' },
              h('input', { type: 'checkbox', name: 'id', value: r.id }),
              h('span', null, h('strong', null, r.meno), h('span', { class: 'male' }, `${denKratko(r.den)} o ${r.cas} · ${r.telefon ?? ''} · prišlo ${kedy(r.vytvorene)}`)),
            ),
          ),
        ),
        podozrive.length > 0 && h('button', { class: 'tlacidlo tlacidlo--nebezpecne' }, 'Zrušiť označené'),
      ),
      u.nastavenia.pozastavene &&
        h(
          'button',
          {
            type: 'button',
            class: 'tlacidlo tlacidlo--zlte',
            onclick: (e: Event) =>
              void urob('sprava_nastav', { rezervacie_zapnute: true }, { hotovo: 'Rezervácie z webu sú zapnuté', kam: '#rezervacie', tlacidlo: e.currentTarget as HTMLButtonElement }),
          },
          'Znova zapnúť rezervácie z webu',
        ),
    ],
  };
}
