/**
 * PRIHLÁSENIE DO SPRÁVY – účty spravuje Supabase, verejná registrácia je vypnutá.
 * Prehliadač si prihlásenie pamätá, kým sa človek neodhlási.
 */
import { ChybaZazemia, poziadaj } from '../lib/zazemie';

const PAMAT = 'abc-sprava';
/** Prihlásenie sa obnoví minútu pred vypršaním. */
const REZERVA_MS = 60_000;

/** Prihlásenie vypršalo alebo chýba – treba sa prihlásiť znova. */
export class Odhlasene extends Error {}

interface Zetony {
  pristup: string;
  obnova: string;
  /** Dokedy platí (čas v milisekundách). */
  dokedy: number;
}

interface OdpovedPrihlasenia {
  access_token: string;
  refresh_token: string;
  expires_in: number;
}

// Keď prehliadač pamäť nedovolí (súkromné okno), prihlásenie vydrží aspoň do zatvorenia stránky.
let vPamati: Zetony | null = null;

function citaj(): Zetony | null {
  try {
    return JSON.parse(localStorage.getItem(PAMAT) ?? 'null') as Zetony | null;
  } catch {
    return vPamati;
  }
}

function zapis(z: Zetony | null) {
  vPamati = z;
  try {
    if (z) localStorage.setItem(PAMAT, JSON.stringify(z));
    else localStorage.removeItem(PAMAT);
  } catch {
    /* ostáva v pamäti stránky */
  }
}

const prijmi = (o: OdpovedPrihlasenia) => zapis({ pristup: o.access_token, obnova: o.refresh_token, dokedy: Date.now() + o.expires_in * 1000 });

export const jePrihlaseny = () => citaj() !== null;

/** Vráti null, keď sa podarilo, inak vetu, čo sa stalo. */
export async function prihlas(email: string, heslo: string): Promise<string | null> {
  try {
    prijmi(await poziadaj<OdpovedPrihlasenia>('/auth/v1/token?grant_type=password', { telo: { email, password: heslo } }));
    return null;
  } catch (chyba) {
    const stav = chyba instanceof ChybaZazemia ? chyba.stav : 0;
    if (stav === 400 || stav === 401) return 'E-mail alebo heslo nesedí. Skúste to znova.';
    if (stav === 429) return 'Priveľa pokusov za sebou. Počkajte chvíľu a skúste to znova.';
    return 'Nepodarilo sa spojiť. Skontrolujte internet a skúste to znova.';
  }
}

export async function odhlas() {
  const z = citaj();
  zapis(null);
  if (z) await poziadaj('/auth/v1/logout?scope=local', { prihlasenie: z.pristup }).catch(() => null);
}

let prebieha: Promise<string> | null = null;

/** Vymení končiace prihlásenie za nové. Keď je správa otvorená vo viacerých oknách, robí to len jedno. */
function obnov(stary: string): Promise<string> {
  prebieha ??= (async () => {
    const praca = async () => {
      const z = citaj();
      if (!z) throw new Odhlasene();
      // Medzitým ho už obnovilo iné okno.
      if (z.pristup !== stary) return z.pristup;
      try {
        prijmi(await poziadaj<OdpovedPrihlasenia>('/auth/v1/token?grant_type=refresh_token', { telo: { refresh_token: z.obnova } }));
      } catch (chyba) {
        if (chyba instanceof ChybaZazemia && chyba.stav >= 400 && chyba.stav < 500 && chyba.stav !== 429) {
          zapis(null);
          throw new Odhlasene();
        }
        throw chyba;
      }
      return citaj()!.pristup;
    };
    return navigator.locks ? ((await navigator.locks.request('abc-sprava-obnova', praca)) as string) : praca();
  })().finally(() => (prebieha = null));
  return prebieha;
}

/** Spustí volanie s platným prihlásením; keď ho zázemie odmietne, raz ho skúsi obnoviť. */
export async function sPrihlasenim<T>(volanie: (pristup: string) => Promise<T>): Promise<T> {
  const z = citaj();
  if (!z) throw new Odhlasene();
  const pristup = z.dokedy - Date.now() < REZERVA_MS ? await obnov(z.pristup) : z.pristup;
  try {
    return await volanie(pristup);
  } catch (chyba) {
    if (!(chyba instanceof ChybaZazemia) || chyba.stav !== 401) throw chyba;
    try {
      return await volanie(await obnov(pristup));
    } catch (druha) {
      if (druha instanceof ChybaZazemia && druha.stav === 401) {
        zapis(null);
        throw new Odhlasene();
      }
      throw druha;
    }
  }
}

/** Pošle e-mail s odkazom na nové heslo. Či účet existuje, sa zámerne neprezradí. */
export async function posliObnovuHesla(email: string): Promise<string | null> {
  const kam = `${window.location.origin}${window.location.pathname}`;
  try {
    await poziadaj(`/auth/v1/recover?redirect_to=${encodeURIComponent(kam)}`, { telo: { email } });
    return null;
  } catch (chyba) {
    return chyba instanceof ChybaZazemia && chyba.stav === 429
      ? 'Odkaz sme už poslali. Počkajte chvíľu a skúste to znova.'
      : 'Nepodarilo sa spojiť. Skontrolujte internet a skúste to znova.';
  }
}

export async function nastavHeslo(heslo: string): Promise<string | null> {
  try {
    await sPrihlasenim((pristup) => poziadaj('/auth/v1/user', { metoda: 'PUT', telo: { password: heslo }, prihlasenie: pristup }));
    return null;
  } catch (chyba) {
    if (chyba instanceof Odhlasene) return 'Odkaz už neplatí. Požiadajte o nový.';
    const kod = chyba instanceof ChybaZazemia ? chyba.message : '';
    if (kod === 'same_password') return 'Toto heslo už máte. Vymyslite iné.';
    if (kod === 'weak_password') return 'Heslo je príliš jednoduché. Vymyslite dlhšie.';
    return 'Heslo sa nepodarilo zmeniť. Skúste to znova.';
  }
}

/** Odkaz z e-mailu (nové heslo, pozvánka) prinesie prihlásenie v adrese za znakom #. */
export function zOdkazu(): 'heslo' | 'neplatny' | null {
  const p = new URLSearchParams(window.location.hash.slice(1));
  const jeChyba = p.has('error') || p.has('error_code');
  const pristup = p.get('access_token');
  if (!jeChyba && !pristup) return null;
  // Prihlásenie nesmie ostať v adrese ani v histórii prehliadača.
  history.replaceState(null, '', window.location.pathname);
  const obnova = p.get('refresh_token');
  if (jeChyba || !pristup || !obnova) return 'neplatny';
  prijmi({ access_token: pristup, refresh_token: obnova, expires_in: Number(p.get('expires_in')) || 3600 });
  return 'heslo';
}
