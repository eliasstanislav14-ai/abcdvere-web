/**
 * ÚPRAVY CIEN – čo majiteľ zmenil v správe webu (záložka Web).
 *
 * Základ je src/data/dvere.json, prepísaný z letákov a katalógu. Úpravy sú uložené v databáze
 * (supabase/migrations/20261213200000_ceny.sql) a pridajú sa k nemu pri zostavení webu. Tie isté
 * pravidlá používa aj správa, takže náhľad a web sa nikdy nerozídu.
 *
 * Upravuje sa celá ponuka = jeden riadok s cenou v rámčeku letáku alebo katalógu. Keď má rámček
 * viac modelov (Laurencia 1 až 6), zmena platí pre všetky, tak ako v katalógu.
 *
 * Čistý TypeScript bez Astra – načítajú ho aj skúšobné skripty.
 */
import { dekoryRiadka, slug, type CenaVSubore, type Subor, type SuborBlok, type SuborRiadok } from './dvere-rozbal.ts';
import { jeKatalogova, type UpravaKatalogu, type UpravaLetaku, type UpravaPoradia } from './katalogy-upravy.ts';

export const NAJNIZSIA_CENA = 20;
export const NAJVYSSIA_CENA = 20000;

/** Hodnota dostupnosti „na objednávku“; ostatné hodnoty sú lehoty skladom z dvere.json. */
export const OBJEDNAVKA = 'objednavka';

export interface UpravaRiadka {
  /**
   * 'ceny.0', 'falcove.1', 'bezfalcove.0' alebo 'kridlo' → [cena v katalógu, nová cena].
   * Keď sa cena v dvere.json medzitým zmenila (nový katalóg), stará úprava už neplatí.
   */
  ceny?: Record<string, [number, number]>;
  /** Ukázať štítok? (Ktorý, hovorí `stitokRiadka`.) */
  stitok?: boolean;
  /** 'do 7 pracovných dní', '7 až 10 pracovných dní' alebo 'objednavka'. */
  dostupnost?: string;
  /** Dekory (id), ktoré sa na webe neukážu. */
  skryte?: string[];
}
export interface UpravaModelu {
  skryty: true;
}

export type Uprava = UpravaRiadka | UpravaModelu | UpravaKatalogu | UpravaLetaku | UpravaPoradia;
/** Kľúč je 'riadok:<klucRiadka>' alebo 'model:<id modelu>'; katalógy a letáky majú svoje v katalogy-upravy.ts. */
export type Upravy = Record<string, Uprava>;

export const klucModelu = (id: string) => `model:${id}`;
/** Patrí úprava cenníku dverí SOFIA (sofia-ceny.ts) a nie ponukám z dvere.json? */
export const jeSofia = (kluc: string) => kluc.startsWith('riadok:sofia-');

/** Zoznamy cien v riadku v poradí, v akom sa ukazujú. */
export const DRUHY_CIEN = ['ceny', 'falcove', 'bezfalcove'] as const;
export type DruhCeny = (typeof DRUHY_CIEN)[number];

/** Stály názov ponuky, napr. 'riadok:l2-kleopatra-dub-wotan'. Nezávisí od poradia v súbore. */
export function klucRiadka(subor: Subor, blok: SuborBlok, riadok: SuborRiadok): string {
  const prvyDekor = dekoryRiadka(subor, { ...riadok, skryteDekory: undefined }, blok.zdroj)[0]?.nazov ?? '';
  return `riadok:${slug([blok.zdroj, blok.strana ?? '', blok.modely[0]?.nazov ?? '', riadok.povrch ?? '', riadok.vyhotovenie ?? '', prvyDekor].join(' ')).slice(0, 160)}`;
}

export interface MiestoRiadka {
  blok: SuborBlok;
  riadok: SuborRiadok;
}

/** Všetky ponuky podľa kľúča. Dve s rovnakým kľúčom by sa pomiešali, preto je to chyba. */
export function riadkyPodlaKluca(subor: Subor): Map<string, MiestoRiadka> {
  const mapa = new Map<string, MiestoRiadka>();
  for (const blok of subor.bloky) {
    for (const riadok of blok.riadky) {
      const kluc = klucRiadka(subor, blok, riadok);
      if (mapa.has(kluc)) throw new Error(`Dve ponuky v dvere.json majú rovnaký kľúč „${kluc}“.`);
      mapa.set(kluc, { blok, riadok });
    }
  }
  return mapa;
}

/** Štítok, ktorý sa pri ponuke dá zapnúť: ten z katalógu, inak „Novinka“. */
export const stitokRiadka = (riadok: SuborRiadok) => riadok.stitok ?? 'Novinka';

/** Dostupnosť ponuky: lehota skladom alebo 'objednavka'. */
export const dostupnostRiadka = ({ blok, riadok }: MiestoRiadka): string => {
  const skladom = (riadok.dostupnost ?? blok.dostupnost) === 'skladom';
  return skladom ? ((riadok.dostupnost ? riadok.dodanie : blok.dodanie) ?? '') : OBJEDNAVKA;
};

/** Ceny ponuky ako zoznam: kľúč, múr a cena (samotné krídlo múr nemá). */
export function cenyRiadka(riadok: SuborRiadok): { kluc: string; druh: DruhCeny | 'kridlo'; mur?: string; cena: number }[] {
  return [
    ...DRUHY_CIEN.flatMap((druh) => (riadok[druh] ?? []).map(([mur, cena], i) => ({ kluc: `${druh}.${i}`, druh, mur, cena }))),
    ...(riadok.kridlo ? [{ kluc: 'kridlo', druh: 'kridlo' as const, cena: riadok.kridlo }] : []),
  ];
}

/** Jedna ponuka po úprave. Čo sa už použiť nedá, ohlási cez `neplatne`. */
export function upravRiadok(subor: Subor, miesto: MiestoRiadka, uprava: UpravaRiadka, neplatne: (co: string) => void = () => {}): SuborRiadok {
  const riadok: SuborRiadok = { ...miesto.riadok };
  for (const [kluc, [povodna, nova]] of Object.entries(uprava.ceny ?? {})) {
    const dnes = cenyRiadka(miesto.riadok).find((c) => c.kluc === kluc);
    if (!dnes || dnes.cena !== povodna) {
      neplatne(kluc);
      continue;
    }
    if (!Number.isInteger(nova) || nova < NAJNIZSIA_CENA || nova > NAJVYSSIA_CENA) throw new Error(`Cena ${nova} € nie je v rozumnom rozsahu.`);
    if (dnes.druh === 'kridlo') riadok.kridlo = nova;
    else riadok[dnes.druh] = riadok[dnes.druh]!.map((c, i): CenaVSubore => (`${dnes.druh}.${i}` === kluc ? [c[0], nova] : c));
  }
  if (uprava.stitok !== undefined) riadok.stitok = uprava.stitok ? stitokRiadka(miesto.riadok) : undefined;
  if (uprava.dostupnost === OBJEDNAVKA) riadok.dostupnost = 'objednavka';
  else if (uprava.dostupnost !== undefined) {
    if (subor.lehoty.skladom[uprava.dostupnost]) Object.assign(riadok, { dostupnost: 'skladom', dodanie: uprava.dostupnost });
    else neplatne('dostupnost');
  }
  if (uprava.skryte) riadok.skryteDekory = uprava.skryte;
  return riadok;
}

/**
 * Dáta s úpravami majiteľa. Pôvodný súbor sa nemení.
 * `neplatne` = úpravy, ktoré sa už nedajú použiť (ponuka z katalógu zmizla alebo má inú cenu).
 */
export function uprav(subor: Subor, upravy: Upravy): { subor: Subor; neplatne: string[] } {
  const neplatne: string[] = [];
  const podlaKluca = riadkyPodlaKluca(subor);
  const modely = new Set(subor.bloky.flatMap((blok) => blok.modely.map((model) => slug(model.nazov))));
  for (const kluc of Object.keys(upravy).filter((k) => !jeKatalogova(k) && !jeSofia(k))) {
    if (kluc.startsWith('model:') ? !modely.has(kluc.slice(6)) : !podlaKluca.has(kluc)) neplatne.push(kluc);
  }

  const bloky: SuborBlok[] = [];
  for (const blok of subor.bloky) {
    const viditelne = blok.modely.filter((model) => !upravy[klucModelu(slug(model.nazov))]);
    const riadky = blok.riadky
      .map((riadok) => {
        const kluc = klucRiadka(subor, blok, riadok);
        const uprava = upravy[kluc] as UpravaRiadka | undefined;
        return uprava ? upravRiadok(subor, { blok, riadok }, uprava, (co) => neplatne.push(`${kluc} ${co}`)) : riadok;
      })
      // Ponuka, pri ktorej sú skryté všetky dekory, na webe nie je.
      .filter((riadok) => dekoryRiadka(subor, riadok, blok.zdroj).length > 0);
    if (viditelne.length > 0 && riadky.length > 0) bloky.push({ ...blok, modely: viditelne, riadky });
  }

  // Z hlavnej stránky zmizne, čo už nie je skladom. Tri miesta pre veľké karty obsadia ďalšie v poradí.
  const skladom = new Set(
    bloky.flatMap((blok) => (blok.riadky.some((riadok) => (riadok.dostupnost ?? blok.dostupnost) === 'skladom') ? blok.modely.map((model) => slug(model.nazov)) : [])),
  );
  const velkych = subor.hlavnaStranka.filter((polozka) => polozka.velkost === 'velky').length;
  const hlavnaStranka = subor.hlavnaStranka
    .filter((polozka) => skladom.has(slug(polozka.model)))
    .map((polozka, i) => ({ ...polozka, velkost: i < velkych ? ('velky' as const) : ('maly' as const) }));

  return { subor: { ...subor, bloky, hlavnaStranka }, neplatne };
}
