/**
 * ÚPRAVY KATALÓGOV A LETÁKOV – čo majiteľ zmenil v správe webu (záložka Web).
 *
 * Základ je src/data/katalogy.json a PDF v public/katalogy/. Úpravy sú v databáze pri úpravách
 * cien (supabase/migrations/20261214190000_katalogy.sql), nové súbory v jej zamknutom úložisku.
 * Tie isté pravidlá používa zostavenie webu aj správa, takže náhľad a web sa nikdy nerozídu.
 *
 * Čistý TypeScript bez Astra – načítajú ho aj skripty.
 */
import { slug, type Subor } from './dvere-rozbal.ts';
import type { Pozor } from './kontrola-pdf.ts';

/** Nahratý katalóg: v úložisku je <cesta>.pdf a obálka <cesta>.jpg. */
export interface SuborKatalogu {
  cesta: string;
  strany: number;
  bajty: number;
  /** Čo musí majiteľ pred zverejnením potvrdiť (kontrola-pdf.ts). */
  pozor?: Pozor[];
}
export interface UpravaKatalogu {
  nazov?: string;
  rok?: string;
  popis?: string;
  skryty?: true;
  subor?: SuborKatalogu;
  /** Katalóg, ktorý pridal majiteľ: skupina a či sa z neho dajú vybrať dvere do dopytu. */
  novy?: { skupina: string; dvere: boolean };
}
export interface UpravaLetaku {
  nazov?: string;
  skryty?: true;
  /** V úložisku je <cesta>.jpg. */
  subor?: { cesta: string; pozor?: Pozor[] };
  novy?: true;
}
export interface UpravaPoradia {
  ids: string[];
}

export const klucKatalogu = (id: string) => `katalog:${id}`;
export const klucLetaku = (id: string) => `letak:${id}`;
export const klucPoradia = (skupina: string) => `poradie:${skupina}`;
/** Patrí úprava katalógom a letákom (a nie cenám dverí)? */
export const jeKatalogova = (kluc: string) => /^(katalog|letak|poradie):/.test(kluc);

export const NAJVIAC_BAJTOV = 50 * 1048576;

/** Tvar súboru src/data/katalogy.json. */
export interface ZoznamKatalogov {
  letaky: { id: string; nazov: string; popis: string; subor: string; obrazky: { nazov: string; kod: string }[] };
  skupiny: {
    id: string;
    nazov: string;
    katalogy: {
      id: string;
      nazov: string;
      rok: string;
      popis: string;
      subor: string;
      /** false = na webe nie je, kým nie je súhlas výrobcu. Majiteľ ho v správe nahrá a súhlas potvrdí. */
      zverejnit?: boolean;
      /** Katalóg okien alebo farieb – v dopyte sa medzi dverami neponúka. */
      bezDveri?: boolean;
    }[];
  }[];
}
/** Tvar súboru src/data/katalogy-subory.json; pri katalógoch zo správy je kľúčom cesta v úložisku. */
export type UdajeSuborov = Record<string, { strany: number; bajty: number } | undefined>;

export interface StavKatalogu {
  id: string;
  nazov: string;
  rok: string;
  popis: string;
  /** Je v ňom, čo sa dá vybrať ako „Dvere z katalógu“ v dopyte? */
  saDvermi: boolean;
  skryty: boolean;
  /** Na webe nie je, čaká sa na súhlas výrobcu. Odomkne ho až nahraté PDF. */
  zamknuty: boolean;
  novy: boolean;
  /** Cesta v úložisku; null = pôvodné PDF z kódu webu. */
  cesta: string | null;
  strany: number;
  /** Veľkosť PDF na webe; kým nie je zverejnené, veľkosť nahratého súboru. */
  bajty: number;
  pozor: Pozor[];
  /** Názov PDF na webe, napr. 'akciovy-katalog-2026-10.pdf'. */
  pdf: string;
}
export interface StavSkupiny {
  id: string;
  nazov: string;
  katalogy: StavKatalogu[];
}
export interface StavLetaku {
  id: string;
  nazov: string;
  skryty: boolean;
  novy: boolean;
  cesta: string | null;
  pozor: Pozor[];
  /** Kód v dvere.json ('L1'), kým je to pôvodný leták; podľa neho vieme, čo na ňom je. */
  kod: string | null;
}

interface Ktore {
  [kluc: string]: unknown;
}

/** Katalógy a letáky s úpravami majiteľa, vrátane skrytých. `neplatne` = úpravy, ktoré sa nedali použiť. */
export function upravKatalogy(zoznam: ZoznamKatalogov, udaje: UdajeSuborov, upravy: Ktore): { skupiny: StavSkupiny[]; letaky: StavLetaku[]; neplatne: string[] } {
  const pouzite = new Set<string>();
  const uprava = <T>(kluc: string): T | undefined => {
    if (upravy[kluc]) pouzite.add(kluc);
    return (upravy[kluc] ?? undefined) as T | undefined;
  };
  const kluce = Object.keys(upravy).sort();
  const pridane = kluce.filter((kluc) => kluc.startsWith('katalog:') && (upravy[kluc] as UpravaKatalogu | null)?.novy);

  // Zostavenie webu nahraté PDF zmenšuje, na webe je teda menšie než to, ktoré majiteľ vybral.
  const velkost = (subor: SuborKatalogu) => udaje[subor.cesta]?.bajty ?? subor.bajty;

  const skupiny = zoznam.skupiny.map((skupina): StavSkupiny => {
    const katalogy = skupina.katalogy.map((zaznam): StavKatalogu => {
      const zamknuty = zaznam.zverejnit === false && !(upravy[klucKatalogu(zaznam.id)] as UpravaKatalogu | null | undefined)?.subor;
      const u = zamknuty ? undefined : uprava<UpravaKatalogu>(klucKatalogu(zaznam.id));
      const rok = u?.rok ?? zaznam.rok;
      return {
        id: zaznam.id,
        nazov: u?.nazov ?? zaznam.nazov,
        rok,
        popis: u?.popis ?? zaznam.popis,
        saDvermi: zaznam.bezDveri !== true,
        skryty: zamknuty || u?.skryty === true,
        zamknuty,
        novy: false,
        cesta: u?.subor?.cesta ?? null,
        strany: u?.subor?.strany ?? udaje[zaznam.id]?.strany ?? 0,
        bajty: u?.subor ? velkost(u.subor) : (udaje[zaznam.id]?.bajty ?? 0),
        pozor: u?.subor?.pozor ?? [],
        pdf: u?.subor ? nazovPdf(zaznam.id, rok) : zaznam.subor,
      };
    });
    for (const kluc of pridane) {
      const u = upravy[kluc] as UpravaKatalogu;
      const id = kluc.slice('katalog:'.length);
      if (u.novy!.skupina !== skupina.id || !u.subor || pouzite.has(kluc)) continue;
      pouzite.add(kluc);
      const rok = u.rok ?? '';
      katalogy.push({
        id, nazov: u.nazov ?? '', rok, popis: u.popis ?? '', saDvermi: u.novy!.dvere, skryty: u.skryty === true, zamknuty: false, novy: true,
        cesta: u.subor.cesta, strany: u.subor.strany, bajty: velkost(u.subor), pozor: u.subor.pozor ?? [], pdf: nazovPdf(id, rok),
      });
    }
    const poradie = uprava<UpravaPoradia>(klucPoradia(skupina.id))?.ids ?? [];
    const miesto = (id: string) => (poradie.includes(id) ? poradie.indexOf(id) : poradie.length);
    return { id: skupina.id, nazov: skupina.nazov, katalogy: katalogy.sort((a, b) => miesto(a.id) - miesto(b.id)) };
  });

  // Dva katalógy sa na webe nesmú volať rovnako.
  const nazvy = new Set<string>();
  for (const katalog of skupiny.flatMap((s) => s.katalogy).filter((k) => !k.skryty)) {
    if (nazvy.has(katalog.pdf) && katalog.cesta) katalog.pdf = `${katalog.id}-${katalog.cesta.slice(-12)}.pdf`;
    nazvy.add(katalog.pdf);
  }

  const letaky = zoznam.letaky.obrazky.map(({ nazov, kod }): StavLetaku => {
    const id = kod.toLowerCase();
    const u = uprava<UpravaLetaku>(klucLetaku(id));
    return { id, nazov: u?.nazov ?? nazov, skryty: u?.skryty === true, novy: false, cesta: u?.subor?.cesta ?? null, pozor: u?.subor?.pozor ?? [], kod: u?.subor ? null : kod };
  });
  for (const kluc of kluce.filter((k) => k.startsWith('letak:') && !pouzite.has(k))) {
    const u = upravy[kluc] as UpravaLetaku | null;
    if (!u?.novy || !u.subor) continue;
    pouzite.add(kluc);
    letaky.push({ id: kluc.slice('letak:'.length), nazov: u.nazov ?? '', skryty: u.skryty === true, novy: true, cesta: u.subor.cesta, pozor: u.subor.pozor ?? [], kod: null });
  }

  return { skupiny, letaky, neplatne: kluce.filter((kluc) => jeKatalogova(kluc) && upravy[kluc] && !pouzite.has(kluc)) };
}

/**
 * Čo musí majiteľ potvrdiť, aby sa zmeny smeli zverejniť: súbory s upozornením, ktoré zákazník teraz
 * nevidí a po zverejnení uvidí. To isté stráži databáza (interne.web_potvrdit).
 */
export function coPotvrdit(stare: Ktore, nove: Ktore): { kluc: string; pozor: Pozor[] }[] {
  type Cast = { skryty?: true; subor?: { cesta: string; pozor?: Pozor[] } } | null;
  const vidno = (upravy: Ktore) => Object.entries(upravy).filter(([kluc, u]) => jeKatalogova(kluc) && u && !(u as NonNullable<Cast>).skryty) as [string, NonNullable<Cast>][];
  const teraz = new Set(vidno(stare).map(([, u]) => u.subor?.cesta));
  return vidno(nove).flatMap(([kluc, { subor }]) => (subor?.pozor?.length && !teraz.has(subor.cesta) ? [{ kluc, pozor: subor.pozor }] : []));
}

const nazovPdf = (id: string, rok: string) => `${[id, slug(rok)].filter(Boolean).join('-')}.pdf`;

/**
 * Vidí zákazník na webe ešte ten leták alebo katalóg, z ktorého je cena opísaná?
 * `kod` je zdroj v dvere.json: 'L1' až 'L4' alebo 'AK' (Akciový katalóg).
 */
export function zdrojJeNaWebe(kod: string, upravy: Ktore): boolean {
  const u = upravy[klucZdroja(kod)] as UpravaKatalogu | UpravaLetaku | null | undefined;
  return !u?.skryty && !u?.subor;
}
export const klucZdroja = (kod: string) => (kod === 'AK' ? klucKatalogu('akciovy-katalog') : klucLetaku(kod.toLowerCase()));

/** Čo je na pôvodnom letáku a od akej ceny, podľa dvere.json. */
export function obsahLetaku(dvere: Pick<Subor, 'bloky'>, kod: string): { nazov: string; cena: number }[] {
  return dvere.bloky
    .filter((blok) => blok.zdroj === kod)
    .map((blok) => ({ nazov: blok.modely.map((model) => model.nazov).join(', '), cena: Math.min(...blok.riadky.flatMap((riadok) => (riadok.ceny ?? []).map(([, cena]) => cena))) }));
}

/** Väčšie PDF sa na telefóne sťahuje dlho; správa na to majiteľa upozorní, keď sa zmenšiť nedalo. */
export const VELKE_PDF = 20 * 1048576;

/** 36 584 843 bajtov → „35 MB“; pod 10 MB na jedno desatinné miesto: „3,3 MB“. */
export function velkostText(bajty: number): string {
  const mb = bajty / 1048576;
  return `${mb >= 10 ? Math.round(mb) : mb.toFixed(1).replace('.', ',')} MB`;
}

/** 1 strana · 2 strany · 5 strán */
export function stranyText(pocet: number): string {
  if (pocet === 1) return '1 strana';
  return `${pocet} ${pocet >= 2 && pocet <= 4 ? 'strany' : 'strán'}`;
}
