/**
 * ROZBALENIE DÁTOVÉHO SÚBORU src/data/dvere.json NA ZOZNAM MODELOV
 *
 * Dátový súbor je zapísaný po „blokoch“ – tak, ako sú ceny v letákoch a v katalógu
 * (jeden rámček = modely + riadky s cenami). Web aj kontrolný skript potrebujú
 * opačný pohľad: jeden záznam na model so všetkými jeho ponukami.
 *
 * Tento súbor je čistý TypeScript bez Astra, aby ho vedel načítať aj skript
 * `scripts/kontrola-cien.mjs`.
 */

export type Dostupnost = 'skladom' | 'objednavka';
export type Typ = 'plné' | 'presklené' | null;
export type Konstrukcia = 'falcové' | 'bezfalcové';
/** [hrúbka múru, cena kompletu v € s DPH] */
export type CenaVSubore = [string, number];

export interface SuborDekor {
  nazov: string;
  id?: string;
  kod?: string;
  /** Farebná skupina pre filter. Dekor na hranici dvoch skupín ich má dve. */
  skupina: string | string[];
  bezOdtlackov?: boolean;
}

export interface VyberDekorov {
  paleta: string;
  len?: string[];
  okrem?: string[];
}

export interface SuborRiadok {
  povrch?: string;
  vyhotovenie?: string;
  dekory: VyberDekorov[];
  ceny?: CenaVSubore[];
  falcove?: CenaVSubore[];
  bezfalcove?: CenaVSubore[];
  kridlo?: number;
  stitok?: string;
  // --- Len z úprav majiteľa (src/lib/upravy.ts), v dátovom súbore sa nepíšu ---
  /** Iná dostupnosť než má celý rámček. */
  dostupnost?: Dostupnost;
  dodanie?: string;
  /** Dekory (id), ktoré sa na webe neukážu. */
  skryteDekory?: string[];
}

export interface SuborModel {
  nazov: string;
  /** Ako je model napísaný na strane katalógu, ak inak než v názve (pre kontrolu). */
  naStrane?: string;
  typ: Typ;
  poznamka?: string;
}

export interface SuborBlok {
  zdroj: string;
  strana?: number;
  znacka: string;
  kolekcia: string;
  dostupnost: Dostupnost;
  druh?: 'vstupné';
  vCene: string;
  sirky?: string;
  dodanie?: string;
  poznamka?: string;
  modely: SuborModel[];
  riadky: SuborRiadok[];
}

export interface Subor {
  aktualizovane: string;
  vydanieKatalogu: string;
  /**
   * Texty lehôt na páse karty vo vyhľadávači (ZADANIE.md, 6.7 a 5.6). Pri dverách skladom
   * rozhoduje „dodanie“ rámčeka: kľúč v `skladom` je presne text z poľa „dodanie“.
   */
  lehoty: { skladom: Record<string, { dlhy: string; kratky: string }>; objednavka: string };
  vetaPodCenami: string;
  zdroje: Record<string, { nazov: string; subor: string }>;
  farebneSkupiny: { id: string; nazov: string }[];
  /** Kolekcie, ktorých modely tvoria jednu rodinu (src/lib/rodiny.ts). */
  rodiny: { kolekcie: { znacka: string; kolekcia: string; nazov?: string }[] };
  hlavnaStranka: { model: string; velkost: 'velky' | 'maly'; rad: string; poznamka: string }[];
  palety: Record<string, SuborDekor[]>;
  bloky: SuborBlok[];
}

export interface DekorPonuky {
  id: string;
  nazov: string;
  kod?: string;
  /** Paleta, z ktorej dekor je (podľa nej sa hľadá obrázok vzorky). */
  paleta: string;
  /** Farebné skupiny pre filter – jedna, pri sporných dekoroch dve. */
  skupiny: string[];
  bezOdtlackov: boolean;
}

export interface CenaPonuky {
  mur: string;
  cena: number;
}

/** Jedna ponuka modelu: riadok s cenou z letáku alebo katalógu. */
export interface Ponuka {
  dostupnost: Dostupnost;
  /** Napr. „Akciový katalóg 2026/10, s. 8“. */
  zdroj: string;
  klucZdroja: string;
  strana?: number;
  povrch?: string;
  vyhotovenie?: string;
  konstrukcia?: Konstrukcia;
  dekory: DekorPonuky[];
  ceny: CenaPonuky[];
  kridlo?: number;
  stitok?: string;
  vCene: string;
  sirky?: string;
  dodanie?: string;
  poznamka?: string;
  /** Majiteľ zmenil dostupnosť – dekory preto nemusia mať obrázok na hlavnú stránku. */
  presunuta?: boolean;
}

export interface ModelDveri {
  id: string;
  nazov: string;
  znacka: string;
  kolekcia: string;
  druh: 'interiérové' | 'vstupné';
  typ: Typ;
  poznamka?: string;
  ponuky: Ponuka[];
  /** Najnižšia cena kompletu zo všetkých ponúk. */
  cenaOd: number;
  /** Najnižšia cena kompletu z ponúk skladom (ak model skladom je). */
  cenaOdSkladom?: number;
}

/** 'Kašmír premium' → 'kasmir-premium' */
export function slug(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Farebné skupiny dekoru vždy ako zoznam. */
export const skupinyDekoru = (dekor: SuborDekor): string[] => (Array.isArray(dekor.skupina) ? dekor.skupina : [dekor.skupina]);

/** Dekory jedného riadka podľa výberu z paliet, v poradí zápisu. */
export function dekoryRiadka(subor: Subor, riadok: SuborRiadok, kde: string): DekorPonuky[] {
  const vysledok: DekorPonuky[] = [];
  for (const vyber of riadok.dekory) {
    const paleta = subor.palety[vyber.paleta];
    if (!paleta) throw new Error(`${kde}: neznáma paleta dekorov „${vyber.paleta}“.`);
    for (const nazov of [...(vyber.len ?? []), ...(vyber.okrem ?? [])]) {
      if (!paleta.some((dekor) => dekor.nazov === nazov)) {
        throw new Error(`${kde}: dekor „${nazov}“ nie je v palete „${vyber.paleta}“.`);
      }
    }
    const vybrane = vyber.len
      ? vyber.len.map((nazov) => paleta.find((dekor) => dekor.nazov === nazov)!)
      : paleta.filter((dekor) => !vyber.okrem?.includes(dekor.nazov));
    for (const dekor of vybrane) {
      vysledok.push({
        id: dekor.id ?? slug(dekor.nazov),
        nazov: dekor.nazov,
        kod: dekor.kod,
        paleta: vyber.paleta,
        skupiny: skupinyDekoru(dekor),
        bezOdtlackov: dekor.bezOdtlackov === true,
      });
    }
  }
  return vysledok.filter((dekor) => !riadok.skryteDekory?.includes(dekor.id));
}

/** „Akciový katalóg 2026/10, s. 8“ alebo „Leták Nová akcia 1“. */
export function nazovZdroja(subor: Subor, blok: SuborBlok): string {
  const zdroj = subor.zdroje[blok.zdroj];
  if (!zdroj) throw new Error(`Neznámy zdroj „${blok.zdroj}“.`);
  return blok.strana ? `${zdroj.nazov}, s. ${blok.strana}` : zdroj.nazov;
}

const naCeny = (ceny: CenaVSubore[]): CenaPonuky[] => ceny.map(([mur, cena]) => ({ mur, cena }));

export function rozbal(subor: Subor): ModelDveri[] {
  const skupiny = new Set(subor.farebneSkupiny.map((skupina) => skupina.id));
  for (const [nazov, paleta] of Object.entries(subor.palety)) {
    for (const dekor of paleta) {
      for (const skupina of skupinyDekoru(dekor)) {
        if (!skupiny.has(skupina)) {
          throw new Error(`Paleta „${nazov}“, dekor „${dekor.nazov}“: neznáma farebná skupina „${skupina}“.`);
        }
      }
    }
  }

  const modely = new Map<string, ModelDveri>();

  for (const blok of subor.bloky) {
    const zdroj = nazovZdroja(subor, blok);
    const ponuky: Ponuka[] = [];

    for (const riadok of blok.riadky) {
      const kde = `${zdroj}, ${blok.modely[0]?.nazov}`;
      const dekory = dekoryRiadka(subor, riadok, kde);
      const presunuta = riadok.dostupnost !== undefined && riadok.dostupnost !== blok.dostupnost;
      const spolocne = {
        dostupnost: riadok.dostupnost ?? blok.dostupnost,
        zdroj,
        klucZdroja: blok.zdroj,
        strana: blok.strana,
        povrch: riadok.povrch,
        vyhotovenie: riadok.vyhotovenie,
        dekory,
        kridlo: riadok.kridlo,
        stitok: riadok.stitok,
        vCene: blok.vCene,
        sirky: blok.sirky,
        dodanie: riadok.dostupnost ? riadok.dodanie : blok.dodanie,
        poznamka: blok.poznamka,
        ...(presunuta ? { presunuta } : {}),
      };
      if (!riadok.ceny && !riadok.falcove && !riadok.bezfalcove) throw new Error(`${kde}: riadok nemá žiadnu cenu.`);
      if (riadok.ceny) ponuky.push({ ...spolocne, ceny: naCeny(riadok.ceny) });
      if (riadok.falcove) ponuky.push({ ...spolocne, konstrukcia: 'falcové', ceny: naCeny(riadok.falcove) });
      if (riadok.bezfalcove) ponuky.push({ ...spolocne, konstrukcia: 'bezfalcové', ceny: naCeny(riadok.bezfalcove) });
    }

    for (const zaznam of blok.modely) {
      const id = slug(zaznam.nazov);
      const druh = blok.druh ?? 'interiérové';
      let model = modely.get(id);
      if (!model) {
        model = {
          id,
          nazov: zaznam.nazov,
          znacka: blok.znacka,
          kolekcia: blok.kolekcia,
          druh,
          typ: zaznam.typ,
          poznamka: zaznam.poznamka,
          ponuky: [],
          cenaOd: Infinity,
        };
        modely.set(id, model);
      } else if (model.typ !== zaznam.typ || model.znacka !== blok.znacka || model.druh !== druh) {
        throw new Error(`Model „${zaznam.nazov}“ má v rôznych blokoch rôzny typ, značku alebo druh (${zdroj}).`);
      }
      model.ponuky.push(...ponuky);
    }
  }

  for (const model of modely.values()) {
    const najnizsia = (ponuky: Ponuka[]) => Math.min(...ponuky.flatMap((ponuka) => ponuka.ceny.map((cena) => cena.cena)));
    model.cenaOd = najnizsia(model.ponuky);
    const skladom = model.ponuky.filter((ponuka) => ponuka.dostupnost === 'skladom');
    if (skladom.length > 0) model.cenaOdSkladom = najnizsia(skladom);
  }

  for (const polozka of subor.hlavnaStranka) {
    const model = modely.get(slug(polozka.model));
    if (!model?.cenaOdSkladom) throw new Error(`Model „${polozka.model}“ z hlavnej stránky nie je medzi dverami skladom.`);
  }

  return [...modely.values()];
}
