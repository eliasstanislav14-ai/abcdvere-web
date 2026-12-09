/**
 * VÝNIMKY Z OTVÁRACÍCH HODÍN (ZADANIE.md, kapitola 6.8)
 *
 * Majiteľ si v Google tabuľke zapíše dovolenku, dni okolo sviatkov alebo
 * výnimočne iné hodiny. Web tabuľku načíta v prehliadači ako CSV a tu sa z nej
 * stane zoznam výnimiek. Stĺpce (prvý riadok): Od | Do | Stav | Otvorené od |
 * Otvorené do | Oznam.
 *
 * Tabuľku píše človek z telefónu, preto je čítanie zhovievavé:
 *   • dátum 23.12.2026, 23. 12. 2026, 2026-12-23 (aj 12/23/2026 z anglickej tabuľky),
 *   • čas 9:00, 9.00, 9:00:00 aj len 9,
 *   • stav bez ohľadu na veľké písmená a diakritiku („Zatvorene“, „OTVORENÉ“),
 *   • prázdne „Do“ = jeden deň.
 * Chybný riadok sa ticho preskočí. Keď tabuľka nedáva zmysel vôbec, výsledok
 * je prázdny zoznam a web použije bežné hodiny a sviatky.
 */

export interface Vynimka {
  /** Prvý deň, 'RRRR-MM-DD'. */
  od: string;
  /** Posledný deň (vrátane), 'RRRR-MM-DD'. */
  do: string;
  otvorene: boolean;
  /** Pri „otvorené“ hodiny z riadku, inak null. */
  hodiny: { od: string; do: string } | null;
  /** Text pásu navrchu stránky (môže byť prázdny). */
  oznam: string;
}

/** Najdlhší oznam, ktorý sa ukáže v páse (dlhší sa skráti, aby nerozbil stránku). */
const NAJDLHSI_OZNAM = 240;

/** Rozdelí CSV na riadky a bunky (úvodzovky, čiarky a zalomenia v bunke podľa RFC 4180). */
export function citajCsv(text: string): string[][] {
  const riadky: string[][] = [];
  let riadok: string[] = [];
  let bunka = '';
  let vUvodzovkach = false;
  const t = text.replace(/^﻿/, '');
  for (let i = 0; i < t.length; i++) {
    const znak = t[i]!;
    if (vUvodzovkach) {
      if (znak === '"') {
        if (t[i + 1] === '"') {
          bunka += '"';
          i++;
        } else vUvodzovkach = false;
      } else bunka += znak;
    } else if (znak === '"') vUvodzovkach = true;
    else if (znak === ',') {
      riadok.push(bunka);
      bunka = '';
    } else if (znak === '\n' || znak === '\r') {
      if (znak === '\r' && t[i + 1] === '\n') i++;
      riadok.push(bunka);
      riadky.push(riadok);
      riadok = [];
      bunka = '';
    } else bunka += znak;
  }
  if (bunka !== '' || riadok.length > 0) {
    riadok.push(bunka);
    riadky.push(riadok);
  }
  return riadky;
}

/** „Otvorené od“ → „otvorene od“: malé písmená, bez diakritiky, jedna medzera. */
const zjednot = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

const dveCifry = (cislo: number) => String(cislo).padStart(2, '0');

/** Text z bunky → 'RRRR-MM-DD', alebo null, ak to nie je platný dátum. */
export function citajDatum(text: string): string | null {
  const t = text.trim();
  let rok: number, mesiac: number, den: number;
  let m: RegExpMatchArray | null;
  if ((m = t.match(/^(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})$/))) [den, mesiac, rok] = [Number(m[1]), Number(m[2]), Number(m[3])];
  else if ((m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) [rok, mesiac, den] = [Number(m[1]), Number(m[2]), Number(m[3])];
  // Google tabuľka v angličtine zobrazí dátum ako mesiac/deň/rok.
  else if ((m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/))) [mesiac, den, rok] = [Number(m[1]), Number(m[2]), Number(m[3])];
  else return null;
  const datum = new Date(Date.UTC(rok, mesiac - 1, den));
  if (datum.getUTCFullYear() !== rok || datum.getUTCMonth() !== mesiac - 1 || datum.getUTCDate() !== den) return null;
  return `${rok}-${dveCifry(mesiac)}-${dveCifry(den)}`;
}

/** Text z bunky → 'H:MM', alebo null. */
export function citajCas(text: string): string | null {
  const m = text.trim().match(/^(\d{1,2})(?:[:.](\d{2}))?(?::\d{2})?$/);
  if (!m) return null;
  const hodiny = Number(m[1]);
  const minuty = Number(m[2] ?? 0);
  if (hodiny > 24 || minuty > 59 || (hodiny === 24 && minuty > 0)) return null;
  return `${hodiny}:${dveCifry(minuty)}`;
}

const minuty = (cas: string) => {
  const [h = 0, m = 0] = cas.split(':').map(Number);
  return h * 60 + m;
};

const STLPCE = {
  od: 'od',
  do: 'do',
  stav: 'stav',
  otvoreneOd: 'otvorene od',
  otvoreneDo: 'otvorene do',
  oznam: 'oznam',
} as const;

/**
 * CSV z tabuľky → zoznam výnimiek v poradí riadkov (neskorší riadok má pri
 * prekrytí prednosť). Hlavička sa hľadá v prvých piatich riadkoch.
 */
export function citajVynimky(csv: string): Vynimka[] {
  const riadky = citajCsv(csv);
  const indexHlavicky = riadky.slice(0, 5).findIndex((r) => {
    const nazvy = r.map(zjednot);
    return nazvy.includes(STLPCE.od) && nazvy.includes(STLPCE.stav);
  });
  if (indexHlavicky < 0) return [];
  const nazvy = riadky[indexHlavicky]!.map(zjednot);
  const stlpec = (nazov: string) => nazvy.indexOf(nazov);
  const st = {
    od: stlpec(STLPCE.od),
    do: stlpec(STLPCE.do),
    stav: stlpec(STLPCE.stav),
    otvoreneOd: stlpec(STLPCE.otvoreneOd),
    otvoreneDo: stlpec(STLPCE.otvoreneDo),
    oznam: stlpec(STLPCE.oznam),
  };
  const bunka = (riadok: string[], i: number) => (i >= 0 ? (riadok[i] ?? '').trim() : '');

  const vynimky: Vynimka[] = [];
  for (const riadok of riadky.slice(indexHlavicky + 1)) {
    const od = citajDatum(bunka(riadok, st.od));
    if (!od) continue;
    const textDo = bunka(riadok, st.do);
    const doDna = textDo === '' ? od : citajDatum(textDo);
    if (!doDna || doDna < od) continue;

    const stav = zjednot(bunka(riadok, st.stav));
    let otvorene: boolean;
    if (stav.startsWith('zatvor')) otvorene = false;
    else if (stav.startsWith('otvor')) otvorene = true;
    else continue;

    let hodiny: Vynimka['hodiny'] = null;
    if (otvorene) {
      const zaciatok = citajCas(bunka(riadok, st.otvoreneOd));
      const koniec = citajCas(bunka(riadok, st.otvoreneDo));
      if (!zaciatok || !koniec || minuty(zaciatok) >= minuty(koniec)) continue;
      hodiny = { od: zaciatok, do: koniec };
    }

    let oznam = bunka(riadok, st.oznam).replace(/\s+/g, ' ');
    if (oznam.length > NAJDLHSI_OZNAM) oznam = `${oznam.slice(0, NAJDLHSI_OZNAM - 1).trimEnd()}…`;
    vynimky.push({ od, do: doDna, otvorene, hodiny, oznam });
  }
  return vynimky;
}

/** Výnimka, ktorá platí v daný deň ('RRRR-MM-DD'): pri prekrytí tá nižšie v tabuľke. */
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

/**
 * Z odkazu, ktorý pošle majiteľ, urobí adresu CSV. Stačí bežný odkaz na tabuľku
 * („Zdieľať → každý, kto má odkaz, môže zobraziť“) – web si z neho vezme CSV sám.
 * Odkaz zo „Zverejniť na webe“ (…/pub?output=csv) a iné adresy sa nechajú tak.
 */
export function adresaCsv(odkaz: string): string {
  const adresa = odkaz.trim();
  const m = adresa.match(/^https:\/\/docs\.google\.com\/spreadsheets\/d\/([\w-]{20,})/);
  if (!m || /\/export\?|\/gviz\/|output=csv/.test(adresa)) return adresa;
  const gid = adresa.match(/[#&?]gid=(\d+)/)?.[1];
  return `https://docs.google.com/spreadsheets/d/${m[1]}/export?format=csv${gid ? `&gid=${gid}` : ''}`;
}
