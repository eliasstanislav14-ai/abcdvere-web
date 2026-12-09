/**
 * ODOSLANIE DOPYTU (ZADANIE.md, kapitola 6.2) A ŽIADOSTI „ZAVOLAJTE MI SPÄŤ“ (6.1)
 *
 * Jediné miesto, cez ktoré formuláre webu odosielajú správu majiteľovi. Teraz ide cez službu
 * Web3Forms (pošle e-mail na adresu, na ktorú je zaregistrovaný kľúč); keď sa
 * to bude meniť (napr. na Supabase), stačí prepísať túto funkciu.
 *
 * Kľúč služby Web3Forms nie je tajný – podľa jej dokumentácie je verejný a patrí
 * do stránky. Kým kľúč nie je vyplnený (src/data/firma.ts → formular.kluc),
 * formulár je v skúšobnom režime: nič neodošle a jasne to povie.
 */

export interface Dopyt {
  model: string;
  dekor: string;
  pocet: string;
  mesto: string;
  montaz: string;
  meno: string;
  telefon: string;
  email: string;
  poznamka: string;
  /** Adresa stránky, z ktorej dopyt prišiel. */
  stranka: string;
}

export type VysledokDopytu = 'odoslane' | 'skuska' | 'chyba';

const ADRESA_SLUZBY = 'https://api.web3forms.com/submit';
const CAKAT_NAJVIAC_MS = 15000;

/** „Dopyt z webu – Negra pokoj, Prešov“ */
export const predmetDopytu = (dopyt: Pick<Dopyt, 'model' | 'mesto'>) => `Dopyt z webu – ${dopyt.model}, ${dopyt.mesto}`;

export async function odosliDopyt(dopyt: Dopyt, kluc: string): Promise<VysledokDopytu> {
  if (!kluc) return 'skuska';

  const telo: Record<string, string> = {
    access_key: kluc,
    subject: predmetDopytu(dopyt),
    from_name: 'Web ABC DVERE',
    'Model alebo typ dverí': dopyt.model,
    'Farba alebo dekor': dopyt.dekor || '–',
    'Približný počet kusov': dopyt.pocet,
    Mesto: dopyt.mesto,
    Montáž: dopyt.montaz,
    Meno: dopyt.meno,
    Telefón: dopyt.telefon || '–',
    'E-mail': dopyt.email || '–',
    Poznámka: dopyt.poznamka || '–',
    'Odoslané zo stránky': dopyt.stranka,
  };
  // Odpoveď na e-mail pôjde rovno zákazníkovi, ak e-mail uviedol.
  if (dopyt.email) telo.replyto = dopyt.email;
  return odosli(telo);
}

/** Žiadosť o zavolanie späť – náhradný stav rezervácie, kým nie je kalendár (6.1). */
export interface SpatneVolanie {
  meno: string;
  telefon: string;
  /** Nepovinné „O čo máte záujem?“ */
  zaujem: string;
  stranka: string;
}

/** „Zavolajte mi späť – Ján Novák“ */
export const predmetVolania = (volanie: Pick<SpatneVolanie, 'meno'>) => `Zavolajte mi späť – ${volanie.meno}`;

export async function odosliSpatneVolanie(volanie: SpatneVolanie, kluc: string): Promise<VysledokDopytu> {
  if (!kluc) return 'skuska';
  return odosli({
    access_key: kluc,
    subject: predmetVolania(volanie),
    from_name: 'Web ABC DVERE',
    Meno: volanie.meno,
    Telefón: volanie.telefon,
    'O čo má záujem': volanie.zaujem || '–',
    'Odoslané zo stránky': volanie.stranka,
  });
}

async function odosli(telo: Record<string, string>): Promise<VysledokDopytu> {
  const prerusenie = new AbortController();
  const casovac = window.setTimeout(() => prerusenie.abort(), CAKAT_NAJVIAC_MS);
  try {
    const odpoved = await fetch(ADRESA_SLUZBY, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(telo),
      signal: prerusenie.signal,
    });
    const vysledok = (await odpoved.json().catch(() => null)) as { success?: boolean } | null;
    return odpoved.ok && vysledok?.success === true ? 'odoslane' : 'chyba';
  } catch {
    return 'chyba';
  } finally {
    window.clearTimeout(casovac);
  }
}
