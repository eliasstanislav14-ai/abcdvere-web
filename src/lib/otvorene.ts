/**
 * ŽIVÝ STAV OTVORENIA
 *
 * Z otváracích hodín a zoznamu sviatkov vypočíta, či je práve otvorené,
 * a pripraví vetu do hlavičky: „Dnes otvorené do 15:00“ alebo
 * „Zatvorené, otvárame v utorok o 9:00“.
 *
 * Počíta sa vždy v časovom pásme predajne (Europe/Bratislava), nie podľa
 * nastavenia zariadenia návštevníka.
 *
 * Výnimky z Google tabuľky majiteľa (kapitola 6.8) majú prednosť pred bežnými
 * hodinami aj pred sviatkom.
 */
import { denSlovom, vynimkaDna, type Vynimka } from './vynimky.ts';

export type Den = 'pondelok' | 'utorok' | 'streda' | 'stvrtok' | 'piatok' | 'sobota' | 'nedela';

export type HodinyDna = { readonly od: string; readonly do: string } | null;
export type TyzdenneHodiny = Readonly<Record<Den, HodinyDna>>;

export interface Sviatky {
  /** Každý rok v ten istý deň, 'MM-DD'. */
  readonly kazdyRok: readonly string[];
  /** Veľký piatok a Veľkonočný pondelok. */
  readonly velkaNoc: boolean;
  /** Jednorazovo zatvorené dni, 'RRRR-MM-DD'. */
  readonly jednorazovo: readonly string[];
}

export interface StavOtvorenia {
  otvorene: boolean;
  text: string;
}

/** Poradie dní v týždni tak, ako ho vracia kalendár (0 = nedeľa). */
const DNI: readonly Den[] = ['nedela', 'pondelok', 'utorok', 'streda', 'stvrtok', 'piatok', 'sobota'];
/** Poradie dní tak, ako sa píšu otváracie hodiny (od pondelka). */
export const DNI_OD_PONDELKA: readonly Den[] = [
  'pondelok',
  'utorok',
  'streda',
  'stvrtok',
  'piatok',
  'sobota',
  'nedela',
];

const V_DEN: Record<Den, string> = {
  pondelok: 'v pondelok',
  utorok: 'v utorok',
  streda: 'v stredu',
  stvrtok: 'vo štvrtok',
  piatok: 'v piatok',
  sobota: 'v sobotu',
  nedela: 'v nedeľu',
};

export const NAZOV_DNA: Record<Den, string> = {
  pondelok: 'Pondelok',
  utorok: 'Utorok',
  streda: 'Streda',
  stvrtok: 'Štvrtok',
  piatok: 'Piatok',
  sobota: 'Sobota',
  nedela: 'Nedeľa',
};

const SKRATKA_DNA: Record<Den, string> = {
  pondelok: 'Po',
  utorok: 'Ut',
  streda: 'St',
  stvrtok: 'Št',
  piatok: 'Pi',
  sobota: 'So',
  nedela: 'Ne',
};

const dveCifry = (cislo: number) => String(cislo).padStart(2, '0');

/** '9:00' → 540 (minúty od polnoci). */
function naMinuty(cas: string): number {
  const [hodiny = 0, minuty = 0] = cas.split(':').map(Number);
  return hodiny * 60 + minuty;
}

/** Dátum a čas v pásme predajne. */
function miestnyCas(teraz: Date, pasmo: string) {
  const casti = new Intl.DateTimeFormat('en-CA', {
    timeZone: pasmo,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(teraz);
  const hodnota = (typ: Intl.DateTimeFormatPartTypes) =>
    Number(casti.find((cast) => cast.type === typ)?.value ?? 0);
  return {
    rok: hodnota('year'),
    mesiac: hodnota('month'),
    den: hodnota('day'),
    minuty: hodnota('hour') * 60 + hodnota('minute'),
  };
}

/** Veľkonočná nedeľa v danom roku (gregoriánsky kalendár). */
export function velkonocnaNedela(rok: number): { mesiac: number; den: number } {
  const a = rok % 19;
  const b = Math.floor(rok / 100);
  const c = rok % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mesiac = Math.floor((h + l - 7 * m + 114) / 31);
  const den = ((h + l - 7 * m + 114) % 31) + 1;
  return { mesiac, den };
}

/** Je daný kalendárny deň (ako dátum v UTC) sviatok alebo jednorazovo zatvorený deň? */
export function jeSviatok(datum: Date, sviatky: Sviatky): boolean {
  const rok = datum.getUTCFullYear();
  const mesiacDen = `${dveCifry(datum.getUTCMonth() + 1)}-${dveCifry(datum.getUTCDate())}`;
  if (sviatky.kazdyRok.includes(mesiacDen)) return true;
  if (sviatky.jednorazovo.includes(`${rok}-${mesiacDen}`)) return true;
  if (sviatky.velkaNoc) {
    const nedela = velkonocnaNedela(rok);
    const den = 24 * 60 * 60 * 1000;
    const zaklad = Date.UTC(rok, nedela.mesiac - 1, nedela.den);
    const velkyPiatok = zaklad - 2 * den;
    const velkonocnyPondelok = zaklad + den;
    if (datum.getTime() === velkyPiatok || datum.getTime() === velkonocnyPondelok) return true;
  }
  return false;
}

/**
 * Vráti stav otvorenia pre daný okamih.
 * `teraz` je skutočný čas (napr. `new Date()`), pásmo sa dopočíta.
 */
export function stavOtvorenia(
  teraz: Date,
  hodiny: TyzdenneHodiny,
  sviatky: Sviatky,
  pasmo: string,
  vynimky: readonly Vynimka[] = [],
): StavOtvorenia {
  const m = miestnyCas(teraz, pasmo);

  /** Deň o `posun` dní neskôr a jeho otváracie hodiny (null = zatvorené). */
  const denPodlaPosunu = (posun: number) => {
    const datum = new Date(Date.UTC(m.rok, m.mesiac - 1, m.den + posun));
    const den = DNI[datum.getUTCDay()] as Den;
    const vynimka = vynimkaDna(vynimky, datum.toISOString().slice(0, 10));
    const h = vynimka ? vynimka.hodiny : jeSviatok(datum, sviatky) ? null : hodiny[den];
    return { datum, den, hodiny: h, vynimka };
  };

  const dnesnyDen = denPodlaPosunu(0);
  // Dlhšie zatvorené podľa tabuľky (dovolenka): „Zatvorené do 6. januára“.
  if (dnesnyDen.vynimka && !dnesnyDen.vynimka.otvorene) {
    const dnesText = dnesnyDen.datum.toISOString().slice(0, 10);
    const dniDoKonca = Math.round((Date.parse(dnesnyDen.vynimka.do) - Date.parse(dnesText)) / 86_400_000);
    // Ak je v tom období niektorý deň predsa otvorený (iný riadok tabuľky), platí bežná veta.
    let celeZatvorene = dniDoKonca > 0;
    for (let posun = 1; posun <= dniDoKonca && celeZatvorene; posun++) {
      if (denPodlaPosunu(posun).hodiny) celeZatvorene = false;
    }
    if (celeZatvorene) {
      return { otvorene: false, text: `Zatvorené do ${denSlovom(dnesnyDen.vynimka.do)}` };
    }
  }

  const dnes = dnesnyDen.hodiny;
  if (dnes) {
    if (m.minuty >= naMinuty(dnes.od) && m.minuty < naMinuty(dnes.do)) {
      return { otvorene: true, text: `Dnes otvorené do ${dnes.do}` };
    }
    if (m.minuty < naMinuty(dnes.od)) {
      return { otvorene: false, text: `Zatvorené, otvárame dnes o ${dnes.od}` };
    }
  }

  for (let posun = 1; posun <= 120; posun++) {
    const dalsi = denPodlaPosunu(posun);
    if (!dalsi.hodiny) continue;
    let kedy: string;
    if (posun === 1) kedy = 'zajtra';
    else if (posun < 7) kedy = V_DEN[dalsi.den];
    else kedy = `${dalsi.datum.getUTCDate()}. ${dalsi.datum.getUTCMonth() + 1}.`;
    return { otvorene: false, text: `Zatvorené, otvárame ${kedy} o ${dalsi.hodiny.od}` };
  }

  return { otvorene: false, text: 'Zatvorené' };
}

export interface SkupinaHodin {
  od: Den;
  po: Den;
  hodiny: HodinyDna;
}

/** Spojí po sebe idúce dni s rovnakými hodinami (Ut – Pi 9:00 – 15:00). */
export function zoskupHodiny(hodiny: TyzdenneHodiny): SkupinaHodin[] {
  const skupiny: SkupinaHodin[] = [];
  for (const den of DNI_OD_PONDELKA) {
    const h = hodiny[den];
    const posledna = skupiny.at(-1);
    const rovnake =
      posledna &&
      ((posledna.hodiny === null && h === null) ||
        (posledna.hodiny !== null && h !== null && posledna.hodiny.od === h.od && posledna.hodiny.do === h.do));
    if (posledna && rovnake) posledna.po = den;
    else skupiny.push({ od: den, po: den, hodiny: h });
  }
  return skupiny;
}

/** Krátky zápis hodín pre hlavičku, kým sa nenačíta živý stav: „Po 10–15, Ut–Pi 9–15“. */
export function strucneHodiny(hodiny: TyzdenneHodiny): string {
  const kratko = (cas: string) => cas.replace(/:00$/, '');
  return zoskupHodiny(hodiny)
    .filter((skupina) => skupina.hodiny !== null)
    .map((skupina) => {
      const dni =
        skupina.od === skupina.po
          ? SKRATKA_DNA[skupina.od]
          : `${SKRATKA_DNA[skupina.od]}–${SKRATKA_DNA[skupina.po]}`;
      const h = skupina.hodiny as NonNullable<HodinyDna>;
      return `${dni} ${kratko(h.od)}–${kratko(h.do)}`;
    })
    .join(', ');
}
