/**
 * VÝNIMKY Z OTVÁRACÍCH HODÍN (ZADANIE.md, kapitola 6.8)
 *
 * Majiteľ si v správe webu zapíše dovolenku, dni okolo sviatkov alebo výnimočne
 * iné hodiny. Web si ich načíta zo zázemia (src/lib/hodiny-web.ts) a tu sa overia
 * a premenia na vety. Chybný záznam sa ticho preskočí.
 */
import { DNI_OD_PONDELKA, type Den, type HodinyDna, type TyzdenneHodiny } from './otvorene.ts';

export interface Vynimka {
  /** Prvý deň, 'RRRR-MM-DD'. */
  od: string;
  /** Posledný deň (vrátane), 'RRRR-MM-DD'. */
  do: string;
  otvorene: boolean;
  /** Pri „otvorené“ hodiny, inak null. */
  hodiny: { od: string; do: string } | null;
  /** Text pásu navrchu stránky (môže byť prázdny). */
  oznam: string;
}

/** Najdlhší oznam, ktorý sa ukáže v páse (dlhší sa skráti, aby nerozbil stránku). */
const NAJDLHSI_OZNAM = 240;

const CAS = /^([01]?\d|2[0-4]):[0-5]\d$/;

const minuty = (cas: string) => {
  const [h = 0, m = 0] = cas.split(':').map(Number);
  return h * 60 + m;
};

/** Je to skutočný deň v tvare 'RRRR-MM-DD'? */
export function jeDatum(text: unknown): text is string {
  if (typeof text !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const datum = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(datum.getTime()) && datum.toISOString().slice(0, 10) === text;
}

/** Hodiny {od, do}, alebo null, ak nedávajú zmysel. */
function citajCasy(h: unknown): { od: string; do: string } | null {
  const { od, do: koniec } = (h ?? {}) as Record<string, unknown>;
  if (typeof od !== 'string' || typeof koniec !== 'string' || !CAS.test(od) || !CAS.test(koniec)) return null;
  return minuty(od) < minuty(koniec) ? { od, do: koniec } : null;
}

/**
 * Údaje zo zázemia → zoznam výnimiek (neskoršia má pri prekrytí prednosť).
 * Čo nedáva zmysel, sa ticho preskočí – web potom použije bežné hodiny.
 */
export function citajVynimky(udaje: unknown): Vynimka[] {
  if (!Array.isArray(udaje)) return [];
  const vynimky: Vynimka[] = [];
  for (const v of udaje as Record<string, unknown>[]) {
    if (!v || !jeDatum(v.od) || !jeDatum(v.do) || v.do < v.od || typeof v.otvorene !== 'boolean') continue;
    const hodiny = v.otvorene ? citajCasy(v.hodiny) : null;
    if (v.otvorene && !hodiny) continue;
    let oznam = typeof v.oznam === 'string' ? v.oznam.replace(/\s+/g, ' ').trim() : '';
    if (oznam.length > NAJDLHSI_OZNAM) oznam = `${oznam.slice(0, NAJDLHSI_OZNAM - 1).trimEnd()}…`;
    vynimky.push({ od: v.od, do: v.do, otvorene: v.otvorene, hodiny, oznam });
  }
  return vynimky;
}

/** Bežné otváracie hodiny zo zázemia; null, ak nie sú celé (všetkých sedem dní). */
export function citajHodiny(udaje: unknown): TyzdenneHodiny | null {
  if (!udaje || typeof udaje !== 'object') return null;
  const vysledok: Partial<Record<Den, HodinyDna>> = {};
  for (const den of DNI_OD_PONDELKA) {
    const h = (udaje as Record<string, unknown>)[den];
    if (h === undefined) return null;
    const casy = h === null ? null : citajCasy(h);
    if (h !== null && !casy) return null;
    vysledok[den] = casy;
  }
  return vysledok as TyzdenneHodiny;
}

/** Výnimka, ktorá platí v daný deň ('RRRR-MM-DD'): pri prekrytí tá novšia. */
export function vynimkaDna(vynimky: readonly Vynimka[], datum: string): Vynimka | null {
  for (let i = vynimky.length - 1; i >= 0; i--) {
    const v = vynimky[i]!;
    if (v.od <= datum && datum <= v.do) return v;
  }
  return null;
}

/**
 * Najbližšia výnimka pre riadok pod otváracími hodinami: tá, ktorá práve platí
 * alebo príde najskôr. Minulé sa ignorujú.
 */
export function najblizsiaVynimka(vynimky: readonly Vynimka[], dnes: string): Vynimka | null {
  const dnesna = vynimkaDna(vynimky, dnes);
  if (dnesna) return dnesna;
  let najblizsia: Vynimka | null = null;
  for (const v of vynimky) {
    if (v.do < dnes) continue;
    if (!najblizsia || v.od < najblizsia.od || v.od === najblizsia.od) najblizsia = v;
  }
  return najblizsia;
}

const MESIACE_GENITIV = [
  'januára', 'februára', 'marca', 'apríla', 'mája', 'júna',
  'júla', 'augusta', 'septembra', 'októbra', 'novembra', 'decembra',
];

/** '2027-01-06' → '6. januára' (do vety „Zatvorené do 6. januára“). */
export function denSlovom(datum: string): string {
  const [, mesiac = 1, den = 1] = datum.split('-').map(Number);
  return `${den}. ${MESIACE_GENITIV[mesiac - 1]}`;
}

/**
 * Krátky popis výnimky pod otváracie hodiny: dátum a stav.
 * Rok sa píše len vtedy, keď výnimka nie je celá v tomto roku.
 */
export function popisVynimky(v: Vynimka, dnes: string): { kedy: string; stav: string } {
  const rok = dnes.slice(0, 4);
  const sRokom = v.od.slice(0, 4) !== rok || v.do.slice(0, 4) !== rok;
  const datum = (d: string) => {
    const [r, m, dn] = d.split('-').map(Number);
    return sRokom ? `${dn}. ${m}. ${r}` : `${dn}. ${m}.`;
  };
  const kedy = v.od === v.do ? datum(v.od) : `${datum(v.od)} – ${datum(v.do)}`;
  const stav = v.otvorene && v.hodiny ? `otvorené ${v.hodiny.od} – ${v.hodiny.do}` : 'zatvorené';
  return { kedy, stav };
}
