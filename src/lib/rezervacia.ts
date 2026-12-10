/**
 * REZERVÁCIA NÁVŠTEVY (ZADANIE.md, kapitola 6.1) – dátumy slovom a súbor do kalendára.
 */
import { denSlovom, jeDatum } from './vynimky';

/** Odpoveď zázemia na otázku, kedy je voľno. Mená ani počty miest v nej nie sú. */
export interface VolneTerminy {
  stav: 'ok' | 'vypnute';
  /** Dnešný dátum podľa predajne, 'RRRR-MM-DD'. */
  dnes: string;
  pocetDni: number;
  /** Dĺžka návštevy v minútach. */
  dlzka: number;
  /** Voľné časy podľa dní; dni bez voľného času v zozname nie sú. */
  dni: Record<string, string[]>;
}

/** Overí odpoveď zázemia; null = nedáva zmysel. */
export function citajTerminy(udaje: unknown): VolneTerminy | null {
  const t = udaje as Partial<VolneTerminy> | null;
  if (t?.stav === 'vypnute') return { stav: 'vypnute', dnes: '', pocetDni: 0, dlzka: 0, dni: {} };
  if (t?.stav !== 'ok' || !jeDatum(t.dnes) || !Number.isInteger(t.pocetDni) || typeof t.dni !== 'object' || !t.dni) return null;
  return { stav: 'ok', dnes: t.dnes, pocetDni: Math.min(t.pocetDni!, 60), dlzka: Number(t.dlzka) || 45, dni: t.dni };
}

const naDatum = (den: string) => new Date(`${den}T00:00:00Z`);

/** Deň o `pocet` dní neskôr. */
export function posunDen(den: string, pocet: number): string {
  const datum = naDatum(den);
  datum.setUTCDate(datum.getUTCDate() + pocet);
  return datum.toISOString().slice(0, 10);
}

/** 0 = pondelok … 6 = nedeľa. */
export const denVTyzdni = (den: string) => (naDatum(den).getUTCDay() + 6) % 7;

const NAZVY_DNI = ['pondelok', 'utorok', 'streda', 'štvrtok', 'piatok', 'sobota', 'nedeľa'];
const SKRATKY_MESIACOV = ['jan', 'feb', 'mar', 'apr', 'máj', 'jún', 'júl', 'aug', 'sep', 'okt', 'nov', 'dec'];
const NAZVY_MESIACOV = ['Január', 'Február', 'Marec', 'Apríl', 'Máj', 'Jún', 'Júl', 'August', 'September', 'Október', 'November', 'December'];

/** '2026-12-17' → 'štvrtok 17. decembra' (číslo a mesiac sa nerozdelia do dvoch riadkov) */
export const celyDen = (den: string) => `${NAZVY_DNI[denVTyzdni(den)]} ${denSlovom(den).replace(' ', '\u00a0')}`;

export const skratkaMesiaca = (den: string) => SKRATKY_MESIACOV[Number(den.slice(5, 7)) - 1]!;

/** Nadpis nad dňami: „December 2026“ alebo „December 2026 – Január 2027“. */
export function nazovObdobia(od: string, doDna: string): string {
  const mesiac = (den: string) => `${NAZVY_MESIACOV[Number(den.slice(5, 7)) - 1]} ${den.slice(0, 4)}`;
  return mesiac(od) === mesiac(doDna) ? mesiac(od) : `${mesiac(od)} – ${mesiac(doDna).toLowerCase()}`;
}

/** „17“ zo dňa '2026-12-17'. */
export const cisloDna = (den: string) => String(Number(den.slice(8)));

const pouzi = (text: string) => text.replace(/([\;,])/g, '\\$1').replace(/\r?\n/g, '\\n');
const casIcs = (okamih: Date) => okamih.toISOString().replace(/[-:]|\.\d{3}/g, '');

/** Riadok súboru .ics smie mať najviac 75 bajtov, dlhší sa zalomí. */
function zalom(riadok: string): string {
  const kodovac = new TextEncoder();
  const casti: string[] = [];
  let cast = '';
  let dlzka = 0;
  for (const znak of riadok) {
    const velkost = kodovac.encode(znak).length;
    if (dlzka + velkost > 73) {
      casti.push(cast);
      cast = '';
      dlzka = 0;
    }
    cast += znak;
    dlzka += velkost;
  }
  casti.push(cast);
  return casti.join('\r\n ');
}

export interface UdalostKalendara {
  kod: string;
  zaciatok: Date;
  dlzkaMin: number;
  nazov: string;
  miesto: string;
  popis: string;
}

/** Súbor .ics – pozná ho kalendár v telefóne aj v počítači. Pripomenie sa 2 hodiny vopred. */
export function suborKalendara(u: UdalostKalendara, teraz = new Date()): string {
  const koniec = new Date(u.zaciatok.getTime() + u.dlzkaMin * 60_000);
  return (
    [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//ABC DVERE//Rezervacia//SK',
      'METHOD:PUBLISH',
      'BEGIN:VEVENT',
      `UID:${u.kod}@abcdvere.com`,
      `DTSTAMP:${casIcs(teraz)}`,
      `DTSTART:${casIcs(u.zaciatok)}`,
      `DTEND:${casIcs(koniec)}`,
      `SUMMARY:${pouzi(u.nazov)}`,
      `LOCATION:${pouzi(u.miesto)}`,
      `DESCRIPTION:${pouzi(u.popis)}`,
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${pouzi(u.nazov)}`,
      'TRIGGER:-PT2H',
      'END:VALARM',
      'END:VEVENT',
      'END:VCALENDAR',
    ]
      .map(zalom)
      .join('\r\n') + '\r\n'
  );
}
