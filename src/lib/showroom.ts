/**
 * SHOWROOM A SŤAHOVANIE (ZADANIE.md, kapitola 5.4)
 *
 * Podľa dátumu sťahovania z údajov firmy určí, v ktorej fáze sme a ktorá
 * adresa práve platí. Používa sa pri zostavení webu aj v prehliadači, aby
 * sa web v deň sťahovania prepol sám.
 */
import type { Adresa } from '../data/firma';

/**
 * pripravujeme – dátum sťahovania ešte nie je známy
 * planovane    – dátum je známy, ale ešte nenastal
 * nove         – prvé 3 mesiace po presťahovaní („Sme v novom“)
 * bezne        – neskôr, už bez zmienky o sťahovaní
 */
export type FazaShowroomu = 'pripravujeme' | 'planovane' | 'nove' | 'bezne';

export interface StavShowroomu {
  faza: FazaShowroomu;
  /** Sme už na novej adrese? */
  prestahovane: boolean;
  /** Adresa, kde showroom práve je. */
  adresa: Adresa;
  /** Adresa, kam sa showroom chystá (len pred presťahovaním). */
  buduca: Adresa | null;
}

/** Dnešný dátum v pásme predajne ako 'RRRR-MM-DD'. */
export function dnesnyDatum(teraz: Date, pasmo: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: pasmo,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(teraz);
}

/** K dátumu 'RRRR-MM-DD' pripočíta mesiace. */
function plusMesiace(datum: string, mesiace: number): string {
  const [rok = 0, mesiac = 1, den = 1] = datum.split('-').map(Number);
  return new Date(Date.UTC(rok, mesiac - 1 + mesiace, den)).toISOString().slice(0, 10);
}

/** Fáza podľa dátumu – stačí jej dátum sťahovania, preto ju vie spočítať aj prehliadač. */
export function fazaShowroomu(
  teraz: Date,
  datumStahovania: string,
  casovePasmo: string,
): { faza: FazaShowroomu; prestahovane: boolean } {
  const dnes = dnesnyDatum(teraz, casovePasmo);
  if (datumStahovania === '' || dnes < datumStahovania) {
    return { faza: datumStahovania === '' ? 'pripravujeme' : 'planovane', prestahovane: false };
  }
  return { faza: dnes < plusMesiace(datumStahovania, 3) ? 'nove' : 'bezne', prestahovane: true };
}

export function stavShowroomu(
  teraz: Date,
  udaje: {
    datumStahovania: string;
    casovePasmo: string;
    adresa: { sucasna: Adresa; nova: Adresa };
  },
): StavShowroomu {
  const { datumStahovania, casovePasmo, adresa } = udaje;
  const { faza, prestahovane } = fazaShowroomu(teraz, datumStahovania, casovePasmo);
  return prestahovane
    ? { faza, prestahovane, adresa: adresa.nova, buduca: null }
    : { faza, prestahovane, adresa: adresa.sucasna, buduca: adresa.nova };
}

/** '2027-03-01' → '1. marca 2027' (tvar po predložke „od“). */
export function datumSlovom(datum: string): string {
  const MESIACE = [
    'januára', 'februára', 'marca', 'apríla', 'mája', 'júna',
    'júla', 'augusta', 'septembra', 'októbra', 'novembra', 'decembra',
  ];
  const [rok = 0, mesiac = 1, den = 1] = datum.split('-').map(Number);
  return `${den}. ${MESIACE[mesiac - 1]} ${rok}`;
}

/** Odkaz, ktorý v Mapách Google otvorí navigáciu na adresu. */
export function odkazNavigacie(adresa: Adresa): string {
  const ciel = adresa.suradnice
    ? `${adresa.suradnice.sirka},${adresa.suradnice.dlzka}`
    : `${adresa.ulica}, ${adresa.psc} ${adresa.mesto}`;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(ciel)}`;
}
