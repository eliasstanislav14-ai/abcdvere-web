/**
 * SPOJENIE SO ZÁZEMÍM (ZADANIE.md, kapitola 6.9) – databáza rezervácií, dopytov a hodín.
 *
 * Adresa a verejný kľúč sú v src/data/firma.ts a do stránky sa dostanú cez
 * <body data-zazemie data-zazemie-kluc>. Verejný kľúč nie je tajný: bez prihlásenia
 * sa ním dajú zavolať len funkcie, ktoré nič osobné nevrátia.
 *
 * Prázdna adresa = zázemie ešte neexistuje; web sa vtedy správa ako predtým.
 */

const CAKAT_NAJVIAC_MS = 10_000;

/** Zázemie odmietlo alebo neodpovedá. `stav` je kód odpovede, 0 = neodpovedalo vôbec. */
export class ChybaZazemia extends Error {
  stav: number;
  constructor(stav: number, sprava = '') {
    super(sprava || `Zázemie odpovedalo ${stav}`);
    this.stav = stav;
  }
}

export function pripojenie(): { adresa: string; kluc: string } | null {
  const { zazemie = '', zazemieKluc = '' } = document.body.dataset;
  return zazemie && zazemieKluc ? { adresa: zazemie.replace(/\/$/, ''), kluc: zazemieKluc } : null;
}

export interface MoznostiVolania {
  /** Najdlhšie čakanie v milisekundách. */
  cakat?: number;
  /** Prihlásenie správcu (len v správe webu). */
  prihlasenie?: string;
}

/** Pošle požiadavku zázemiu a vráti odpoveď. Pri chybe vyhodí ChybaZazemia. */
export async function poziadaj<T>(
  cesta: string,
  moznosti: MoznostiVolania & { metoda?: string; telo?: unknown } = {},
): Promise<T> {
  const spojenie = pripojenie();
  if (!spojenie) throw new ChybaZazemia(0, 'Zázemie nie je pripojené');

  const prerusenie = new AbortController();
  const casovac = window.setTimeout(() => prerusenie.abort(), moznosti.cakat ?? CAKAT_NAJVIAC_MS);
  try {
    const odpoved = await fetch(spojenie.adresa + cesta, {
      method: moznosti.metoda ?? 'POST',
      headers: {
        apikey: spojenie.kluc,
        'Content-Type': 'application/json',
        ...(moznosti.prihlasenie ? { Authorization: `Bearer ${moznosti.prihlasenie}` } : {}),
      },
      body: JSON.stringify(moznosti.telo ?? {}),
      signal: prerusenie.signal,
      credentials: 'omit',
    });
    const text = await odpoved.text();
    const obsah: unknown = text ? JSON.parse(text) : null;
    if (!odpoved.ok) {
      const { message, msg, error_code } = (obsah ?? {}) as Record<string, string | undefined>;
      throw new ChybaZazemia(odpoved.status, error_code ?? message ?? msg ?? '');
    }
    return obsah as T;
  } catch (chyba) {
    if (chyba instanceof ChybaZazemia) throw chyba;
    throw new ChybaZazemia(0, chyba instanceof Error ? chyba.message : '');
  } finally {
    window.clearTimeout(casovac);
  }
}

/** Zavolá funkciu databázy, napr. zavolaj('volne_terminy'). */
export function zavolaj<T>(funkcia: string, p?: unknown, moznosti: MoznostiVolania = {}): Promise<T> {
  return poziadaj<T>(`/rest/v1/rpc/${funkcia}`, { ...moznosti, telo: p === undefined ? {} : { p } });
}

/**
 * Náhodné číslo tohto prehliadača – len na to, aby jeden človek nezabral
 * všetky termíny. Nič o ňom nehovorí a v databáze sa po 48 hodinách zmaže.
 */
export function zariadenie(): string {
  const KLUC = 'abc-zariadenie';
  try {
    let cislo = localStorage.getItem(KLUC);
    if (!cislo) {
      cislo = crypto.randomUUID();
      localStorage.setItem(KLUC, cislo);
    }
    return cislo;
  } catch {
    return '';
  }
}

const otvorene = Date.now();
/** Ako dlho je stránka otvorená (v milisekundách) – robot odosiela hneď, človek nie. */
export const trvanie = () => Date.now() - otvorene;
