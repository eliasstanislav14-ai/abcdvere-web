/**
 * SPRÁVA WEBU (ZADANIE.md, kapitola 6.9) – hlavný súbor: prihlásenie, menu, prepínanie
 * obrazoviek a obnovovanie údajov. Obrazovky sú v susedných súboroch.
 */
import { ChybaZazemia, pripojenie } from '../lib/zazemie';
import { spojka, type Obrazovka } from './akcie';
import { obrazovkaCena, obrazovkaCeny } from './ceny';
import { kedy, nacitaj, nacitane, noveDopyty, noveRezervacie } from './data';
import { obrazovkaDnes } from './dnes';
import { h, hlas, ikona, opytajSa, pole, type Dieta } from './dom';
import { obrazovkaDopyt, obrazovkaDopyty } from './dopyty';
import { obrazovkaHodiny } from './hodiny';
import { obrazovkaKatalog, obrazovkaKatalogy, obrazovkaLetak, obrazovkaLetaky, obrazovkaNovyKatalog, obrazovkaNovyLetak } from './katalogy';
import { jePrihlaseny, nastavHeslo, odhlas, Odhlasene, posliObnovuHesla, prihlas, zOdkazu } from './prihlasenie';
import {
  obrazovkaBlokovat,
  obrazovkaKontrola,
  obrazovkaMimoriadny,
  obrazovkaNastavenia,
  obrazovkaPridat,
  obrazovkaRezervacia,
  obrazovkaRezervacie,
} from './rezervacie';
import { obrazovkaUpozornenia, priTuknuti, vypniUpozornenia, zistiUpozornenia } from './upozornenia';
import { obrazovkaSofia } from './sofia';
import { obrazovkaHistoria, obrazovkaWeb, obrazovkaZverejnenie, obrazovkaZverejnit } from './web';
import { pocetZmien } from './web-data';
import { ADRESY_KATALOGOV, obnovWeb } from './web-spolocne';

const OBNOVIT_KAZDYCH_MS = 60_000;
const NAJKRATSIE_HESLO = 10;

const koren = document.querySelector<HTMLElement>('[data-sprava]')!;

const OBRAZOVKY = new Map<string, (id: string) => Obrazovka | null>([
  ['dnes', obrazovkaDnes],
  ['rezervacie', obrazovkaRezervacie],
  // Keď hľadaná vec už neexistuje, ukáže sa zoznam.
  ['rezervacia', (id) => obrazovkaRezervacia(id) ?? obrazovkaRezervacie()],
  ['pridat', obrazovkaPridat],
  ['blokovat', obrazovkaBlokovat],
  ['mimoriadny', obrazovkaMimoriadny],
  ['kontrola', obrazovkaKontrola],
  ['nastavenia', obrazovkaNastavenia],
  ['upozornenia', obrazovkaUpozornenia],
  ['dopyty', obrazovkaDopyty],
  ['dopyt', (id) => obrazovkaDopyt(id) ?? obrazovkaDopyty('')],
  ['hodiny', obrazovkaHodiny],
  ['vynimka', obrazovkaHodiny],
  ['web', obrazovkaWeb],
  ['ceny', obrazovkaCeny],
  ['cena', obrazovkaCena],
  ['sofia', obrazovkaSofia],
  ['katalogy', obrazovkaKatalogy],
  ['katalog', obrazovkaKatalog],
  ['novy-katalog', obrazovkaNovyKatalog],
  ['letaky', obrazovkaLetaky],
  ['letak', obrazovkaLetak],
  ['novy-letak', obrazovkaNovyLetak],
  ['zverejnit', obrazovkaZverejnit],
  ['zverejnenie', obrazovkaZverejnenie],
  ['historia', obrazovkaHistoria],
]);

// --- Prihlásená časť -------------------------------------------------------------------------

/** Práve ukázaná obrazovka; null = prihlásenie alebo načítavanie. */
let aktualna: Obrazovka | null = null;
/** Adresa práve ukázanej obrazovky. */
let aktualnaAdresa = '';

/** Podľa čoho sa po prekreslení nájde ten istý prvok, aby sa ovládanie klávesnicou nestratilo. */
function stopa(): string | null {
  const prvok = document.activeElement;
  if (!prvok || !koren.contains(prvok)) return null;
  if (prvok.matches('h1')) return 'h1';
  if (prvok.id && !prvok.id.startsWith('pole-')) return `#${CSS.escape(prvok.id)}`;
  if (prvok instanceof HTMLInputElement && prvok.type === 'radio') return `input[name="${prvok.name}"][value="${prvok.value}"]`;
  const adresa = prvok.getAttribute('href');
  return adresa && `a[href="${CSS.escape(adresa)}"]`;
}

function kresli({ fokus = false } = {}) {
  const [nazov = '', id = ''] = window.location.hash.slice(1).split('/');
  if (nazov === 'heslo') return ukazNoveHeslo();
  aktualna?.zrus?.();
  const obrazovka = (OBRAZOVKY.get(nazov) ?? obrazovkaDnes)(id)!;
  aktualna = obrazovka;
  aktualnaAdresa = window.location.hash;

  const noveR = noveRezervacie().length;
  const noveD = noveDopyty().length;
  const zalozka = (kluc: Obrazovka['zalozka'], text: string, pocet = 0, coho = 'nové') =>
    h(
      'a',
      { class: 'nav', href: `#${kluc}`, 'aria-current': obrazovka.zalozka === kluc && (nazov === kluc ? 'page' : 'true') },
      ikona(kluc),
      text,
      pocet > 0 && h('span', { class: 'nav__pocet' }, pocet, h('span', { class: 'len-pre-citacky' }, ` ${coho}`)),
    );

  const predtym = fokus ? null : stopa();
  const posun = window.scrollY;
  const nadpis = h('h1', { tabindex: '-1' }, obrazovka.titul);
  koren.className = obrazovka.pas ? 'app s-pasom' : 'app';
  koren.replaceChildren(
    h(
      'header',
      { class: 'app__hore' },
      obrazovka.spat
        ? h('a', { class: 'spat', href: obrazovka.spat[0] }, ikona('spat'), obrazovka.spat[1])
        : h('p', { class: 'app__znacka' }, 'ABC DVERE ', h('span', null, 'Správa')),
      obrazovka.hore,
    ),
    h('main', { class: 'app__obsah' }, h('div', null, nadpis, obrazovka.podtitul && h('p', { class: 'podtitul' }, obrazovka.podtitul)), obrazovka.obsah),
    obrazovka.pas || '',
    h(
      'nav',
      { class: 'app__nav', 'aria-label': 'Časti správy' },
      zalozka('dnes', 'Dnes'),
      zalozka('rezervacie', 'Rezervácie', noveR),
      zalozka('dopyty', 'Dopyty', noveD),
      zalozka('hodiny', 'Hodiny'),
      zalozka('web', 'Web', pocetZmien(), 'nezverejnené'),
      h('a', { class: 'nav nav--pod', href: '#ceny', 'aria-current': ['ceny', 'cena', 'sofia'].includes(nazov) && 'page' }, 'Ceny dverí'),
      h('a', { class: 'nav nav--pod', href: '#katalogy', 'aria-current': ADRESY_KATALOGOV.includes(nazov) && 'page' }, 'Katalógy a letáky'),
    ),
  );
  document.title = `${noveR + noveD > 0 ? `(${noveR + noveD}) ` : ''}${obrazovka.titul} – Správa ABC DVERE`;

  if (fokus) {
    window.scrollTo(0, 0);
    nadpis.focus({ preventScroll: true });
  } else {
    window.scrollTo(0, posun);
    if (predtym) koren.querySelector<HTMLElement>(predtym)?.focus({ preventScroll: true });
  }
}

/** Je na obrazovke niečo rozpísané? Vtedy sa sama neprekreslí, aby sa nič nestratilo. */
const rozpisane = () =>
  aktualna?.formular === true ||
  document.querySelector('dialog[open]') !== null ||
  [...koren.querySelectorAll('textarea')].some((t) => t === document.activeElement || t.value !== t.defaultValue);

function spojenie(text: string) {
  const pas = document.querySelector<HTMLElement>('[data-spojenie]')!;
  pas.textContent = text;
  pas.hidden = text === '';
}

/** Prekreslí, len keď nie je nič rozpísané. */
function kresliPotichu() {
  if (aktualna && !rozpisane()) kresli();
}

async function obnovPotichu() {
  if (!aktualna || document.hidden) return;
  try {
    // Zmeny webu od iného správcu stačí sledovať, kým je otvorená záložka Web.
    const [zmena, zmenaCien] = await Promise.all([nacitaj(), aktualna.zalozka === 'web' && obnovWeb()]);
    spojenie('');
    if (zmena || zmenaCien) kresliPotichu();
  } catch (chyba) {
    if (!aktualna) return;
    if (chyba instanceof Odhlasene) ukazPrihlasenie('Prihláste sa, prosím, znova.');
    else spojenie(`Bez spojenia. Údaje sú z času: ${kedy(nacitane().toISOString())}.`);
  }
}

// --- Prihlásenie -------------------------------------------------------------------------------

function okno(nadpis: string, ...obsah: Dieta[]) {
  aktualna?.zrus?.();
  aktualna = null;
  spojenie('');
  koren.className = 'prihlasenie';
  koren.replaceChildren(
    h(
      'main',
      { class: 'prihlasenie__okno' },
      h('p', { class: 'app__znacka' }, 'ABC DVERE ', h('span', null, 'Správa webu')),
      h('h1', { tabindex: '-1' }, nadpis),
      ...obsah,
    ),
  );
  document.title = `${nadpis} – Správa ABC DVERE`;
}

/** Formulár v okne: počas odosielania je tlačidlo vypnuté, chyba sa ukáže nad ním. */
function formularOkna(tlacidlo: string, polia: Dieta, odoslat: (hodnota: (nazov: string) => string) => Promise<string | null>) {
  const chyba = h('p', { class: 'chyba', role: 'alert', hidden: true });
  const odosli = h('button', { class: 'tlacidlo tlacidlo--zlte tlacidlo--siroke' }, tlacidlo);
  async function priOdoslani(udalost: Event) {
    udalost.preventDefault();
    const udaje = new FormData(udalost.currentTarget as HTMLFormElement);
    odosli.disabled = true;
    chyba.hidden = true;
    const sprava = await odoslat((nazov) => String(udaje.get(nazov) ?? ''));
    odosli.disabled = false;
    chyba.textContent = sprava;
    chyba.hidden = !sprava;
  }
  return h('form', { class: 'formular', onsubmit: (e: Event) => void priOdoslani(e) }, polia, chyba, odosli);
}

const polickoEmail = () => h('input', { name: 'email', type: 'email', required: true, autocomplete: 'username', autocapitalize: 'none' });
const odkaz = (text: string, priKliku: () => void) => h('button', { type: 'button', class: 'odkaz', onclick: priKliku }, text);

function ukazPrihlasenie(sprava = '') {
  okno(
    'Prihlásenie',
    sprava && h('p', { class: 'varovanie', role: 'status' }, sprava),
    formularOkna(
      'Prihlásiť sa',
      [pole('E-mail', polickoEmail()), pole('Heslo', h('input', { name: 'heslo', type: 'password', required: true, autocomplete: 'current-password' }))],
      async (hodnota) => {
        const chyba = await prihlas(hodnota('email').trim(), hodnota('heslo'));
        if (!chyba) await otvor();
        return chyba;
      },
    ),
    odkaz('Zabudol som heslo', ukazZabudnute),
    h('p', { class: 'male' }, 'Telefón si prihlásenie zapamätá, netreba ho zadávať každý deň.'),
  );
}

function ukazZabudnute() {
  okno(
    'Zabudol som heslo',
    h('p', null, 'Napíšte svoj e-mail. Pošleme vám odkaz, cez ktorý si nastavíte nové heslo.'),
    formularOkna('Poslať odkaz', pole('E-mail', polickoEmail()), async (hodnota) => {
      const chyba = await posliObnovuHesla(hodnota('email').trim());
      if (!chyba) ukazPoslane();
      return chyba;
    }),
    odkaz('Späť na prihlásenie', () => ukazPrihlasenie()),
  );
  koren.querySelector('input')!.focus();
}

function ukazPoslane() {
  okno(
    'Pozrite si e-mail',
    h('p', null, 'Ak sa s týmto e-mailom dá prihlásiť, odkaz je na ceste. Skontrolujte aj nevyžiadanú poštu.'),
    h('p', { class: 'male' }, 'Ak do pár minút nič nepríde, heslo vám obnoví Stanislav.'),
    odkaz('Späť na prihlásenie', () => ukazPrihlasenie()),
  );
  koren.querySelector('h1')!.focus();
}

function ukazNoveHeslo() {
  const zoSpravy = aktualna !== null;
  const policko = (nazov: string) => h('input', { name: nazov, type: 'password', required: true, minlength: NAJKRATSIE_HESLO, autocomplete: 'new-password' });
  okno(
    'Nové heslo',
    formularOkna('Uložiť heslo', [pole('Nové heslo', policko('heslo'), `aspoň ${NAJKRATSIE_HESLO} znakov`), pole('Ešte raz to isté', policko('znova'))], async (hodnota) => {
      if (hodnota('heslo') !== hodnota('znova')) return 'Heslá sa nezhodujú. Napíšte ich znova.';
      const chyba = await nastavHeslo(hodnota('heslo'));
      if (chyba) return chyba;
      history.replaceState(null, '', window.location.pathname);
      await otvor();
      hlas('Nové heslo je uložené');
      return null;
    }),
    zoSpravy &&
      odkaz('Nechať staré heslo', () => {
        history.replaceState(null, '', '#nastavenia');
        void otvor();
      }),
  );
}

/** Po prihlásení načíta údaje a ukáže úvodnú obrazovku. */
async function otvor(): Promise<void> {
  okno('Načítavam…');
  try {
    await nacitaj();
  } catch (chyba) {
    if (chyba instanceof Odhlasene) return ukazPrihlasenie('Prihláste sa, prosím, znova.');
    const bezPrava = chyba instanceof ChybaZazemia && chyba.stav === 403;
    return okno(
      bezPrava ? 'Tento účet nemá prístup' : 'Nepodarilo sa spojiť',
      h('p', null, bezPrava ? 'Prihláste sa iným e-mailom alebo dajte vedieť Stanislavovi.' : 'Skontrolujte internet a skúste to znova.'),
      !bezPrava && h('button', { type: 'button', class: 'tlacidlo tlacidlo--zlte', onclick: () => void otvor() }, 'Skúsiť znova'),
      odkaz('Odhlásiť sa', () => void odhlasSa()),
    );
  }
  kresli({ fokus: true });
  // Upozornenia a zmeny na webe sa overia až potom – na rezervácie sa kvôli nim nečaká.
  const [zmenaUpozorneni] = await Promise.all([zistiUpozornenia(), aktualna?.zalozka === 'web' || obnovWeb().catch(() => false)]);
  if (zmenaUpozorneni || pocetZmien() > 0 || window.location.hash === '#upozornenia') kresliPotichu();
}

/** Ťuknutie na upozornenie, keď je správa už otvorená: načítať novinky a ukázať, čoho sa týka. */
async function otvorZUpozornenia(adresa: string) {
  if (aktualna) {
    try {
      await nacitaj();
    } catch (chyba) {
      if (chyba instanceof Odhlasene) ukazPrihlasenie('Prihláste sa, prosím, znova.');
    }
  }
  if (window.location.hash !== adresa) window.location.hash = adresa;
  else if (aktualna) kresli({ fokus: true });
}

async function odhlasSa() {
  history.replaceState(null, '', window.location.pathname);
  okno('Odhlasujem…');
  await vypniUpozornenia();
  await odhlas();
  ukazPrihlasenie();
}

// --- Spustenie ------------------------------------------------------------------------------------

function spust(): void {
  // Správa sa nesmie dať vložiť do cudzej stránky.
  if (window.top !== window.self) return;
  if (!pripojenie()) return okno('Správa ešte nie je zapojená', h('p', null, 'Zapne sa, keď bude hotová databáza.'));
  const zEmailu = zOdkazu();
  if (zEmailu === 'heslo') return ukazNoveHeslo();
  if (zEmailu === 'neplatny') return ukazPrihlasenie('Odkaz z e-mailu už neplatí. Požiadajte o nový cez „Zabudol som heslo“.');
  if (!jePrihlaseny()) return ukazPrihlasenie();
  void otvor();
}

spojka.kresli = () => kresli();
spojka.potichu = kresliPotichu;
spojka.odhlasene = () => ukazPrihlasenie('Prihláste sa, prosím, znova.');

/** Odchod z formulára s neuloženými zmenami. Vráti, či sa naozaj odchádza. */
async function odchod(): Promise<boolean> {
  if (window.location.hash === aktualnaAdresa || !aktualna?.neulozene?.()) return true;
  const nechat = await opytajSa({
    nadpis: 'Zmeny ešte nie sú uložené',
    text: h('p', null, `${aktualna.titul}: čo ste napísali, sa odchodom stratí.`),
    ano: 'Odísť bez uloženia',
    nie: 'Vrátiť sa k úprave',
    nebezpecne: true,
  });
  if (!nechat) history.replaceState(null, '', aktualnaAdresa);
  return nechat;
}

window.addEventListener('hashchange', () => {
  if (window.location.hash === '#odhlasit') void odhlasSa();
  // Odkaz z e-mailu otvorený v tom istom okne.
  else if (/[#&](access_token|error)=/.test(window.location.hash)) spust();
  else if (aktualna) void odchod().then((ide) => ide && kresli({ fokus: true }));
});
priTuknuti((adresa) => void otvorZUpozornenia(adresa));
document.addEventListener('visibilitychange', () => void obnovPotichu());
window.setInterval(() => void obnovPotichu(), OBNOVIT_KAZDYCH_MS);
spust();
