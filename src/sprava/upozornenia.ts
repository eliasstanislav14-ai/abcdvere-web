/**
 * UPOZORNENIA NA TELEFÓN – správa na ploche, zapnutie, vypnutie, skúška.
 *
 * Telefón dostane od prehliadača vlastnú adresu a kľúč; tie sa uložia do databázy a nová
 * rezervácia alebo dopyt na ne pošle krátku správu bez mena a čísla zákazníka. Samotné
 * upozornenie ukazuje public/sprava/sw.js. Každý telefón sa zapína zvlášť.
 */
import { cesta } from '../lib/cesta';
import { spojka, type Obrazovka } from './akcie';
import { volaj } from './data';
import { h, hlas, ikona, type Dieta, type NazovIkony } from './dom';
import { Odhlasene } from './prihlasenie';

const PAMAT = 'abc-upozornenia';

/** Čo si telefón pamätá. */
interface Pamat {
  /** Človek si tu upozornenia zapol – keby ich telefón stratil alebo zakázal, treba to povedať. */
  zapol?: boolean;
  /** Správa je uložená na ploche. */
  naPloche?: boolean;
  /** Výzvy, na ktoré odpovedal „Teraz nie“. */
  bezPlochy?: boolean;
  bezUpozorneni?: boolean;
}

/** Ponuka prehliadača „uložiť na plochu“ (Chrome a príbuzné prehliadače). */
interface PonukaPlochy extends Event {
  prompt(): Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

type Stav = 'vypnute' | 'zapnute' | 'zakazane' | 'nevie';

function citaj(): Pamat {
  try {
    return (JSON.parse(localStorage.getItem(PAMAT) ?? '{}') as Pamat | null) ?? {};
  } catch {
    return {};
  }
}
function zapis(zmena: Pamat) {
  try {
    localStorage.setItem(PAMAT, JSON.stringify({ ...citaj(), ...zmena }));
  } catch {
    /* súkromné okno – výzva sa nabudúce ukáže znova */
  }
}

const jeIphone = /iPhone|iPad|iPod/.test(navigator.userAgent);
const jeTelefon = jeIphone || /Android|Mobile/.test(navigator.userAgent);
const zPlochy = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
const vieUpozornenia = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
/** „na tomto telefóne“ alebo „v tomto počítači“ */
const kde = jeTelefon ? 'na tomto telefóne' : 'v tomto počítači';

/** Verejný kľúč odosielateľa; null = odosielanie ešte nie je pripravené a správa o ňom mlčí. */
let kluc: string | null = null;
let stav: Stav = vieUpozornenia ? 'vypnute' : 'nevie';
let zistene = false;
let ponuka: PonukaPlochy | null = null;

export const upozorneniaPripravene = () => kluc !== null;

// --- Spojenie s telefónom a databázou ---------------------------------------------------------

const registracia = () => navigator.serviceWorker.getRegistration(cesta('sprava/'));
const odberTelefonu = async () => (await (await registracia())?.pushManager.getSubscription()) ?? null;

const zBase64 = (text: string) => Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (z) => z.charCodeAt(0));
const doBase64 = (b: ArrayBuffer | null) =>
  b ? btoa(String.fromCharCode(...new Uint8Array(b))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '') : '';

/** Vyžiada od prehliadača adresu pre upozornenia a uloží ju do databázy. Povolenie už musí byť. */
async function prihlasTelefon(): Promise<void> {
  await navigator.serviceWorker.register(cesta('sprava/sw.js'), { scope: cesta('sprava/') });
  const { pushManager } = await navigator.serviceWorker.ready;
  let odber = await pushManager.getSubscription();
  if (odber && doBase64(odber.options.applicationServerKey) !== kluc) {
    await odber.unsubscribe();
    odber = null;
  }
  odber ??= await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: zBase64(kluc!) });
  const { vysledok } = await volaj<{ vysledok: string }>('sprava_zapni_upozornenia', {
    adresa: odber.endpoint,
    kluc: doBase64(odber.getKey('p256dh')),
    tajomstvo: doBase64(odber.getKey('auth')),
  });
  if (vysledok !== 'ok') throw new Error(vysledok);
}

/** Pri každom otvorení správy zistí, ako na tom tento telefón je, a stratené prihlásenie obnoví. Vráti, či sa niečo zmenilo. */
export async function zistiUpozornenia(): Promise<boolean> {
  const predtym = `${kluc} ${stav}`;
  try {
    const odber = vieUpozornenia ? await odberTelefonu() : null;
    const odpoved = await volaj<{ kluc: string | null; zapnute: boolean }>('sprava_upozornenia', { adresa: odber?.endpoint ?? null });
    kluc = odpoved.kluc;
    if (kluc && vieUpozornenia) {
      const plati = odpoved.zapnute && doBase64(odber?.options.applicationServerKey ?? null) === kluc;
      if (Notification.permission === 'denied') stav = 'zakazane';
      else if (Notification.permission === 'default') stav = 'vypnute';
      else if (plati) stav = 'zapnute';
      else if (citaj().zapol) {
        await prihlasTelefon();
        stav = 'zapnute';
      } else stav = 'vypnute';
    }
  } catch {
    // Bez internetu alebo so staršou databázou: upozornenia sú navyše, správa funguje ďalej.
  }
  zistene = true;
  return predtym !== `${kluc} ${stav}`;
}

async function zapni(tlacidlo: HTMLButtonElement) {
  tlacidlo.disabled = true;
  try {
    // Otázka telefónu „Povoliť upozornenia?“ musí nasledovať hneď po ťuknutí.
    const povolenie = await Notification.requestPermission();
    if (povolenie === 'granted') {
      // Prvé prihlásenie u doručovacej služby vie trvať aj niekoľko sekúnd.
      hlas('Zapínam…');
      await prihlasTelefon();
      stav = 'zapnute';
      zapis({ zapol: true, bezUpozorneni: false });
      hlas(`Upozornenia ${kde} sú zapnuté`);
    } else if (povolenie === 'denied') {
      stav = 'zakazane';
      zapis({ zapol: true });
    } else {
      hlas('Upozornenia ostali vypnuté. Keď sa telefón opýta, ťuknite na „Povoliť“.', true);
    }
  } catch (chyba) {
    if (chyba instanceof Odhlasene) return spojka.odhlasene();
    stav = 'vypnute';
    hlas('Upozornenia sa nepodarilo zapnúť. Skontrolujte internet a skúste to znova.', true);
  } finally {
    tlacidlo.disabled = false;
  }
  spojka.kresli();
}

/** Vypne upozornenia na tomto telefóne (aj pri odhlásení). Telefón ich prestane prijímať, aj keby databáza neodpovedala. */
export async function vypniUpozornenia(): Promise<void> {
  zapis({ zapol: false });
  if (stav === 'zapnute') stav = 'vypnute';
  try {
    const odber = vieUpozornenia ? await odberTelefonu() : null;
    if (!odber) return;
    await Promise.allSettled([volaj('sprava_vypni_upozornenia', { adresa: odber.endpoint }), odber.unsubscribe()]);
  } catch {
    /* prehliadač bez upozornení – nie je čo vypínať */
  }
}

async function vypni(tlacidlo: HTMLButtonElement) {
  tlacidlo.disabled = true;
  await vypniUpozornenia();
  // Vypol ich sám – výzva na obrazovke Dnes ho nemá presviedčať.
  zapis({ bezUpozorneni: true });
  hlas(`Upozornenia ${kde} sú vypnuté`);
  spojka.kresli();
}

async function skus(tlacidlo: HTMLButtonElement) {
  tlacidlo.disabled = true;
  try {
    const poslat = async () => (await volaj<{ vysledok: string }>('sprava_skus_upozornenie', { adresa: (await odberTelefonu())?.endpoint ?? null })).vysledok;
    if ((await poslat()) !== 'ok') {
      // Databáza o telefóne nevie – prihlási sa znova a skúsi sa to ešte raz.
      await prihlasTelefon();
      if ((await poslat()) !== 'ok') throw new Error('vypnute');
    }
    hlas('Skúšobné upozornenie je na ceste. Malo by prísť do pár sekúnd.');
  } catch (chyba) {
    if (chyba instanceof Odhlasene) return spojka.odhlasene();
    hlas('Skúšobné upozornenie sa nepodarilo poslať. Skontrolujte internet a skúste to znova.', true);
  } finally {
    tlacidlo.disabled = false;
  }
}

async function skusZnova() {
  await zistiUpozornenia();
  if (stav === 'zakazane') hlas('V telefóne sú stále zakázané.', true);
  spojka.kresli();
}

// --- Správa na ploche ---------------------------------------------------------------------------

window.addEventListener('beforeinstallprompt', (udalost) => {
  // Prehliadač správu ponúka na uloženie – ukážeme vlastné tlačidlo. Znamená to aj, že na ploche ešte (alebo už) nie je.
  udalost.preventDefault();
  ponuka = udalost as PonukaPlochy;
  zapis({ naPloche: false });
  prekresliDnes();
});
window.addEventListener('appinstalled', () => {
  ponuka = null;
  zapis({ naPloche: true });
  hlas('Správa je na ploche. Nabudúce ju otvorte ikonou ABC DVERE.');
  prekresliDnes();
});

/** Výzvy sú len na obrazovke Dnes; inde by prekreslenie len prekážalo. */
function prekresliDnes() {
  if (kluc && ['', '#dnes'].includes(window.location.hash) && document.querySelector('.app')) spojka.kresli();
}

async function ulozNaPlochu() {
  const { outcome } = await ponuka!.prompt();
  // Ponuka sa dá použiť len raz; ďalšiu pošle prehliadač sám.
  ponuka = null;
  if (outcome === 'dismissed') spojka.kresli();
}

// --- Ťuknutie na upozornenie ------------------------------------------------------------------------

/** Správa je už otvorená a človek ťukol na upozornenie. */
export function priTuknuti(otvor: (adresa: string) => void) {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.addEventListener('message', (udalost: MessageEvent<{ upozornenie?: unknown } | null>) => {
    const adresa = udalost.data?.upozornenie;
    if (typeof adresa === 'string' && /^#[a-z]+(\/[0-9a-f-]+)?$/.test(adresa)) otvor(adresa);
  });
}

// --- Vzhľad ---------------------------------------------------------------------------------------

const vyzva = (obrazok: NazovIkony, nadpis: string, text: Dieta, tlacidlo: Dieta, neskor: () => void) =>
  h(
    'section',
    { class: 'vyzva', 'aria-labelledby': 'vyzva-nadpis' },
    ikona(obrazok),
    h('div', null, h('h2', { id: 'vyzva-nadpis' }, nadpis), h('p', { class: 'male' }, text)),
    tlacidlo,
    h(
      'button',
      {
        type: 'button',
        class: 'odkaz',
        onclick: () => {
          neskor();
          spojka.kresli();
        },
      },
      'Teraz nie',
    ),
  );

const naKliknutie = (praca: (tlacidlo: HTMLButtonElement) => Promise<void>) => (e: Event) => void praca(e.currentTarget as HTMLButtonElement);

const zakazane = (navyse?: Dieta) =>
  h(
    'div',
    { class: 'varovanie', role: 'alert' },
    h('strong', null, 'Upozornenia nechodia'),
    h(
      'p',
      null,
      jeTelefon && (zPlochy() || citaj().naPloche)
        ? 'V telefóne sú pre ABC DVERE zakázané. Podržte prst na ikone ABC DVERE, ťuknite na „Informácie o aplikácii“, potom „Upozornenia“ a zapnite ich.'
        : 'V prehliadači sú pre túto stránku zakázané. Otvorte ponuku vľavo od adresy stránky, pri „Upozornenia“ zvoľte „Povoliť“ a načítajte stránku znova.',
    ),
    h('button', { type: 'button', class: 'tlacidlo tlacidlo--tiche', onclick: () => void skusZnova() }, 'Skúsiť znova'),
    navyse,
  );

/** Výzva hore na obrazovke Dnes: najprv uložiť na plochu, potom zapnúť upozornenia. Na počítači nič neponúka. */
export function vyzvaUpozornenia(): Dieta {
  if (!kluc) return null;
  const pamat = citaj();
  if (stav === 'zakazane' && pamat.zapol) {
    return zakazane(
      h(
        'button',
        {
          type: 'button',
          class: 'odkaz',
          onclick: () => {
            zapis({ zapol: false, bezUpozorneni: true });
            spojka.kresli();
          },
        },
        'Nechcem upozornenia',
      ),
    );
  }
  if (!jeTelefon || stav === 'zapnute') return null;
  if (!zPlochy() && !pamat.naPloche && !pamat.bezPlochy) {
    const prinos = 'Otvoríte ju jedným ťuknutím ako aplikáciu a budú vám na nej chodiť upozornenia.';
    return vyzva(
      'plocha',
      'Majte správu na ploche',
      ponuka
        ? prinos
        : `${prinos} ${jeIphone ? 'Ťuknite na „Zdieľať“ a potom na „Pridať na plochu“.' : 'V ponuke prehliadača (tri bodky) ťuknite na „Pridať na plochu“.'}`,
      ponuka && h('button', { type: 'button', class: 'tlacidlo tlacidlo--zlte tlacidlo--siroke', onclick: () => void ulozNaPlochu() }, 'Uložiť na plochu'),
      () => zapis({ bezPlochy: true }),
    );
  }
  if (stav !== 'vypnute' || pamat.bezUpozorneni) return null;
  return vyzva(
    'zvonec',
    'Upozornenia na tomto telefóne',
    'Keď príde nová rezervácia alebo dopyt, telefón vám dá vedieť.',
    h('button', { type: 'button', class: 'tlacidlo tlacidlo--zlte tlacidlo--siroke', onclick: naKliknutie(zapni) }, 'Zapnúť upozornenia'),
    () => zapis({ bezUpozorneni: true }),
  );
}

export function obrazovkaUpozornenia(): Obrazovka {
  const spolocne: Omit<Obrazovka, 'obsah'> = { zalozka: 'rezervacie', spat: ['#rezervacie', 'Rezervácie'], titul: 'Upozornenia' };
  if (!kluc) return { ...spolocne, obsah: h('p', { class: 'prazdne' }, zistene ? 'Upozornenia teraz nie sú dostupné. Skúste to neskôr.' : 'Zisťujem…') };
  const zapnute = stav === 'zapnute';
  return {
    ...spolocne,
    obsah: [
      stav === 'zakazane' && zakazane(),
      stav === 'nevie' &&
        h(
          'p',
          { class: 'varovanie' },
          jeIphone
            ? 'Na iPhone najprv uložte správu na plochu: ťuknite na „Zdieľať“ a potom na „Pridať na plochu“. Potom ju otvorte ikonou ABC DVERE.'
            : 'Tento prehliadač upozornenia nevie ukázať. Otvorte správu v prehliadači Chrome.',
        ),
      (zapnute || stav === 'vypnute') &&
        h(
          'div',
          { class: 'nast nast--spinac' },
          h(
            'div',
            null,
            h('strong', { id: 'spinac-nazov' }, `Upozornenia ${kde}`),
            h('p', { class: 'male' }, `${zapnute ? 'Zapnuté' : 'Vypnuté'}. Každý telefón${jeTelefon ? '' : ' a počítač'} sa zapína zvlášť.`),
          ),
          h('button', {
            id: 'spinac',
            type: 'button',
            class: 'spinac',
            role: 'switch',
            'aria-checked': String(zapnute),
            'aria-labelledby': 'spinac-nazov',
            onclick: naKliknutie(zapnute ? vypni : zapni),
          }),
        ),
      zapnute && h('button', { type: 'button', class: 'tlacidlo tlacidlo--tiche', id: 'skusobne', onclick: naKliknutie(skus) }, 'Poslať skúšobné upozornenie'),
      h(
        'section',
        { class: 'skupina-blok' },
        h('h2', { class: 'skupina' }, jeTelefon ? 'Kedy dá telefón vedieť' : 'Kedy prídu'),
        h(
          'ul',
          { class: 'nast odrazky' },
          ['nová rezervácia z webu', 'zákazník zrušil návštevu', 'nový dopyt', 'prosba „Zavolajte mi späť“', 'rezervácie sa samy pozastavili, lebo ich prišlo priveľa'].map((x) =>
            h('li', null, x),
          ),
        ),
      ),
      h('p', { class: 'male' }, `Meno ani telefón zákazníka v upozornení nie sú.${jeTelefon ? ' V noci sa riadi režimom Nerušiť vo vašom telefóne.' : ''}`),
    ],
  };
}
