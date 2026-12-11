/**
 * ZOZNAM DOPYTU – viac vecí v jednom dopyte (ZADANIE.md, kapitola 6.2).
 *
 * Zákazník si do zoznamu pridáva dvere z webu aj vlastné položky (dvere z katalógu,
 * okná…). Zoznam si pamätá len jeho prehliadač, kým ho neodošle; meno, telefón ani
 * iné osobné údaje sa sem nikdy neukladajú. Nie je to košík: žiadne ceny.
 *
 * Tento súbor je len pamäť zoznamu. Formulár je v Dopyt.astro, okno v DopytOkno.astro.
 */

export type DruhPolozky = 'dvere' | 'katalog' | 'okna' | 'vchodove' | 'ine';

export interface PolozkaZoznamu {
  id: string;
  druh: DruhPolozky;
  /** „Negra pokoj“, „Dvere z katalógu“, „Okná“… */
  nazov: string;
  dekor: string;
  /** Názov katalógu (len pri dverách z katalógu). */
  katalog: string;
  /** Čo to presne je: „strana 42“, „biele, do obývačky“. */
  popis: string;
  pocet: number;
  /** '' = neuvedená, inak '60' až '90' (cm). */
  sirka: string;
  /** '' = neuvedené, 'ľavé' alebo 'pravé'. */
  otvaranie: string;
  poznamka: string;
  /** Adresa obrázka dverí na tomto webe. */
  obrazok: string;
}

export const DRUHY: readonly DruhPolozky[] = ['dvere', 'katalog', 'okna', 'vchodove', 'ine'];
export const SIRKY = ['60', '70', '80', '90'] as const;
export const OTVARANIA = ['ľavé', 'pravé'] as const;
/** Viac položiek databáza do jedného dopytu neprijme. */
export const NAJVIAC_POLOZIEK = 30;
export const NAJVIAC_KUSOV = 999;
/** Najdlhšie texty – rovnaké ako v databáze. */
export const DLZKY = { nazov: 120, dekor: 100, katalog: 80, popis: 300, poznamka: 500 } as const;

const KLUC = 'abc-dopyt';

export const rozumnyPocet = (pocet: unknown) => Math.min(NAJVIAC_KUSOV, Math.max(1, Math.round(Number(pocet)) || 1));

/** Doplní chýbajúce údaje a zahodí nezmysly (uložený zoznam mohol vzniknúť v staršej verzii webu). */
function ocisti(zaznam: unknown): PolozkaZoznamu | null {
  if (typeof zaznam !== 'object' || zaznam === null) return null;
  const z = zaznam as Record<string, unknown>;
  const text = (kluc: string, dlzka: number) => (typeof z[kluc] === 'string' ? (z[kluc] as string).slice(0, dlzka) : '');
  const zo = (kluc: string, povolene: readonly string[]) => povolene.find((hodnota) => hodnota === z[kluc]) ?? '';
  const nazov = text('nazov', DLZKY.nazov).trim();
  if (!nazov) return null;
  const obrazok = text('obrazok', 400);
  return {
    id: text('id', 40) || noveId(),
    druh: (zo('druh', DRUHY) || 'ine') as DruhPolozky,
    nazov,
    dekor: text('dekor', DLZKY.dekor),
    katalog: text('katalog', DLZKY.katalog),
    popis: text('popis', DLZKY.popis),
    pocet: rozumnyPocet(z.pocet),
    sirka: zo('sirka', SIRKY),
    otvaranie: zo('otvaranie', OTVARANIA),
    poznamka: text('poznamka', DLZKY.poznamka),
    // Len obrázok z tohto webu.
    obrazok: /^\/(?!\/)/.test(obrazok) ? obrazok : '',
  };
}

let poradie = 0;
const noveId = () => `${Date.now().toString(36)}-${(poradie += 1)}`;

function zPamate(): PolozkaZoznamu[] {
  try {
    const ulozene: unknown = JSON.parse(localStorage.getItem(KLUC) ?? '[]');
    if (!Array.isArray(ulozene)) return [];
    const ids = new Set<string>();
    return ulozene
      .map(ocisti)
      .filter((p): p is PolozkaZoznamu => p !== null && !ids.has(p.id) && Boolean(ids.add(p.id)))
      .slice(0, NAJVIAC_POLOZIEK);
  } catch {
    return [];
  }
}

let polozky = zPamate();
const pocuvaju = new Set<() => void>();

const oznam = () => {
  for (const funkcia of pocuvaju) funkcia();
};

function uloz(nove: PolozkaZoznamu[]) {
  polozky = nove;
  try {
    if (polozky.length > 0) localStorage.setItem(KLUC, JSON.stringify(polozky));
    else localStorage.removeItem(KLUC);
  } catch {
    // Prehliadač ukladanie nedovolí – zoznam platí, kým človek neodíde zo stránky.
  }
  oznam();
}

/** Čo je práve v zozname. */
export const zoznam = (): readonly PolozkaZoznamu[] => polozky;

export const jeVZozname = (nazov: string, dekor: string) =>
  polozky.some((p) => p.nazov === nazov && p.dekor === dekor && (p.druh === 'dvere' || dekor === ''));

/** Pridá položku na koniec; `null` = zoznam je plný. */
export function pridaj(udaje: Partial<PolozkaZoznamu> & { nazov: string }, zaPolozku?: string): PolozkaZoznamu | null {
  const nova = ocisti({ ...udaje, id: noveId() });
  if (!nova || polozky.length >= NAJVIAC_POLOZIEK) return null;
  const miesto = zaPolozku ? polozky.findIndex((p) => p.id === zaPolozku) + 1 : 0;
  uloz(miesto > 0 ? [...polozky.slice(0, miesto), nova, ...polozky.slice(miesto)] : [...polozky, nova]);
  return nova;
}

export function uprav(id: string, zmena: Partial<Omit<PolozkaZoznamu, 'id' | 'druh'>>) {
  uloz(polozky.map((p) => (p.id === id ? (ocisti({ ...p, ...zmena }) ?? p) : p)));
}

export const odstran = (id: string) => uloz(polozky.filter((p) => p.id !== id));
export const vyprazdni = () => uloz([]);

/** Zavolá funkciu hneď a potom pri každej zmene zoznamu. */
export function sledujZoznam(funkcia: () => void) {
  pocuvaju.add(funkcia);
  funkcia();
}

// --- Položka slovom ----------------------------------------------------------------------

/** Údaje do riadku pod názvom, okrem dekoru: „strana 42, 80 cm, pravé“. */
export const podrobnosti = (p: PolozkaZoznamu): string[] =>
  [p.katalog.replace(/ \d{4}(\/\d{4})?$/, ''), p.popis, p.sirka && `${p.sirka}\u00a0cm`, p.otvaranie].filter(Boolean);

/** Celá položka jednou vetou: „Negra pokoj, colum tmavý, 80 cm, pravé“. */
export const vetaPolozky = (p: PolozkaZoznamu) => [p.nazov, p.dekor, ...podrobnosti(p)].filter(Boolean).join(', ');

/** 1 položka, 2 položky, 5 položiek */
export const slovoPolozky = (pocet: number) => `${pocet} ${pocet === 1 ? 'položka' : pocet >= 2 && pocet <= 4 ? 'položky' : 'položiek'}`;

// --- Zoznam zmenený v inej karte prehliadača alebo po návrate tlačidlom späť ---------------

window.addEventListener('storage', (udalost) => {
  if (udalost.key !== KLUC && udalost.key !== null) return;
  polozky = zPamate();
  oznam();
});
window.addEventListener('pageshow', (udalost) => {
  if (!udalost.persisted) return;
  polozky = zPamate();
  oznam();
});
