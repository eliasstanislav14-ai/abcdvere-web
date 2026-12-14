/** AKCIE – odoslanie zmeny do zázemia a obnovenie obrazovky. */
import { nacitaj, volaj } from './data';
import { ChybaZazemia } from '../lib/zazemie';
import { hlas, type Dieta } from './dom';
import { Odhlasene } from './prihlasenie';

export interface Obrazovka {
  titul: string;
  podtitul?: string;
  zalozka: 'dnes' | 'rezervacie' | 'dopyty' | 'hodiny' | 'web';
  /** Návrat v hlavičke: adresa a text. */
  spat?: [adresa: string, text: string];
  /** Druhotná akcia vpravo hore. */
  hore?: Dieta;
  /** Obrazovka s formulárom sa sama neobnovuje, aby sa nestratilo, čo je rozpísané. */
  formular?: boolean;
  /** Je vo formulári niečo, čo by sa odchodom stratilo? */
  neulozene?: () => boolean;
  /** Upratanie pri odchode, napríklad zastaviť nahrávanie. */
  zrus?: () => void;
  /** Pás, ktorý sa drží dole na obrazovke. */
  pas?: HTMLElement | false;
  obsah: Dieta;
}

/** Vypĺňa hlavný súbor (sprava.ts). */
export const spojka = {
  kresli: () => {},
  /** Prekreslí, len keď na obrazovke nie je nič rozpísané. */
  potichu: () => {},
  odhlasene: () => {},
};

const CHYBY: Record<string, string> = {
  meno: 'Napíšte meno.',
  telefon: 'Telefónne číslo nie je celé.',
  den: 'Vyberte deň.',
  cas: 'Skontrolujte časy – začiatok musí byť pred koncom.',
  do: 'Skontrolujte dni – posledný nesmie byť pred prvým.',
};

interface Odpoved {
  vysledok: string;
  pole?: string;
  obsadene?: number;
  kapacita?: number;
}

/** Odošle zmenu, načíta nové údaje a prekreslí obrazovku. Vráti odpoveď, alebo null pri chybe. */
export async function urob(
  funkcia: string,
  p: unknown,
  { hotovo, kam, tlacidlo, obnov = nacitaj }: { hotovo?: string; kam?: string; tlacidlo?: HTMLButtonElement | null; obnov?: () => Promise<unknown> } = {},
): Promise<Odpoved | null> {
  if (tlacidlo) tlacidlo.disabled = true;
  try {
    const odpoved = await volaj<Odpoved>(funkcia, p);
    if (odpoved.vysledok === 'neplatne') hlas(CHYBY[odpoved.pole ?? ''] ?? 'Skontrolujte, prosím, zadané údaje.', true);
    if (odpoved.vysledok !== 'ok') return odpoved;
    // Zmena je uložená; keby sa nové údaje nenačítali hneď, prídu pri najbližšom obnovení.
    await obnov().catch(() => false);
    if (kam && window.location.hash !== kam) window.location.replace(kam);
    else {
      spojka.kresli();
      // Vypnuté tlačidlo stratilo kurzor; po prekreslení sa vráti na to isté miesto.
      if (tlacidlo?.id && document.activeElement === document.body) document.getElementById(tlacidlo.id)?.focus({ preventScroll: true });
    }
    if (hotovo) hlas(hotovo);
    return odpoved;
  } catch (chyba) {
    if (chyba instanceof Odhlasene) spojka.odhlasene();
    // Zázemie odpovedalo, ale odmietlo: internet je v poriadku, neposielať človeka kontrolovať ho.
    else if (chyba instanceof ChybaZazemia && chyba.stav > 0) hlas('Nepodarilo sa uložiť. Skúste to o chvíľu znova. Ak to nepôjde, dajte vedieť Stanislavovi.', true);
    else hlas('Nepodarilo sa uložiť. Skontrolujte internet a skúste to znova.', true);
    return null;
  } finally {
    if (tlacidlo) tlacidlo.disabled = false;
  }
}
