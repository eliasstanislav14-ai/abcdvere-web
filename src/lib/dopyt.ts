/**
 * ODOSLANIE DOPYTU (ZADANIE.md, kapitola 6.2) A ŽIADOSTI „ZAVOLAJTE MI SPÄŤ“ (6.1)
 *
 * Jediné miesto, cez ktoré formuláre webu odosielajú správu majiteľovi. Uloží sa
 * do databázy a majiteľ ju vidí v správe webu. Kým zázemie nie je pripojené
 * (src/data/firma.ts → zazemie), formulár je v skúšobnom režime: nič neodošle
 * a jasne to povie.
 */
import { pripojenie, trvanie, zariadenie, zavolaj } from './zazemie';
import type { PolozkaZoznamu } from './zoznam-dopytu';

/** Robot vyplní formulár okamžite – človek to za pár sekúnd nestihne. */
const NAJKRATSI_CAS_MS = 3000;

/** Vyplnil niekto skryté pole, alebo odoslal formulár hneď po otvorení stránky? */
export const jeRobot = (pasca: string) => pasca !== '' || trvanie() < NAJKRATSI_CAS_MS;

/** Dopyt: zoznam vecí a spoločné údaje zákazníka. */
export interface Dopyt {
  polozky: readonly PolozkaZoznamu[];
  mesto: string;
  montaz: string;
  meno: string;
  telefon: string;
  email: string;
  poznamka: string;
}

/** Žiadosť o zavolanie späť (6.1). */
export interface SpatneVolanie {
  meno: string;
  telefon: string;
  /** Nepovinné „O čo máte záujem?“ */
  zaujem: string;
}

export type VysledokDopytu = 'odoslane' | 'skuska' | 'chyba';

/** Položka tak, ako sa ukladá do databázy – prázdne údaje a obrázok sa neposielajú. */
function doDatabazy(p: PolozkaZoznamu) {
  const { druh, nazov, katalog, dekor, popis, sirka, otvaranie, poznamka } = p;
  const udaje = { druh, nazov: katalog ? `${nazov} ${katalog}` : nazov, dekor, popis, pocet: String(p.pocet), sirka, otvaranie, poznamka };
  return Object.fromEntries(Object.entries(udaje).filter(([, hodnota]) => hodnota !== ''));
}

export const odosliDopyt = ({ polozky, ...udaje }: Dopyt) => odosli({ druh: 'dopyt', ...udaje, polozky: polozky.map(doDatabazy) });
export const odosliSpatneVolanie = ({ zaujem, ...udaje }: SpatneVolanie) =>
  odosli({ druh: 'volanie', ...udaje, poznamka: zaujem });

async function odosli(udaje: Record<string, unknown>): Promise<VysledokDopytu> {
  if (!pripojenie()) return 'skuska';
  try {
    const { vysledok } = await zavolaj<{ vysledok: string }>('posli_dopyt', {
      ...udaje,
      // Súhlas je pri odoslaní vždy zaškrtnutý – formulár by inak neprešiel kontrolou.
      suhlas: true,
      stranka: window.location.pathname,
      trvanie: trvanie(),
      zariadenie: zariadenie(),
    });
    return vysledok === 'ok' ? 'odoslane' : 'chyba';
  } catch {
    return 'chyba';
  }
}
