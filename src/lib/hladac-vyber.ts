/**
 * VYHĽADÁVAČ DVERÍ – pravidlá filtrovania a výberu (ZADANIE.md, kapitola 6.7).
 *
 * Čistý TypeScript bez Astra: tie isté pravidlá používa stránka pri zostavení
 * (prvé vykreslenie kariet) aj skript v prehliadači (filtrovanie), aby sa
 * nikdy nerozišli.
 *
 * Model má „varianty“: dekor + dostupnosť (skladom / na objednávku) + najnižšia
 * cena kompletu. Model vyhovuje filtrom, ak má aspoň jeden variant, ktorý spĺňa
 * dostupnosť, farbu aj cenu naraz (typ a výrobca sú vlastnosti celého modelu).
 *
 * Karta je rodina modelov (Laurencia 1 – 6). Ukáže sa, keď filtrom vyhovuje aspoň jeden
 * jej typ; cena, dekory aj dostupnosť na karte patria zvolenému typu.
 */
import type { DekorPonuky, Ponuka } from './dvere-rozbal';

/** Jeden variant modelu, zapísaný úsporne (ide do stránky pre 165 modelov). */
export interface Variant {
  /** Poradie dekoru v spoločnej tabuľke dekorov. */
  d: number;
  /**
   * Dostupnosť: 1 a viac = skladom, číslo je poradie lehoty v tabuľke + 1 (akciové sety
   * „do 7 pracovných dní“, katalóg „7 až 10“); 0 = na objednávku s bežnou lehotou,
   * záporné = na objednávku s inou lehotou (dvere SOFIA). Text k číslu dá `textStavu`.
   */
  s: number;
  /** Najnižšia cena kompletu v € s DPH. */
  c: number;
  /** Štítok z katalógu (poradie v tabuľke štítkov), -1 = žiadny. */
  st: number;
  /** Čo je v cene (poradie v tabuľke textov). */
  t: number;
  /** Konštrukcia: 0 = katalóg neuvádza, 1 = falcové, 2 = bezfalcové, 3 = oboje. */
  k: number;
  /** Vlastný obrázok krídla v tomto dekore (poradie v tabuľke obrázkov), -1 = nie je. */
  o: number;
}

/** [d, s, c, st, t, k, o] – tak je variant zapísaný v stránke. */
export type VariantZapis = [number, number, number, number, number, number, number];

export const zapis = (v: Variant): VariantZapis => [v.d, v.s, v.c, v.st, v.t, v.k, v.o];
export const zoZapisu = ([d, s, c, st, t, k, o]: VariantZapis): Variant => ({ d, s, c, st, t, k, o });

export const jeSkladom = (variant: Variant) => variant.s > 0;

/** Texty na páse karty; `objednavka[0]` je bežná lehota, ďalšie sú pre záporné `Variant.s`. */
export interface TextyStavov {
  skladom: { dlhy: string; kratky: string }[];
  objednavka: string[];
}

export function textStavu({ s }: Variant, texty: TextyStavov): { dlhy: string; kratky: string } {
  if (s > 0) return texty.skladom[s - 1]!;
  const text = texty.objednavka[-s]!;
  return { dlhy: text, kratky: text };
}

/** Dekor v spoločnej tabuľke. */
export interface DekorTabulky {
  /** Názov presne podľa katalógu. */
  n: string;
  /** Adresa obrázka vzorky (prázdna = vzorka chýba). */
  v: string;
  /** Farebné skupiny ako bity (poradie podľa zoznamu skupín v dátach). */
  f: number;
  /** Povrch, na ktorom nevidno odtlačky prstov (len kde to uvádza katalóg Erkado). */
  a: 0 | 1;
}

export type TypDveri = 'plne' | 'presklene' | 'vchodove' | '';

export const CENOVE_PASMA = [
  { id: 'do-200', nazov: 'do 200 €', od: 0, po: 200 },
  { id: '200-300', nazov: '200 – 300 €', od: 200, po: 300 },
  { id: '300-400', nazov: '300 – 400 €', od: 300, po: 400 },
  { id: 'nad-400', nazov: 'nad 400 €', od: 400.01, po: Infinity },
] as const;

export const DOSTUPNOSTI = [
  { id: 'skladom', nazov: 'Skladom' },
  { id: 'objednavka', nazov: 'Na objednávku' },
] as const;

export const TYPY = [
  { id: 'plne', nazov: 'Plné' },
  { id: 'presklene', nazov: 'Presklené' },
  { id: 'vchodove', nazov: 'Vchodové do bytu' },
] as const;

/** Názvy skupín filtrov = názvy parametrov v adrese stránky. */
export const SKUPINY_FILTROV = ['dostupnost', 'farba', 'typ', 'vyrobca', 'cena'] as const;
export type SkupinaFiltra = (typeof SKUPINY_FILTROV)[number];
export type Filtre = Record<SkupinaFiltra, string[]>;

export const prazdneFiltre = (): Filtre => ({ dostupnost: [], farba: [], typ: [], vyrobca: [], cena: [] });
export const pocetFiltrov = (filtre: Filtre) => SKUPINY_FILTROV.reduce((n, skupina) => n + filtre[skupina].length, 0);

export type Zoradenie = 'najpredavanejsie' | 'cena';

/** Filtre z adresy stránky: „?dostupnost=skladom&farba=biela,svetly-dub“. Neznáme hodnoty sa zahodia. */
export function filtreZAdresy(parametre: URLSearchParams, povolene: Record<SkupinaFiltra, readonly string[]>): Filtre {
  const filtre = prazdneFiltre();
  for (const skupina of SKUPINY_FILTROV) {
    const hodnoty = (parametre.get(skupina) ?? '').split(',').filter((hodnota) => povolene[skupina].includes(hodnota));
    filtre[skupina] = [...new Set(hodnoty)];
  }
  return filtre;
}

/**
 * Opačný smer: filtre, zoradenie a typ, ktorý si človek vybral („dvere=laurencia-3“), do adresy.
 * Prázdne skupiny sa nezapisujú.
 */
export function filtreDoAdresy(filtre: Filtre, zoradenie: Zoradenie, dvere = ''): string {
  const casti: string[] = [];
  for (const skupina of SKUPINY_FILTROV) {
    if (filtre[skupina].length > 0) casti.push(`${skupina}=${filtre[skupina].join(',')}`);
  }
  if (zoradenie === 'cena') casti.push('zoradit=cena');
  if (dvere) casti.push(`dvere=${dvere}`);
  return casti.length > 0 ? `?${casti.join('&')}` : '';
}

/**
 * Varianty, ktoré karta ponúka ako vzorky. Bez filtra dostupnosti má prednosť
 * sklad: dekor, ktorý je skladom, sa ukáže ako skladový a za nimi nasledujú
 * dekory, ktoré sú len na objednávku.
 */
export function ponukaKarty(varianty: Variant[], filtre: Filtre): Variant[] {
  const lenSkladom = filtre.dostupnost.includes('skladom') && !filtre.dostupnost.includes('objednavka');
  const lenObjednavka = filtre.dostupnost.includes('objednavka') && !filtre.dostupnost.includes('skladom');
  const skladom = varianty.filter(jeSkladom);
  const objednavka = varianty.filter((v) => !jeSkladom(v));
  if (lenSkladom) return skladom;
  if (lenObjednavka) return objednavka;
  const dekorySkladom = new Set(skladom.map((v) => v.d));
  return [...skladom, ...objednavka.filter((v) => !dekorySkladom.has(v.d))];
}

const vPasme = (cena: number, pasma: string[]) =>
  pasma.length === 0 || CENOVE_PASMA.some((pasmo) => pasma.includes(pasmo.id) && cena >= pasmo.od && cena <= pasmo.po);

/**
 * Varianty z ponuky karty, ktoré spĺňajú farbu aj cenu. Ak je medzi nimi niečo
 * skladom, ostanú len skladové (karta sa potom ukáže ako „skladom“).
 */
export function vyhovujuce(ponuka: Variant[], filtre: Filtre, dekory: DekorTabulky[], bitySkupin: Record<string, number>): Variant[] {
  const maska = filtre.farba.reduce((bity, id) => bity | (bitySkupin[id] ?? 0), 0);
  const zhoda = ponuka.filter((v) => (maska === 0 || (dekory[v.d]!.f & maska) !== 0) && vPasme(v.c, filtre.cena));
  const skladom = zhoda.filter(jeSkladom);
  return skladom.length > 0 ? skladom : zhoda;
}

/** Vyhovuje model filtrom typu a výrobcu? Model bez určeného typu neprejde žiadnym filtrom typu. */
export function modelVyhovuje(typ: TypDveri, znacka: string, filtre: Filtre): boolean {
  if (filtre.typ.length > 0 && !filtre.typ.includes(typ)) return false;
  return filtre.vyrobca.length === 0 || filtre.vyrobca.includes(znacka);
}

export interface StavKarty {
  /** Vzorky v poradí, v akom sa ukážu: vybraný, ostatné vyhovujúce, zvyšok ponuky. */
  vzorky: Variant[];
  vybrany: Variant;
  /** Najnižšia cena medzi vyhovujúcimi variantmi – „komplet od“. */
  cenaOd: number;
}

/**
 * Čo karta ukáže pri daných filtroch; `null` = model filtrom nevyhovuje.
 * Vybraný je dekor, v ktorom sú dvere na obrázku (ak vyhovuje), inak najlacnejší.
 */
export function stavKarty(
  varianty: Variant[],
  filtre: Filtre,
  dekory: DekorTabulky[],
  bitySkupin: Record<string, number>,
  /** Názov dekoru, v ktorom sú dvere na obrázku karty (prázdne = nevieme). */
  naObrazku: string,
): StavKarty | null {
  const ponuka = ponukaKarty(varianty, filtre);
  const zhoda = vyhovujuce(ponuka, filtre, dekory, bitySkupin);
  if (zhoda.length === 0) return null;
  const cenaOd = Math.min(...zhoda.map((v) => v.c));
  const vybrany = zhoda.find((v) => dekory[v.d]!.n === naObrazku) ?? zhoda.find((v) => v.c === cenaOd)!;
  const ostatneVyhovujuce = zhoda.filter((v) => v !== vybrany);
  const zvysok = ponuka.filter((v) => !zhoda.includes(v));
  return { vzorky: [vybrany, ...ostatneVyhovujuce, ...zvysok], vybrany, cenaOd };
}

// --- Rodina modelov = jedna karta --------------------------------------------------------

/** Jeden typ rodiny: Laurencia 3. */
export interface TypVRodine {
  id: string;
  nazov: string;
  znackaId: string;
  typ: TypDveri;
  varianty: Variant[];
  /** Dekor, v ktorom sú dvere na obrázku typu (prázdne = nevieme). */
  naObrazku: string;
  /** Poradie pri zoradení „najpredávanejšie“. */
  poradie: number;
}

export interface StavRodiny {
  /** Čo ukáže karta pri jednotlivých typoch; `null` = typ filtrom nevyhovuje. */
  typy: (StavKarty | null)[];
  zvoleny: number;
  /** Najnižšia cena a najlepšie poradie z vyhovujúcich typov – podľa nich sa karty zoradia. */
  cenaOd: number;
  poradie: number;
}

/**
 * Rodina pri daných filtroch; `null` = nevyhovuje žiadny typ. Zvolený je typ, ktorý si vybral
 * človek (`rucny`, ak filtrom vyhovuje), inak najlacnejší skladom, inak najlacnejší.
 */
export function stavRodiny(rodina: TypVRodine[], filtre: Filtre, dekory: DekorTabulky[], bitySkupin: Record<string, number>, rucny = -1): StavRodiny | null {
  const typy = rodina.map((typ) => (modelVyhovuje(typ.typ, typ.znackaId, filtre) ? stavKarty(typ.varianty, filtre, dekory, bitySkupin, typ.naObrazku) : null));
  const vyhovuju = typy.flatMap((stav, i) => (stav ? [{ i, stav }] : []));
  if (vyhovuju.length === 0) return null;
  const skladom = vyhovuju.filter(({ stav }) => jeSkladom(stav.vybrany));
  const najlacnejsi = (skladom.length > 0 ? skladom : vyhovuju).reduce((a, b) => (b.stav.cenaOd < a.stav.cenaOd ? b : a));
  return {
    typy,
    zvoleny: typy[rucny] ? rucny : najlacnejsi.i,
    cenaOd: Math.min(...vyhovuju.map(({ stav }) => stav.cenaOd)),
    poradie: Math.min(...vyhovuju.map(({ i }) => rodina[i]!.poradie)),
  };
}

/**
 * Čo karta ukáže po prepnutí na iný typ. Dekor, ktorý si človek vybral (prázdny = zatiaľ žiadny),
 * ostáva, ak ho nový typ má; inak je to jeho prvý dekor.
 * Typ, ktorý filtrom nevyhovuje, sa dá zvoliť tiež – ukáže sa celá jeho ponuka.
 */
export function stavPoPrepnuti(typ: TypVRodine, stav: StavKarty | null, dekor: string, dekory: DekorTabulky[], bitySkupin: Record<string, number>): { stav: StavKarty; maDekor: boolean } {
  const zaklad = stav ?? stavKarty(typ.varianty, prazdneFiltre(), dekory, bitySkupin, typ.naObrazku)!;
  const rovnaky = zaklad.vzorky.find((v) => dekory[v.d]!.n === dekor);
  if (!rovnaky) return { stav: zaklad, maDekor: false };
  return { stav: { ...zaklad, vybrany: rovnaky, vzorky: [rovnaky, ...zaklad.vzorky.filter((v) => v !== rovnaky)] }, maDekor: true };
}

/** Veta na karte, keď nový typ nemá dekor, ktorý bol zvolený. SOFIA má namiesto dekorov farby. */
export const poznamkaTypu = (chceny: string, ukazany: string, slovo: string) => `${slovo === 'Farba' ? 'Vo farbe' : 'V dekore'} ${chceny} tento typ nie je, ukazujeme ${ukazany}.`;

/** Spoločné tabuľky, na ktoré sa varianty odvolávajú číslom. */
export interface TabulkyVariantov {
  dekor(dekor: DekorPonuky): number;
  stitok(text: string): number;
  text(text: string): number;
}

/**
 * Varianty modelu z jeho ponúk: skladom pred objednávkou, pri rovnakom dekore platí najnižšia cena.
 * Obrázky (`o`) doplní ten, kto ich má.
 */
export function variantyModelu(ponukyModelu: Ponuka[], lehotySkladom: string[], tabulky: TabulkyVariantov, kde: string): { variant: Variant; dekor: DekorPonuky }[] {
  const varianty: { variant: Variant; dekor: DekorPonuky }[] = [];
  const podlaKluca = new Map<string, Variant>();
  const ponuky = [...ponukyModelu].sort((a, b) => Number(b.dostupnost === 'skladom') - Number(a.dostupnost === 'skladom'));
  for (const ponuka of ponuky) {
    const skladom = ponuka.dostupnost === 'skladom';
    // Lehota dodania skladom: 1 = prvá v tabuľke lehôt, 2 = druhá… (0 = na objednávku).
    const lehota = skladom ? lehotySkladom.indexOf(ponuka.dodanie ?? '') + 1 : 0;
    if (skladom && lehota === 0) {
      throw new Error(`Model „${kde}“ (${ponuka.zdroj}) je skladom, ale jeho „dodanie“ nie je v tabuľke lehôt v dvere.json: „${ponuka.dodanie ?? ''}“.`);
    }
    const cena = Math.min(...ponuka.ceny.map((c) => c.cena));
    const konstrukcia = ponuka.konstrukcia === 'falcové' ? 1 : ponuka.konstrukcia === 'bezfalcové' ? 2 : 0;
    for (const dekor of ponuka.dekory) {
      const kluc = `${skladom ? 's' : 'o'}:${dekor.kod ?? dekor.id}`;
      const novy = {
        d: tabulky.dekor(dekor),
        c: cena,
        st: ponuka.stitok ? tabulky.stitok(ponuka.stitok) : -1,
        t: tabulky.text(ponuka.vCene),
      };
      const existujuci = podlaKluca.get(kluc);
      if (existujuci) {
        existujuci.k |= konstrukcia;
        if (cena < existujuci.c) Object.assign(existujuci, novy);
        continue;
      }
      const variant: Variant = { ...novy, s: lehota, k: konstrukcia, o: -1 };
      podlaKluca.set(kluc, variant);
      varianty.push({ variant, dekor });
    }
  }
  return varianty;
}

/** Koľko vzoriek je vidno hneď (ostatné sa rozbalia tlačidlom „+N“). */
export const pocetViditelnych = (pocet: number) => ({
  pocitac: pocet > 5 ? 4 : 5,
  mobil: pocet > 4 ? 3 : 4,
});

/** „245,-“ – cenovka v štýle letáku. */
export const cenovka = (cena: number) => `${cena},-`;

/** Čo je v cene („set: dvere, zárubňa, kľučka“) na karte: „set od“ na cenovke, „V cene …“ v texte. */
export const popisCeny = (text: string, { k }: Variant) => ({
  druh: text.startsWith('set') ? 'set od' : 'komplet od',
  vCene: `V cene ${text.replace(/^(set|komplet): /, '')}${k === 3 ? '. Falcové aj bezfalcové.' : ''}`,
});

/** 1 dvere, 4 dvere, 5 dverí */
export const slovoDveri = (pocet: number) => (pocet >= 1 && pocet <= 4 ? 'dvere' : 'dverí');
/** „43 dverí v 171 typoch“; keď má každá karta jeden typ, len „3 dvere“. */
export const slovoPoctu = (pocet: number, typov: number) => `${slovoDveri(pocet)}${typov > pocet ? ` v ${typov} typoch` : ''}`;

/**
 * Veta pod vzorkami, keď obrázok dverí nie je v zvolenom dekore.
 * Katalóg fotí každý model len v jednom dekore a pri niektorých neuvádza v akom –
 * vtedy to povieme otvorene, aby obrázok nikoho nezmýlil.
 */
export function poznamkaObrazka(naObrazku: string, zvolenyDekor: string, jeDetail = false): string {
  if (jeDetail) return `Na obrázku je detail dverí, farba ${naObrazku}.`;
  if (naObrazku === zvolenyDekor) return '';
  return naObrazku ? `Na obrázku je dekor ${naObrazku}.` : 'Obrázok je ilustračný, dekor na ňom sa môže líšiť.';
}
