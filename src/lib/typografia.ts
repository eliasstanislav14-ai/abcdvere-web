/**
 * Drobná typografia pre slovenčinu.
 *
 * Jednopísmenové predložky a spojky (a, i, k, o, s, u, v, z – a ich podoby
 * so, vo, zo, ku) nemajú ostať samy na konci riadku, a číslo sa nemá odtrhnúť
 * od slova, ku ktorému patrí („7 pracovných“). Funkcia za ne vloží pevnú
 * medzeru, takže sa riadok zalomí inde.
 */
const PEVNA_MEDZERA = ' ';

export interface MoznostiViazania {
  /**
   * Má číslo ostať pri slove za ním („7 pracovných“)? Vo veľkom nadpise
   * v úzkom stĺpci to vypíname, aby sa dal zalomiť „Skladom do 7 / pracovných dní.“
   */
  cisloSoSlovom?: boolean;
}

export function viazat(text: string, { cisloSoSlovom = true }: MoznostiViazania = {}): string {
  const vysledok = text
    // a, i, k, o, s, u, v, z + so, vo, zo, ku
    .replace(/(?<=^|[\s(„])([aikosuvzAIKOSUVZ]|[SsVvZz]o|[Kk]u) /g, `$1${PEVNA_MEDZERA}`)
    // predložka pred číslom: „do 7“
    .replace(/(?<=^|[\s(„])(do|od|na|za|po|pri|pre|nad|pod) (?=\d)/gi, `$1${PEVNA_MEDZERA}`);
  if (!cisloSoSlovom) return vysledok;
  // číslo pred slovom a percentom: „7 pracovných“, „50 %“
  return vysledok.replace(/(\d) (?=[\p{L}%])/gu, `$1${PEVNA_MEDZERA}`);
}
