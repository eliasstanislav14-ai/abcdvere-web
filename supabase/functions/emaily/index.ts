/**
 * ODOSIELANIE E-MAILOV (Supabase Edge Function „emaily“)
 *
 * Databáza sa sem ozve po každej rezervácii, zrušení alebo dopyte
 * (supabase/migrations/20261216160000_emaily.sql). Funkcia si z nej prevezme čakajúce
 * e-maily, zostaví ich a odovzdá službe Resend, ktorá ich doručí.
 *
 * Nečíta nič z toho, čo jej volajúci pošle, a nič mu neprezradí – preto jej netreba heslo
 * a „Verify JWT“ je vypnuté. Kľúč služby Resend je len v tajných nastaveniach Supabase
 * pod názvom RESEND_API_KEY.
 *
 * Zákazníkovi nikdy nejde meno ani text z formulára: cudziu e-mailovú adresu doň môže napísať
 * ktokoľvek a jeho text by sme potom posielali my.
 *
 * Do Supabase sa vkladá celá ako jeden súbor, preto nemá žiadne knižnice a údaje firmy má
 * odpísané zo src/data/firma.ts. Či sedia, stráži skúška: npm run skuska-emailov
 */

declare const Deno: {
  env: { get(nazov: string): string | undefined };
  serve(obsluha: (poziadavka: Request) => Response | Promise<Response>): unknown;
};

// --- Údaje firmy (rovnaké ako v src/data/firma.ts) ------------------------------------------

interface Adresa {
  ulica: string;
  mesto: string;
  /** Kam má viesť navigácia: súradnice alebo adresa slovom. */
  ciel: string;
}

export const FIRMA = {
  nazov: 'ABC DVERE s. r. o.',
  telefon: '0918 729 707',
  tel: 'tel:+421918729707',
  sucasna: { ulica: 'Čapajevova 9', mesto: '080 01 Prešov', ciel: '49.0026169,21.2362747' } as Adresa,
  nova: { ulica: 'Čapajevova 15', mesto: '080 01 Prešov', ciel: 'Čapajevova 15, 080 01 Prešov' } as Adresa,
  /** 'RRRR-MM-DD'; prázdne = dátum sťahovania ešte nie je známy. */
  datumStahovania: '',
};

/** Adresa, na ktorej bude showroom v deň návštevy. */
export function showroom(den: string, datumStahovania = FIRMA.datumStahovania): Adresa {
  return datumStahovania !== '' && den >= datumStahovania ? FIRMA.nova : FIRMA.sucasna;
}

const navigacia = (a: Adresa) => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(a.ciel)}`;

// --- Čo príde z databázy --------------------------------------------------------------------

interface Termin {
  /** 'RRRR-MM-DD' */
  den: string;
  /** '9:30' */
  cas: string;
}

interface Polozka {
  nazov: string;
  dekor?: string;
  popis?: string;
  pocet?: string;
  sirka?: string;
  otvaranie?: string;
  poznamka?: string;
}

interface Kontakt {
  /** Číslo rezervácie alebo dopytu v správe webu. */
  zaznam: string;
  meno: string;
  telefon: string | null;
  email: string | null;
}

type Nula = string | null;
type Obsah =
  | ({ druh: 'potvrdenie'; email: string; kod: string } & Termin)
  | ({ druh: 'zrusenie'; email: string } & Termin)
  | ({ druh: 'nova' | 'zrusil'; zaujem: Nula } & Termin & Kontakt)
  | ({ druh: 'dopyt'; polozky: Polozka[]; mesto: Nula; montaz: Nula; poznamka: Nula } & Kontakt)
  | ({ druh: 'volanie'; poznamka: Nula } & Kontakt);
export type Email = { id: string } & Obsah;

interface Davka {
  web: string;
  odosielatel: string;
  majitel: string;
  emaily: Email[];
}

interface Mail {
  predmet: string;
  html: string;
  text: string;
}

// --- Texty ----------------------------------------------------------------------------------

const DNI = ['nedeľa', 'pondelok', 'utorok', 'streda', 'štvrtok', 'piatok', 'sobota'];
const MESIACE = ['januára', 'februára', 'marca', 'apríla', 'mája', 'júna', 'júla', 'augusta', 'septembra', 'októbra', 'novembra', 'decembra'];

function slovom({ den, cas }: Termin) {
  const [rok = 0, mesiac = 1, d = 1] = den.split('-').map(Number);
  const nazov = DNI[new Date(Date.UTC(rok, mesiac - 1, d)).getUTCDay()];
  return {
    /** „utorok 22. 12. o 10:00“ */
    kratko: `${nazov} ${d}. ${mesiac}. o ${cas}`,
    /** „utorok 22. decembra“ */
    den: `${nazov} ${d}. ${MESIACE[mesiac - 1]}`,
    /** „utorok 22. decembra o 10:00“ */
    dlho: `${nazov} ${d}. ${MESIACE[mesiac - 1]} o ${cas}`,
  };
}

const spoj = (casti: (string | undefined | false | null)[], cim = ', ') => casti.filter(Boolean).join(cim);
/** Predmet je jeden krátky riadok, aj keby zákazník do mena vložil nový riadok. */
const predmetom = (text: string) => text.replace(/\s+/g, ' ').trim().slice(0, 180);
const bezpecne = (t: string) => t.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const odseky = (t: string) => bezpecne(t).replace(/\r?\n/g, '<br>');

// --- Vzhľad ---------------------------------------------------------------------------------
// Tabuľky a štýly priamo pri prvkoch: iné e-mailové programy spoľahlivo nezobrazia.

const PISMO = "'Archivo','Helvetica Neue',Helvetica,Arial,sans-serif";

const tlacidlo = (text: string, kam: string, pod: number) =>
  `<div style="margin:0 0 ${pod}px"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>` +
  `<td bgcolor="#fdcc03" style="border-radius:999px"><a href="${bezpecne(kam)}" style="display:inline-block;padding:13px 26px;font:700 17px/22px ${PISMO};color:#000000;text-decoration:none">${bezpecne(text)}</a></td>` +
  '</tr></table></div>';

const odkaz = (text: string, kam: string) =>
  `<a href="${bezpecne(kam)}" style="color:#000000;font-weight:700;text-decoration:underline">${bezpecne(text)}</a>`;

const telefonFirmy = `<a href="${FIRMA.tel}" style="color:#000000;font-weight:700;white-space:nowrap">${FIRMA.telefon}</a>`;

const odsek = (html: string, pod = 16) => `<p style="margin:0 0 ${pod}px;font:400 17px/26px ${PISMO};color:#000000">${html}</p>`;

const tabulka = (riadky: string, styl = '') =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px${styl}">${riadky}</table>`;

/** Termín veľkými písmenami v čiernom poli. Zrušený je prečiarknutý. */
function blokTerminu(t: Termin, zruseny = false): string {
  const ciara = zruseny ? ';text-decoration:line-through' : '';
  return tabulka(
    '<tr><td bgcolor="#000000" style="padding:22px 24px 24px">' +
      `<p style="margin:0;font:700 19px/26px ${PISMO};color:#ffffff${ciara}">${slovom(t).den}</p>` +
      `<p style="margin:2px 0 0;font:800 54px/56px ${PISMO};letter-spacing:-1px;color:${zruseny ? '#b9bec4' : '#fdcc03'}${ciara}">${t.cas}</p></td></tr>`,
  );
}

const udaje = (riadky: [nazov: string, hodnota: Nula | undefined][]) =>
  tabulka(
    riadky
      .filter(([, hodnota]) => hodnota)
      .map(
        ([nazov, hodnota]) =>
          `<tr><td width="92" valign="top" style="padding:10px 12px 10px 0;border-top:1px solid #d9dce0;font:400 15px/24px ${PISMO};color:#4b5056">${nazov}</td>` +
          `<td valign="top" style="padding:10px 0;border-top:1px solid #d9dce0;font:600 17px/24px ${PISMO};color:#000000;word-break:break-word">${odseky(hodnota!)}</td></tr>`,
      )
      .join(''),
  );

interface Stranka {
  web: string;
  predmet: string;
  /** Krátky text, ktorý schránka ukáže v zozname vedľa predmetu. */
  ukazka: string;
  nadpis: string;
  telo: string;
  pata: string;
}

function stranka({ web, predmet, ukazka, nadpis, telo, pata }: Stranka): string {
  return `<!doctype html>
<html lang="sk"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${bezpecne(predmet)}</title></head>
<body style="margin:0;padding:0;background:#eef0f2">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all">${bezpecne(ukazka)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#eef0f2"><tr><td align="center" style="padding:20px 12px 28px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px">
<tr><td bgcolor="#ffffff" align="left" style="padding:18px 24px;border-bottom:8px solid #fdcc03"><a href="${bezpecne(web)}" style="text-decoration:none;font:800 24px/44px ${PISMO};color:#000000"><img src="${bezpecne(web)}logo-email.png" width="112" height="44" alt="ABC DVERE" style="display:block;border:0"></a></td></tr>
<tr><td bgcolor="#ffffff" align="left" style="padding:30px 24px 32px">
<h1 style="margin:0 0 18px;font:800 30px/33px ${PISMO};letter-spacing:-0.5px;color:#000000">${bezpecne(nadpis)}</h1>
${telo}</td></tr>
<tr><td align="left" style="padding:18px 24px 0;font:400 14px/21px ${PISMO};color:#4b5056">${pata}</td></tr>
</table></td></tr></table></body></html>`;
}

// --- E-maily zákazníkovi --------------------------------------------------------------------

/** Tieto slová sa na konci riadka nesmú rozdeliť. */
const drzSpolu = (html: string) =>
  html.replaceAll('tento e-mail', 'tento&nbsp;e&#8209;mail').replaceAll('080 01 Prešov', '080&nbsp;01&nbsp;Prešov').replaceAll('s. r. o.', 's.&nbsp;r.&nbsp;o.');

function pataFirmy(a: Adresa) {
  return {
    html: drzSpolu(`<b>${FIRMA.nazov}</b>, ${a.ulica}, ${a.mesto}<br><a href="${FIRMA.tel}" style="color:#4b5056">${FIRMA.telefon}</a>`),
    text: `${FIRMA.nazov}, ${a.ulica}, ${a.mesto}, ${FIRMA.telefon}`,
  };
}

function potvrdenie(t: Termin & { kod: string }, web: string): Mail {
  const kde = showroom(t.den);
  const pata = pataFirmy(kde);
  const zrusit = `${web}#zrusit=${t.kod}`;
  const predmet = `Návšteva showroomu: ${slovom(t).kratko}`;
  const preco = 'E-mail ste dostali, lebo niekto s vašou adresou rezervoval návštevu na abcdvere.com. Ak ste to neboli vy, termín, prosím, zrušte.';
  return {
    predmet,
    html: stranka({
      web,
      predmet,
      ukazka: `Termín je rezervovaný. ${kde.ulica}, Prešov.`,
      nadpis: 'Termín je rezervovaný',
      telo:
        blokTerminu(t) +
        odsek(drzSpolu(`Tešíme sa na vás v našom showroome:<br><b>${kde.ulica}, ${kde.mesto}</b>`)) +
        tlacidlo('Navigovať', navigacia(kde), 28) +
        odsek(drzSpolu(`Nehodí sa vám to? ${odkaz('Zrušiť termín', zrusit)} alebo nám zavolajte na ${telefonFirmy}. Ak sa chcete niečo opýtať, odpovedzte na tento e-mail.`), 0),
      pata: `${pata.html}<br><br>${preco}`,
    }),
    text: `Termín je rezervovaný: ${slovom(t).dlho}

Tešíme sa na vás v našom showroome, ${kde.ulica}, ${kde.mesto}.
Navigovať: ${navigacia(kde)}

Nehodí sa vám to? Zrušiť termín: ${zrusit}
alebo nám zavolajte na ${FIRMA.telefon}. Ak sa chcete niečo opýtať, odpovedzte na tento e-mail.

${pata.text}

${preco}`,
  };
}

function zrusenie(t: Termin, web: string): Mail {
  const pata = pataFirmy(showroom(t.den));
  const predmet = `Zrušená návšteva showroomu: ${slovom(t).kratko}`;
  return {
    predmet,
    html: stranka({
      web,
      predmet,
      ukazka: 'Tento termín už neplatí. Môžete si vybrať nový.',
      nadpis: 'Návšteva je zrušená',
      telo:
        blokTerminu(t, true) +
        odsek('Tento termín už neplatí. Ak chcete prísť inokedy, vyberte si nový.') +
        tlacidlo('Vybrať nový termín', `${web}#rezervacia`, 28) +
        odsek(drzSpolu(`Môžete nám aj zavolať na ${telefonFirmy} alebo odpovedať na tento e-mail.`), 0),
      pata: pata.html,
    }),
    text: `Návšteva je zrušená: ${slovom(t).dlho}

Tento termín už neplatí. Ak chcete prísť inokedy, vyberte si nový: ${web}#rezervacia
Môžete nám aj zavolať na ${FIRMA.telefon} alebo odpovedať na tento e-mail.

${pata.text}`,
  };
}

// --- E-maily majiteľovi ---------------------------------------------------------------------

const PATA_MAJITEL = 'Tento e-mail posiela váš web abcdvere.com.';
const odkazTel = (t: string) => `tel:${t.replace(/[^\d+]/g, '').replace(/^0(?!0)/, '+421')}`;
const vSprave = (web: string, kam: string) => `${web}sprava/#${kam}`;

const koniec = (z: Kontakt, web: string, kam: string) =>
  (z.telefon ? tlacidlo(`Zavolať ${z.telefon}`, odkazTel(z.telefon), 18) : '') + odsek(odkaz('Otvoriť v správe webu', vSprave(web, kam)), 0);

const oOdpovedi = (z: Kontakt) => (z.email ? odsek('Keď na tento e-mail odpoviete, odpoveď príde priamo zákazníkovi.') : '');

const kontaktText = (z: Kontakt) => spoj([`Meno: ${z.meno}`, z.telefon && `Telefón: ${z.telefon}`, z.email && `E-mail: ${z.email}`], '\n');

function novaRezervacia(r: Termin & Kontakt & { zaujem: Nula }, web: string): Mail {
  const kam = `rezervacia/${r.zaznam}`;
  const predmet = predmetom(`Nová rezervácia: ${slovom(r).kratko}, ${r.meno}`);
  return {
    predmet,
    html: stranka({
      web,
      predmet,
      ukazka: spoj([r.telefon, r.zaujem]),
      nadpis: 'Nová rezervácia',
      telo: blokTerminu(r) + udaje([['Meno', r.meno], ['E-mail', r.email], ['Záujem', r.zaujem]]) + oOdpovedi(r) + koniec(r, web, kam),
      pata: PATA_MAJITEL,
    }),
    text: spoj([`Nová rezervácia: ${slovom(r).dlho}\n`, kontaktText(r), r.zaujem && `Záujem: ${r.zaujem}`, `\nV správe webu: ${vSprave(web, kam)}`], '\n'),
  };
}

function zrusilZakaznik(r: Termin & Kontakt, web: string): Mail {
  const kam = `rezervacia/${r.zaznam}`;
  const predmet = predmetom(`Zákazník zrušil návštevu: ${slovom(r).kratko}, ${r.meno}`);
  return {
    predmet,
    html: stranka({
      web,
      predmet,
      ukazka: spoj([r.meno, r.telefon]),
      nadpis: 'Zákazník zrušil návštevu',
      telo: blokTerminu(r, true) + udaje([['Meno', r.meno]]) + koniec(r, web, kam),
      pata: PATA_MAJITEL,
    }),
    text: spoj([`Zákazník zrušil návštevu: ${slovom(r).dlho}\n`, kontaktText({ ...r, email: null }), `\nV správe webu: ${vSprave(web, kam)}`], '\n'),
  };
}

const kusov = (p: Polozka) => Number.parseInt(p.pocet ?? '', 10) || 1;
const nazovPolozky = (p: Polozka) => spoj([p.nazov, p.dekor]);
const podrobnosti = (p: Polozka) => spoj([p.popis, p.sirka && `šírka ${p.sirka} cm`, p.otvaranie]);

function novyDopyt(d: Kontakt & { polozky: Polozka[]; mesto: Nula; montaz: Nula; poznamka: Nula }, web: string): Mail {
  const kam = `dopyt/${d.zaznam}`;
  const dalsie = d.polozky.length - 1;
  const model = `${d.polozky[0]?.nazov ?? 'dvere'}${dalsie > 0 ? ` a ďalšie (${dalsie})` : ''}`;
  const predmet = predmetom(`Dopyt z webu – ${spoj([model, d.mesto])}`);
  const zoznam = tabulka(
    d.polozky
      .map(
        (p) =>
          `<tr><td width="52" valign="top" style="padding:12px 10px 12px 0;border-top:2px solid #000000;font:800 24px/26px ${PISMO};color:#000000;white-space:nowrap">${kusov(p)}×</td>` +
          `<td valign="top" style="padding:12px 0;border-top:2px solid #000000;font:400 16px/24px ${PISMO};color:#000000;word-break:break-word"><b style="font-size:17px">${bezpecne(nazovPolozky(p))}</b>` +
          `${podrobnosti(p) && `<br>${bezpecne(podrobnosti(p))}`}${p.poznamka ? `<br><i>${odseky(p.poznamka)}</i>` : ''}</td></tr>`,
      )
      .join(''),
  );
  return {
    predmet,
    html: stranka({
      web,
      predmet,
      ukazka: spoj([d.meno, d.telefon]),
      nadpis: 'Nový dopyt',
      telo:
        zoznam +
        udaje([['Meno', d.meno], ['E-mail', d.email], ['Mesto', d.mesto], ['Montáž', d.montaz], ['Poznámka', d.poznamka]]) +
        oOdpovedi(d) +
        koniec(d, web, kam),
      pata: PATA_MAJITEL,
    }),
    text: spoj(
      [
        'Nový dopyt\n',
        ...d.polozky.map((p) => spoj([`${kusov(p)}× ${nazovPolozky(p)}`, podrobnosti(p), p.poznamka], ' | ')),
        `\n${kontaktText(d)}`,
        d.mesto && `Mesto: ${d.mesto}`,
        d.montaz && `Montáž: ${d.montaz}`,
        d.poznamka && `Poznámka: ${d.poznamka}`,
        `\nV správe webu: ${vSprave(web, kam)}`,
      ],
      '\n',
    ),
  };
}

function zavolajteMi(v: Kontakt & { poznamka: Nula }, web: string): Mail {
  const kam = `dopyt/${v.zaznam}`;
  const predmet = predmetom(`Zavolajte mi späť: ${spoj([v.meno, v.telefon])}`);
  return {
    predmet,
    html: stranka({
      web,
      predmet,
      ukazka: v.poznamka ?? 'Zákazník čaká na zavolanie.',
      nadpis: 'Zákazník čaká na zavolanie',
      telo: udaje([['Meno', v.meno], ['Záujem', v.poznamka]]) + koniec(v, web, kam),
      pata: PATA_MAJITEL,
    }),
    text: spoj(['Zákazník čaká na zavolanie\n', kontaktText(v), v.poznamka && `Záujem: ${v.poznamka}`, `\nV správe webu: ${vSprave(web, kam)}`], '\n'),
  };
}

/** Zostaví e-mail podľa druhu. */
export function zostav(e: Email, web: string): Mail {
  switch (e.druh) {
    case 'potvrdenie':
      return potvrdenie(e, web);
    case 'zrusenie':
      return zrusenie(e, web);
    case 'nova':
      return novaRezervacia(e, web);
    case 'zrusil':
      return zrusilZakaznik(e, web);
    case 'dopyt':
      return novyDopyt(e, web);
    case 'volanie':
      return zavolajteMi(e, web);
  }
}

// --- Databáza -------------------------------------------------------------------------------

/** Tajný kľúč, ktorý dáva funkcii samo Supabase (nový zápis, inak starší). */
function tajnyKluc(): string {
  const nove = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}') as Record<string, string>;
  const kluc = nove.default ?? Object.values(nove)[0] ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!kluc) throw new Error('Chýba kľúč k databáze');
  return kluc;
}

async function databaza<T>(funkcia: string, p?: unknown): Promise<T> {
  const kluc = tajnyKluc();
  const odpoved = await fetch(`${Deno.env.get('SUPABASE_URL')}/rest/v1/rpc/${funkcia}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: kluc,
      // Starší druh kľúča sa musí preukázať aj takto, nový druh by tu prekážal.
      ...(kluc.startsWith('eyJ') ? { Authorization: `Bearer ${kluc}` } : {}),
    },
    body: JSON.stringify(p === undefined ? {} : { p }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!odpoved.ok) throw new Error(`Databáza odpovedala ${odpoved.status} na ${funkcia}`);
  return (await odpoved.json()) as T;
}

// --- Odoslanie ------------------------------------------------------------------------------

/** Pauzy pred ďalším pokusom, keď služba práve neodpovedá. */
const PAUZY_MS = [1000, 4000];

interface Vysledok {
  /** false = treba to skúsiť znova neskôr */
  vybavene: boolean;
  /** Čo sa stalo, bez údajov zákazníka. */
  chyba?: string;
  /** Služba neodpovedá alebo je vyčerpaný denný počet – nemá zmysel skúšať teraz ďalšie e-maily. */
  stoj?: true;
}

async function odovzdaj(kluc: string, cislo: string, telo: object): Promise<Vysledok> {
  for (let pokus = 0; ; pokus++) {
    let stav = 0;
    let odpoved: { name?: string; message?: string } = {};
    try {
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        // Podľa čísla Resend spozná, že ten istý e-mail už poslal, a druhý raz ho nepošle.
        headers: { Authorization: `Bearer ${kluc}`, 'Content-Type': 'application/json', 'Idempotency-Key': cislo },
        body: JSON.stringify(telo),
        signal: AbortSignal.timeout(10_000),
      });
      stav = r.status;
      if (r.ok) return { vybavene: true };
      odpoved = await r.json().catch(() => ({}));
    } catch {
      // Služba neodpovedá – o chvíľu to skúsime znova.
    }
    const { name = '', message = '' } = odpoved;
    // Celá správa od Resendu sa nezapisuje, býva v nej e-mailová adresa.
    const chyba = `Resend: ${stav || 'neodpovedá'} ${name}`.trim() + (/not verified/i.test(message) ? ' (doména nie je overená)' : '');
    if (stav === 409 && name === 'invalid_idempotent_request') return { vybavene: true, chyba };
    // Zlá adresa alebo obsah: opakovanie nepomôže. Zle vložený kľúč sem nepatrí, ten sa dá opraviť.
    if ((stav === 400 || stav === 422) && !/api key/i.test(message)) return { vybavene: true, chyba: `odmietnuté, ${chyba}` };
    const vycerpane = name === 'daily_quota_exceeded' || name === 'monthly_quota_exceeded';
    const naChvilu = !vycerpane && (stav === 0 || stav === 409 || stav === 429 || stav >= 500);
    const pauza = PAUZY_MS[pokus];
    if (!naChvilu || pauza === undefined) return { vybavene: false, chyba, ...(naChvilu || vycerpane ? { stoj: true as const } : {}) };
    await new Promise((hotovo) => setTimeout(hotovo, pauza));
  }
}

/** Jedna obyčajná adresa – nič, čo by sa dalo čítať ako viac adries alebo meno. */
const jeAdresa = (t: string | null): t is string => /^[^\s@<>()[\],;:"\\]+@[^\s@<>()[\],;:"\\]+\.[^\s@<>()[\],;:"\\.]{2,}$/.test(t ?? '');

async function posli(e: Email, { web, odosielatel, majitel }: Davka, kluc: string): Promise<Vysledok> {
  const zakaznikovi = e.druh === 'potvrdenie' || e.druh === 'zrusenie';
  if (zakaznikovi && !jeAdresa(e.email)) return { vybavene: true, chyba: 'odmietnuté, neplatná adresa' };
  const { predmet, html, text } = zostav(e, web);
  const telo = {
    from: `${zakaznikovi ? 'ABC DVERE' : 'Web ABC DVERE'} <${odosielatel}>`,
    to: [zakaznikovi ? e.email : majitel],
    subject: predmet,
    html,
    text,
    // Aby na to neodpovedali automatické správy typu „som na dovolenke“.
    headers: { 'Auto-Submitted': 'auto-generated' },
  };
  const odpovedat = zakaznikovi ? majitel : e.email;
  const prvy = await odovzdaj(kluc, `abc/${e.id}`, jeAdresa(odpovedat) ? { ...telo, reply_to: odpovedat } : telo);
  // Majiteľ sa o zákazníkovi musí dozvedieť, aj keď sa Resendu nepáči zákazníkova adresa na odpoveď.
  if (!zakaznikovi && jeAdresa(odpovedat) && prvy.chyba?.startsWith('odmietnuté')) return odovzdaj(kluc, `abc/${e.id}/bez-odpovede`, telo);
  return prvy;
}

/** Odošle všetko, čo čaká. */
export async function odosliCakajuce(): Promise<void> {
  for (;;) {
    const davka = await databaza<Davka>('emaily_prevezmi');
    if (davka.emaily.length === 0) return;
    const kluc = Deno.env.get('RESEND_API_KEY')?.trim();
    const vysledky: { id: string; vybavene: boolean; chyba?: string }[] = [];
    let stoj = !kluc;
    for (const e of davka.emaily) {
      if (stoj) break;
      // Jeden pokazený e-mail nesmie zastaviť ostatné.
      const vysledok = await posli(e, davka, kluc!).catch((chyba: unknown): Vysledok => {
        console.error('E-mail sa nepodarilo zostaviť:', chyba);
        return { vybavene: false, chyba: 'nepodarilo sa zostaviť' };
      });
      if (vysledok.chyba) console.error(`E-mail „${e.druh}“: ${vysledok.chyba}`);
      vysledky.push({ id: e.id, vybavene: vysledok.vybavene, chyba: vysledok.chyba });
      stoj = vysledok.stoj === true;
    }
    if (!kluc) {
      console.error('Chýba RESEND_API_KEY');
      vysledky.push(...davka.emaily.map(({ id }) => ({ id, vybavene: false, chyba: 'chýba RESEND_API_KEY' })));
    }
    await databaza('emaily_hotovo', { vysledky });
    if (stoj) return;
  }
}

Deno.serve(async () => {
  try {
    await odosliCakajuce();
    return Response.json({ stav: 'ok' });
  } catch (chyba) {
    console.error(chyba);
    return Response.json({ stav: 'chyba' }, { status: 500 });
  }
});
