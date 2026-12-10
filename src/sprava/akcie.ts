/** AKCIE – odoslanie zmeny do zázemia a obnovenie obrazovky. */
import { nacitaj, volaj } from './data';
import { hlas, type Dieta } from './dom';
import { Odhlasene } from './prihlasenie';

export interface Obrazovka {
  titul: string;
  podtitul?: string;
  zalozka: 'dnes' | 'rezervacie' | 'dopyty' | 'hodiny';
  /** Návrat v hlavičke: adresa a text. */
  spat?: [adresa: string, text: string];
  /** Druhotná akcia vpravo hore. */
  hore?: Dieta;
  /** Obrazovka s formulárom sa sama neobnovuje, aby sa nestratilo, čo je rozpísané. */
  formular?: boolean;
  obsah: Dieta;
}

/** Vypĺňa hlavný súbor (sprava.ts). */
export const spojka = { kresli: () => {}, odhlasene: () => {} };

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
  { hotovo, kam, tlacidlo }: { hotovo?: string; kam?: string; tlacidlo?: HTMLButtonElement | null } = {},
): Promise<Odpoved | null> {
  if (tlacidlo) tlacidlo.disabled = true;
  try {
    const odpoved = await volaj<Odpoved>(funkcia, p);
    if (odpoved.vysledok === 'neplatne') hlas(CHYBY[odpoved.pole ?? ''] ?? 'Skontrolujte, prosím, zadané údaje.', true);
    if (odpoved.vysledok !== 'ok') return odpoved;
    // Zmena je uložená; keby sa nové údaje nenačítali hneď, prídu pri najbližšom obnovení.
    await nacitaj().catch(() => false);
    if (kam && window.location.hash !== kam) window.location.replace(kam);
    else spojka.kresli();
    if (hotovo) hlas(hotovo);
    return odpoved;
  } catch (chyba) {
    if (chyba instanceof Odhlasene) spojka.odhlasene();
    else hlas('Nepodarilo sa uložiť. Skontrolujte internet a skúste to znova.', true);
    return null;
  } finally {
    if (tlacidlo) tlacidlo.disabled = false;
  }
}
