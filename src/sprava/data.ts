/**
 * ÚDAJE SPRÁVY – načítanie zo zázemia a spoločné výpočty pre obrazovky.
 */
import { firma } from '../data/firma';
import { celyDen, denVTyzdni } from '../lib/rezervacia';
import { dnesnyDatum } from '../lib/showroom';
import { DNI_OD_PONDELKA, jeSviatok, type HodinyDna, type TyzdenneHodiny } from '../lib/otvorene';
import { citajHodiny, citajVynimky, vynimkaDna, type Vynimka } from '../lib/vynimky';
import { zavolaj } from '../lib/zazemie';
import { sPrihlasenim } from './prihlasenie';

export interface Rezervacia {
  id: string;
  den: string;
  cas: string;
  dlzka: number;
  meno: string;
  telefon: string | null;
  email: string | null;
  zaujem: string | null;
  zdroj: 'web' | 'rucne';
  stav: 'potvrdena' | 'zrusena';
  zrusil: 'zakaznik' | 'majitel' | null;
  zrusene: string | null;
  videne: boolean;
  vytvorene: string;
}

export interface PolozkaDopytu {
  nazov: string;
  dekor?: string;
  popis?: string;
  pocet?: string;
  sirka?: string;
  otvaranie?: string;
  poznamka?: string;
}

export type StavDopytu = 'novy' | 'vybavujem' | 'vybavene';

export interface Dopyt {
  id: string;
  druh: 'dopyt' | 'volanie';
  polozky: PolozkaDopytu[];
  mesto: string | null;
  montaz: string | null;
  meno: string;
  telefon: string | null;
  email: string | null;
  poznamka: string | null;
  stav: StavDopytu;
  poznamka_majitela: string;
  videne: boolean;
  vytvorene: string;
}

export interface VynimkaSpravy {
  id: number;
  od: string;
  do: string;
  otvorene: boolean;
  oznam: string;
  casOd: string | null;
  casDo: string | null;
}

export interface Udaje {
  teraz: string;
  nastavenia: {
    rezervacie_zapnute: boolean;
    pozastavene: string | null;
    kapacita: number;
    dlzka_min: number;
    predstih_min: number;
    dni_dopredu: number;
    posledna_kontrola: string | null;
  };
  verejne: { hodiny: unknown; vynimky: unknown };
  vynimky: VynimkaSpravy[];
  blokovania: { id: number; den: string; od: string | null; do: string | null; poznamka: string }[];
  mimoriadne: { id: number; den: string; od: string; do: string }[];
  rezervacie: Rezervacia[];
  dopyty: Dopyt[];
}

/** Posledné načítané údaje. */
export let u: Udaje;
let nacitaneO = 0;

export const volaj = <T>(funkcia: string, p?: unknown) => sPrihlasenim((prihlasenie) => zavolaj<T>(funkcia, p, { prihlasenie }));

/** Načíta všetko naraz. Vráti, či sa od minula niečo zmenilo. */
export async function nacitaj(): Promise<boolean> {
  const nove = await volaj<Udaje>('sprava_nacitaj');
  const odtlacok = (x: Udaje | undefined) => JSON.stringify({ ...x, teraz: x && dnesnyDatum(new Date(x.teraz), firma.casovePasmo) });
  const zmena = odtlacok(u) !== odtlacok(nove);
  u = nove;
  nacitaneO = Date.now();
  return zmena;
}

// --- Čas a dátum ------------------------------------------------------------------------

/** Kedy sa údaje naposledy načítali. */
export const nacitane = () => new Date(nacitaneO);

/** Skutočný čas podľa zázemia, nie podľa hodín v telefóne. */
export const teraz = () => new Date(Date.parse(u.teraz) + Date.now() - nacitaneO);
export const dnes = () => dnesnyDatum(teraz(), firma.casovePasmo);
const casTeraz = () => new Intl.DateTimeFormat('sk', { timeZone: firma.casovePasmo, hour: 'numeric', minute: '2-digit', hourCycle: 'h23' }).format(teraz());

export const velkePrve = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const kratkyDatum = (den: string) => `${Number(den.slice(8))}. ${Number(den.slice(5, 7))}.`;

/** 'štvrtok 17. 12.' */
export const denKratko = (den: string) => `${celyDen(den).split(' ')[0]} ${kratkyDatum(den)}`;

/** Okamih slovom: „dnes 9:41“, „včera 18:05“, „9. 12. 19:40“. */
export function kedy(okamih: string): string {
  const datum = new Date(okamih);
  const den = dnesnyDatum(datum, firma.casovePasmo);
  const cas = new Intl.DateTimeFormat('sk', { timeZone: firma.casovePasmo, hour: 'numeric', minute: '2-digit', hourCycle: 'h23' }).format(datum);
  const rozdiel = Math.round((Date.parse(dnes()) - Date.parse(den)) / 86_400_000);
  const slovo = rozdiel === 0 ? 'dnes' : rozdiel === 1 ? 'včera' : `${kratkyDatum(den)}${den.slice(0, 4) === dnes().slice(0, 4) ? '' : ` ${den.slice(0, 4)}`}`;
  return `${slovo} ${cas}`;
}

export const minuty = (cas: string) => {
  const [hodiny = 0, min = 0] = cas.split(':').map(Number);
  return hodiny * 60 + min;
};
export const naCas = (min: number) => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')}`;

/** sklonuj(3, 'návšteva', 'návštevy', 'návštev') → '3 návštevy' */
export const sklonuj = (pocet: number, jedna: string, dve: string, pat: string) =>
  `${pocet} ${pocet === 1 ? jedna : pocet >= 2 && pocet <= 4 ? dve : pat}`;

// --- Hodiny -----------------------------------------------------------------------------

export const hodiny = (): TyzdenneHodiny => citajHodiny(u.verejne.hodiny) ?? firma.otvaracieHodiny;
export const vynimky = (): Vynimka[] => citajVynimky(u.verejne.vynimky);

export function hodinyDna(den: string, vsetkyVynimky: readonly Vynimka[] = vynimky()): HodinyDna {
  const vynimka = vynimkaDna(vsetkyVynimky, den);
  if (vynimka) return vynimka.hodiny;
  if (jeSviatok(new Date(`${den}T00:00:00Z`), firma.sviatky)) return null;
  return hodiny()[DNI_OD_PONDELKA[denVTyzdni(den)]!];
}

/** Začiatky návštev v daný deň podľa hodín a mimoriadnych termínov (aj plné a zablokované). */
export function casyDna(den: string): string[] {
  const useky = [hodinyDna(den), ...u.mimoriadne.filter((m) => m.den === den)];
  const casy = new Set<number>();
  for (const usek of useky) {
    if (!usek) continue;
    for (let m = minuty(usek.od); m + u.nastavenia.dlzka_min <= minuty(usek.do); m += u.nastavenia.dlzka_min) casy.add(m);
  }
  return [...casy].sort((a, b) => a - b).map(naCas);
}

// --- Rezervácie ---------------------------------------------------------------------------

export const platne = () => u.rezervacie.filter((r) => r.stav === 'potvrdena');
export const jeBuduca = (r: Rezervacia) => r.den > dnes() || (r.den === dnes() && minuty(r.cas) > minuty(casTeraz()));

/** Návštevy, ktoré sa v čase od–do prekrývajú (bez časov = celý deň). */
export const vCase = (den: string, od?: string | null, koniec?: string | null) =>
  platne().filter((r) => r.den === den && (!od || !koniec || (minuty(r.cas) < minuty(koniec) && minuty(r.cas) + r.dlzka > minuty(od))));

export const obsadenost = (den: string, cas: string) => vCase(den, cas, naCas(minuty(cas) + u.nastavenia.dlzka_min)).length;

/** Rezervácie a zrušenia z webu, ktoré si majiteľ ešte neotvoril. */
export const noveRezervacie = () => u.rezervacie.filter((r) => !r.videne && r.den >= dnes());
export const noveDopyty = () => u.dopyty.filter((d) => d.stav === 'novy');
