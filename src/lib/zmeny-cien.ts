/**
 * ZMENY CIEN SLOVOM – čo sa zmení na webe, kontrola preklepov a porovnanie s letákmi.
 *
 * Používa to správa webu (záložka Web). Samotné pravidlá, ako sa úprava použije, sú v upravy.ts.
 * Čistý TypeScript bez Astra a bez prehliadača – skúša to scripts/test-ceny.mjs.
 */
import { dekoryRiadka, slug, type Subor, type SuborBlok, type SuborRiadok } from './dvere-rozbal.ts';
import {
  cenyRiadka, dostupnostRiadka, jeSofia, klucModelu, NAJNIZSIA_CENA, NAJVYSSIA_CENA, OBJEDNAVKA, riadkyPodlaKluca, upravRiadok,
  type MiestoRiadka, type Uprava, type UpravaRiadka, type Upravy,
} from './upravy.ts';
import { jeKatalogova, klucZdroja, zdrojJeNaWebe } from './katalogy-upravy.ts';

/** 1790 → '1 790 €' */
export const euro = (cena: number) => `${String(cena).replace(/\B(?=(\d{3})+$)/g, '\u00a0')}\u00a0€`;

/** Rovnaký obsah bez ohľadu na poradie kľúčov (databáza si ich ukladá po svojom). */
export function rovnake(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b || Array.isArray(a) !== Array.isArray(b)) return false;
  const [x, y] = [a, b] as Record<string, unknown>[];
  const kluce = Object.keys(x!);
  return kluce.length === Object.keys(y!).length && kluce.every((kluc) => kluc in y! && rovnake(x![kluc], y![kluc]));
}

/** ['Laurencia 1', 'Laurencia 2', 'Laurencia 3', 'Laurencia 5'] → 'Laurencia 1 až 3 a 5' */
export function skratMena(mena: string[]): string {
  const skupiny: { zaklad: string; cisla: [od: number, po: number][] }[] = [];
  for (const meno of mena) {
    const [, zaklad, cislo] = /^(.+) (\d+)$/.exec(meno) ?? [];
    const posledna = skupiny.at(-1);
    if (!zaklad) skupiny.push({ zaklad: meno, cisla: [] });
    else if (posledna?.zaklad !== zaklad || posledna.cisla.length === 0) skupiny.push({ zaklad, cisla: [[Number(cislo), Number(cislo)]] });
    else if (posledna.cisla.at(-1)![1] + 1 === Number(cislo)) posledna.cisla.at(-1)![1]++;
    else posledna.cisla.push([Number(cislo), Number(cislo)]);
  }
  return vymenuj(
    skupiny.map(({ zaklad, cisla }) =>
      [zaklad, vymenuj(cisla.flatMap(([od, po]) => (po - od > 1 ? [`${od} až ${po}`] : od === po ? [`${od}`] : [`${od}`, `${po}`])))].filter(Boolean).join(' '),
    ),
  );
}

/** ['a', 'b', 'c'] → 'a, b a c' */
export const vymenuj = (veci: string[]) => (veci.length < 2 ? (veci[0] ?? '') : `${veci.slice(0, -1).join(', ')} a ${veci.at(-1)!}`);

/** '180–300 mm' tak, aby sa na konci riadka nerozdelilo. */
const murSpolu = (mur: string) => mur.replace(/–/g, '\u2060–\u2060').replace(/ mm/g, '\u00a0mm');

const jeSet = (blok: SuborBlok) => blok.vCene.startsWith('set');

/** „Cena setu s DPH“, „Cena kompletu, falcové, múr 80–180 mm“, „Samotné krídlo“. */
export function nazovCeny({ blok, riadok }: MiestoRiadka, kluc: string): string {
  const cena = cenyRiadka(riadok).find((c) => c.kluc === kluc);
  if (!cena || cena.druh === 'kridlo') return 'Samotné krídlo';
  if (jeSet(blok)) return 'Cena setu s DPH';
  return ['Cena kompletu', cena.druh === 'falcove' && 'falcové', cena.druh === 'bezfalcove' && 'bezfalcové', `múr ${murSpolu(cena.mur!)}`].filter(Boolean).join(', ');
}

/** „Skladom, do 7 pracovných dní“ alebo „Na objednávku, 5 až 8 týždňov“. */
export const nazovDostupnosti = (subor: Subor, hodnota: string) =>
  hodnota === OBJEDNAVKA ? `Na objednávku, ${subor.lehoty.objednavka}` : (subor.lehoty.skladom[hodnota]?.dlhy ?? 'Skladom');

/** „dub wotan, dub sonoma“, pri mnohých „18 dekorov“; pred tým povrch a vyhotovenie. */
export function nazovPonuky(subor: Subor, blok: SuborBlok, riadok: SuborRiadok): string {
  const dekory = dekoryRiadka(subor, { ...riadok, skryteDekory: undefined }, blok.zdroj);
  const slovom = dekory.length <= 6 ? dekory.map((d) => d.nazov).join(', ') : `${dekory.length} dekorov`;
  return [riadok.povrch, riadok.vyhotovenie, slovom].filter(Boolean).join(', ');
}

// --- Čo sa zmení ------------------------------------------------------------------------------

export interface Zmena {
  kluc: string;
  /** Modely, ktorých sa týka (id). */
  modely: string[];
  nazov: string;
  popis: string;
  /** Čo bolo a čo bude, napr. { co: 'Samotné krídlo', bolo: '75 €', bude: '80 €' }. */
  riadky: { co?: string; bolo?: string; bude: string }[];
  /** Krátko do histórie: „Kleopatra: 179 €“ (dvojbodka, aby „Laurencia 1 400 €“ nevyzerala ako 1 400 €). */
  kratko: string;
}

/** Rozdiely v cenách medzi dvomi sadami úprav, v poradí dátového súboru. Katalógy opisuje zmeny-katalogov.ts, SOFIU sofia-ceny.ts. */
export function opisZmien(subor: Subor, stare: Upravy, nove: Upravy): Zmena[] {
  const miesta = riadkyPodlaKluca(subor);
  const ine = new Set([...Object.keys(stare), ...Object.keys(nove)].filter((kluc) => !jeKatalogova(kluc) && !jeSofia(kluc) && !rovnake(stare[kluc] ?? null, nove[kluc] ?? null)));
  const naHlavnej = new Set(subor.hlavnaStranka.map((p) => slug(p.model)));
  const zmeny: Zmena[] = [];

  for (const [kluc, { blok, riadok }] of miesta) {
    if (!ine.delete(kluc)) continue;
    const pred = upravenyRiadok(subor, kluc, { blok, riadok }, stare);
    const po = upravenyRiadok(subor, kluc, { blok, riadok }, nove);
    const riadky: Zmena['riadky'] = [];
    const cenyPo = new Map(cenyRiadka(po).map((c) => [c.kluc, c.cena]));
    const cenyPred = cenyRiadka(pred);
    const zmeneneCeny = cenyPred.filter((c) => cenyPo.get(c.kluc) !== c.cena);
    for (const { kluc: ktora, cena } of zmeneneCeny) {
      riadky.push({ co: cenyPred.length > 1 ? nazovCeny({ blok, riadok }, ktora) : undefined, bolo: euro(cena), bude: euro(cenyPo.get(ktora)!) });
    }
    const [dostPred, dostPo] = [dostupnostRiadka({ blok, riadok: pred }), dostupnostRiadka({ blok, riadok: po })];
    if (dostPred !== dostPo) riadky.push({ bolo: nazovDostupnosti(subor, dostPred), bude: nazovDostupnosti(subor, dostPo) });
    if (pred.stitok !== po.stitok) riadky.push({ bude: po.stitok ? `Pribudne štítok „${po.stitok}“` : `Zmizne štítok „${pred.stitok}“` });
    const dekory = dekoryRiadka(subor, riadok, blok.zdroj);
    const skryte = dekory.filter((d) => !pred.skryteDekory?.includes(d.id) && po.skryteDekory?.includes(d.id));
    const ukazane = dekory.filter((d) => pred.skryteDekory?.includes(d.id) && !po.skryteDekory?.includes(d.id));
    const kolko = (d: typeof dekory) => (d.length <= 6 ? `${d.length === 1 ? 'dekor' : 'dekory'} ${vymenuj(d.map((x) => x.nazov))}` : `${d.length} dekorov`);
    if (skryte.length > 0 && dekoryRiadka(subor, po, blok.zdroj).length === 0) riadky.push({ bude: 'Celá ponuka sa skryje' });
    else if (skryte.length > 0) riadky.push({ bude: `${skryte.length === 1 || skryte.length > 4 ? 'Skryje' : 'Skryjú'} sa ${kolko(skryte)}` });
    if (ukazane.length > 0) riadky.push({ bude: `Znova na webe: ${kolko(ukazane)}` });
    // Cena v katalógu sa medzitým zmenila, úprava už neplatila.
    if (riadky.length === 0) riadky.push({ bude: 'Zruší sa stará úprava, na webe sa nič nezmení' });

    const nazov = skratMena(blok.modely.map((m) => m.nazov));
    zmeny.push({
      kluc,
      modely: blok.modely.map((m) => slug(m.nazov)),
      nazov,
      popis: nazovPonuky(subor, blok, riadok),
      riadky,
      kratko: `${nazov}: ${zmeneneCeny.length === 1 ? euro(cenyPo.get(zmeneneCeny[0]!.kluc)!) : zmeneneCeny.length > 1 ? 'nové ceny' : 'úprava ponuky'}`,
    });
  }

  for (const blok of subor.bloky) {
    for (const { nazov, typ } of blok.modely) {
      const id = slug(nazov);
      if (!ine.delete(klucModelu(id))) continue;
      const skryje = Boolean(nove[klucModelu(id)]);
      zmeny.push({
        kluc: klucModelu(id),
        modely: [id],
        nazov,
        popis: [blok.znacka, blok.druh === 'vstupné' ? 'vchodové dvere do bytu' : typ && `${typ} dvere`].filter(Boolean).join(', '),
        riadky: [{ bude: skryje ? `Skryje sa z webu${naHlavnej.has(id) ? ' aj z hlavnej stránky' : ''}` : 'Znova sa ukáže na webe' }],
        kratko: `${nazov}: ${skryje ? 'skryté' : 'znova na webe'}`,
      });
    }
  }

  // Ponuka alebo model, ktorý už v katalógu nie je.
  for (const kluc of ine) {
    zmeny.push({ kluc, modely: [], nazov: 'Ponuka, ktorá už v katalógu nie je', popis: '', riadky: [{ bude: 'Na webe sa nič nezmení' }], kratko: 'zrušená stará úprava' });
  }
  return zmeny;
}

/** Ponuka po použití úpravy (aj keď sú skryté všetky jej dekory). */
function upravenyRiadok(subor: Subor, kluc: string, miesto: MiestoRiadka, upravy: Upravy): SuborRiadok {
  const uprava = upravy[kluc] as UpravaRiadka | undefined;
  return uprava ? upravRiadok(subor, miesto, uprava) : miesto.riadok;
}

/** Do histórie: „Kleopatra: 179 €, Binito 20: skryté a ďalšie 3“. */
export function popisZmien(zmeny: Zmena[], najviac = 300): string {
  const casti: string[] = [];
  for (const { kratko } of zmeny) {
    if ([...casti, kratko].join(', ').length > najviac) return `${casti.join(', ')} a ďalšie ${zmeny.length - casti.length}`;
    casti.push(kratko);
  }
  return casti.join(', ');
}

// --- Letáky a katalóg ostanú so starou cenou -----------------------------------------------------

export interface RozdielOdLetaku {
  zdroj: string;
  jeLetak: boolean;
  veci: { nazov: string; naLetaku: string; naWebe: string }[];
}

/**
 * Ceny, ktoré sa líšia od letáku alebo katalógu, kde ich zákazník na webe uvidí tiež. Pozerajú sa
 * zmenené ceny a celé letáky, ktoré sa na web práve vracajú. Skrytý alebo vymenený leták nevadí.
 */
export function rozdielyOdLetakov(subor: Subor, zmeny: Zmena[], nove: Upravy): RozdielOdLetaku[] {
  const zdroje = new Map<string, RozdielOdLetaku>();
  for (const [kluc, { blok, riadok }] of riadkyPodlaKluca(subor)) {
    if (!zdrojJeNaWebe(blok.zdroj, nove)) continue;
    if (!zmeny.some((z) => z.kluc === kluc || z.kluc === klucZdroja(blok.zdroj))) continue;
    const nazov = skratMena(blok.modely.map((m) => m.nazov));
    const po = new Map(cenyRiadka(upravenyRiadok(subor, kluc, { blok, riadok }, nove)).map((c) => [c.kluc, c.cena]));
    const ine = cenyRiadka(riadok).filter((c) => po.get(c.kluc) !== c.cena);
    if (ine.length === 0) continue;
    const zdroj = zdroje.get(blok.zdroj) ?? { zdroj: subor.zdroje[blok.zdroj]!.nazov, jeLetak: blok.zdroj.startsWith('L'), veci: [] };
    zdroje.set(blok.zdroj, zdroj);
    for (const { kluc: ktora, druh, cena } of ine) {
      zdroj.veci.push({ nazov: druh === 'kridlo' ? `${nazov}, samotné krídlo` : nazov, naLetaku: euro(cena), naWebe: euro(po.get(ktora)!) });
    }
  }
  return [...zdroje.values()];
}

// --- Kontrola napísaných cien ----------------------------------------------------------------------

/** „1 790 €“ → 1790; text namiesto čísla = čo je zle. */
export function citajCenu(text: string): number | string {
  let cislo = text.replace(/\s/g, '').replace(/€$/, '').replace(/,-$/, '').replace(/[.,]00?$/, '');
  // „1.790“ je tisíc sedemsto deväťdesiat, nie cena s centami.
  if (/^\d{1,2}\.\d{3}$/.test(cislo)) cislo = cislo.replace('.', '');
  if (cislo === '') return 'Cena chýba. Napíšte ju, napríklad 180.';
  if (/^\d+[.,]\d+$/.test(cislo)) return 'Napíšte celé eurá bez centov, napríklad 180.';
  if (!/^\d+$/.test(cislo)) return 'Napíšte len číslo bez písmen, napríklad 180.';
  const cena = Number(cislo);
  if (cena < NAJNIZSIA_CENA) return `Cena je príliš nízka. Najnižšia je ${euro(NAJNIZSIA_CENA)}.`;
  if (cena > NAJVYSSIA_CENA) return `Cena je príliš vysoká. Najvyššia je ${euro(NAJVYSSIA_CENA)}.`;
  return cena;
}

export interface Otazka {
  nadpis: string;
  text: string;
  /** Text tlačidla, ktorým sa cena potvrdí. */
  ano: string;
}

const PREKLEP_OD = 0.3;

/** Otázka, keď sa cena zmenila podozrivo veľa („5050 € je asi desaťkrát viac…“). */
export function otazkaNaPreklep(cena: number, predtym: number): Otazka | null {
  if (cena === predtym || Math.abs(cena - predtym) / predtym <= PREKLEP_OD) return null;
  const nasobok = cena / predtym >= 1.75 ? Math.round(cena / predtym) : 1;
  const slovom = ['', '', 'dvakrát', 'trikrát', 'štyrikrát', 'päťkrát', 'šesťkrát', 'sedemkrát', 'osemkrát', 'deväťkrát', 'desaťkrát'][nasobok];
  const rozdiel = nasobok >= 2 ? `asi ${slovom ?? `${nasobok}-krát`} viac` : `o ${Math.round((Math.abs(cena - predtym) / predtym) * 100)} % ${cena > predtym ? 'viac' : 'menej'}`;
  return { nadpis: 'Nie je to preklep?', text: `${euro(cena)} je ${rozdiel} než dnešných ${euro(predtym)}.`, ano: `Áno, ${euro(cena)} je správne` };
}

/** Na čo sa opýtať pred uložením. Kľúč = políčko s cenou. */
export function podozriveCeny(miesto: MiestoRiadka, dnes: Record<string, number>, nove: Record<string, number>): Map<string, Otazka> {
  const otazky = new Map<string, Otazka>();
  const ceny = cenyRiadka(miesto.riadok).map((c) => ({ ...c, cena: nove[c.kluc] ?? c.cena, predtym: dnes[c.kluc] ?? c.cena }));
  const celok = jeSet(miesto.blok) ? 'celý set' : 'celý komplet';
  const opytajSa = (ktora: string, otazka: Otazka) => {
    const uz = otazky.get(ktora);
    // Cena môže byť podozrivá z dvoch dôvodov – povedia sa naraz, potvrdzuje sa raz.
    otazky.set(ktora, uz ? { ...uz, text: `${uz.text} ${otazka.text}` } : otazka);
  };
  for (const c of ceny) {
    const zmenena = c.cena !== c.predtym;
    const preklep = otazkaNaPreklep(c.cena, c.predtym);
    if (preklep) opytajSa(c.kluc, preklep);
    if (c.druh === 'kridlo') {
      const set = ceny.filter((x) => x.druh !== 'kridlo').reduce((a, b) => (b.cena < a.cena ? b : a));
      if (c.cena > set.cena && (zmenena || set.cena !== set.predtym)) {
        opytajSa(c.kluc, { nadpis: 'Skontrolujte krídlo.', text: `Samotné krídlo (${euro(c.cena)}) je drahšie než ${celok} (${euro(set.cena)}).`, ano: 'Áno, je to tak' });
      }
      continue;
    }
    const tensi = ceny[ceny.indexOf(c) - 1];
    if (tensi?.druh === c.druh && c.cena < tensi.cena && (zmenena || tensi.cena !== tensi.predtym)) {
      opytajSa(c.kluc, { nadpis: 'Skontrolujte hrubší múr.', text: `Pre múr ${murSpolu(c.mur!)} (${euro(c.cena)}) je to lacnejšie než pre múr ${murSpolu(tensi.mur!)} (${euro(tensi.cena)}).`, ano: 'Áno, je to tak' });
    }
  }
  return otazky;
}

// --- Úprava z formulára ------------------------------------------------------------------------------

export interface HodnotyRiadka {
  ceny: Record<string, number>;
  stitok: boolean;
  dostupnost: string;
  /** Id dekorov, ktoré sa neukážu. */
  skryte: string[];
}

/** Hodnoty ponuky po použití úpravy – tak sa vyplní formulár. */
export function hodnotyRiadka(subor: Subor, kluc: string, miesto: MiestoRiadka, upravy: Upravy): HodnotyRiadka {
  const riadok = upravenyRiadok(subor, kluc, miesto, upravy);
  return {
    ceny: Object.fromEntries(cenyRiadka(riadok).map((c) => [c.kluc, c.cena])),
    stitok: riadok.stitok !== undefined,
    dostupnost: dostupnostRiadka({ blok: miesto.blok, riadok }),
    skryte: riadok.skryteDekory ?? [],
  };
}

/** Opačný smer: len to, čím sa hodnoty líšia od katalógu; null = nič. */
export function upravaZHodnot(miesto: MiestoRiadka, hodnoty: HodnotyRiadka): UpravaRiadka | null {
  const uprava: UpravaRiadka = {};
  const ceny = cenyRiadka(miesto.riadok).filter((c) => hodnoty.ceny[c.kluc] !== c.cena);
  if (ceny.length > 0) uprava.ceny = Object.fromEntries(ceny.map((c) => [c.kluc, [c.cena, hodnoty.ceny[c.kluc]!]]));
  if (hodnoty.stitok !== (miesto.riadok.stitok !== undefined)) uprava.stitok = hodnoty.stitok;
  if (hodnoty.dostupnost !== dostupnostRiadka(miesto)) uprava.dostupnost = hodnoty.dostupnost;
  if (hodnoty.skryte.length > 0) uprava.skryte = hodnoty.skryte;
  return Object.keys(uprava).length > 0 ? uprava : null;
}

/** Zverejnené úpravy + rozpracované zmeny (prázdna hodnota úpravu ruší). */
export function spojUpravy(zverejnene: Upravy, navrh: Record<string, Uprava | null>): Upravy {
  return Object.fromEntries(Object.entries({ ...zverejnene, ...navrh }).filter((zaznam): zaznam is [string, Uprava] => zaznam[1] !== null));
}
