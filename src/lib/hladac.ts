/**
 * VYHĽADÁVAČ DVERÍ – príprava kariet pri zostavení webu (ZADANIE.md, kapitola 6.7).
 *
 * Z modelov v src/data/dvere.json urobí karty pre stránku /skladom/: ku každému
 * modelu varianty (dekor + dostupnosť + cena), obrázok krídla a vzorky dekorov.
 * Pravidlá filtrovania sú v hladac-vyber.ts (spoločné so skriptom v prehliadači).
 *
 * Obrázky:
 *   src/assets/modely/<model>--<dekor>.webp   krídlo v konkrétnom dekore (len niektoré modely)
 *   src/assets/katalog/modely/<model>.webp    krídlo tak, ako je odfotené v katalógu (jeden dekor)
 *   src/assets/katalog/vzorky/<paleta>--<dekor>.webp   vzorka dekoru
 *   src/data/dvere-obrazky.json               v akom dekore je model na obrázku z katalógu
 */
import type { ImageMetadata } from 'astro';
import { getImage } from 'astro:assets';
import udaje from '../data/dvere.json';
import { slug, type ModelDveri, type Subor } from './dvere-rozbal';
import { vsetkyModely } from './dvere';
import { stavKarty, prazdneFiltre, zapis, type DekorTabulky, type StavKarty, type TypDveri, type Variant, type VariantZapis } from './hladac-vyber';

const subor = udaje as unknown as Subor;

type Obrazky = Record<string, { default: ImageMetadata }>;
const kridlaDekorov = import.meta.glob<{ default: ImageMetadata }>('../assets/modely/*.webp', { eager: true }) as Obrazky;
const kridlaModelov = import.meta.glob<{ default: ImageMetadata }>('../assets/katalog/modely/*.webp', { eager: true }) as Obrazky;
const vzorkyDekorov = import.meta.glob<{ default: ImageMetadata }>('../assets/katalog/vzorky/*.webp', { eager: true }) as Obrazky;
const naObrazkoch = Object.values(
  import.meta.glob<{ default: { modely: Record<string, { dekor: string | null; zdroj: string }> } }>('../data/dvere-obrazky.json', { eager: true }),
)[0]?.default.modely ?? {};

/**
 * Šírky, v ktorých sa ukladá obrázok krídla (karta ho ukazuje vysoký 168 – 208 px).
 * Navyše vždy aj skutočná šírka – tú použije zväčšenie dverí (karta si ju nevyberie).
 */
const SIRKY_KRIDLA = [110, 190, 300];
export const SIZES_KRIDLA = '(min-width: 40rem) 6rem, 5rem';

export interface ObrazokKridla {
  src: string;
  srcset: string;
  sirka: number;
  vyska: number;
}

async function obrazok(zdroj: ImageMetadata): Promise<ObrazokKridla> {
  const sirky = [...new Set(SIRKY_KRIDLA.filter((s) => s < zdroj.width).concat(Math.min(zdroj.width, 380), zdroj.width))];
  const vysledok = await getImage({ src: zdroj, widths: sirky, format: 'webp', quality: 82 });
  return { src: vysledok.src, srcset: vysledok.srcSet.attribute, sirka: zdroj.width, vyska: zdroj.height };
}

export interface KartaHladaca {
  id: string;
  nazov: string;
  znacka: string;
  znackaId: string;
  typ: TypDveri;
  /** „presklené“, „plné“, „vchodové dvere do bytu“ alebo prázdne (typ zatiaľ neurčený). */
  typText: string;
  /** Poradie pri zoradení „najpredávanejšie“. */
  poradie: number;
  varianty: Variant[];
  /** Poradie zoznamu variantov v tabuľke `sady` (modely z jedného rámčeka katalógu ho majú spoločný). */
  sada: number;
  /** Obrázok, s ktorým sa karta ukáže. `null` = obrázok chýba. */
  obrazok: ObrazokKridla | null;
  /** Názov dekoru, v ktorom sú dvere na tomto obrázku (prázdne = nevieme). */
  naObrazku: string;
  /** Stav karty bez filtrov – tak sa vykreslí pri zostavení. */
  stav: StavKarty;
}

export interface Hladac {
  karty: KartaHladaca[];
  /** Tabuľky, na ktoré sa varianty odvolávajú číslom. */
  dekory: DekorTabulky[];
  obrazky: ObrazokKridla[];
  texty: string[];
  stitky: string[];
  sady: VariantZapis[][];
  bitySkupin: Record<string, number>;
  vyrobcovia: { id: string; nazov: string }[];
  chybajuceObrazky: string[];
  chybajuceVzorky: string[];
}

const TYP: Record<string, TypDveri> = { 'plné': 'plne', 'presklené': 'presklene' };

export async function nacitajHladac(): Promise<Hladac> {
  const bitySkupin = Object.fromEntries(subor.farebneSkupiny.map((skupina, i) => [skupina.id, 1 << i]));
  const dekory: DekorTabulky[] = [];
  const indexDekoru = new Map<string, number>();
  const obrazky: ObrazokKridla[] = [];
  const texty: string[] = [];
  const stitky: string[] = [];
  const sady: VariantZapis[][] = [];
  const indexSady = new Map<string, number>();
  const chybajuceObrazky: string[] = [];
  const chybajuceVzorky = new Set<string>();

  const doTabulky = (tabulka: string[], text: string) => {
    const index = tabulka.indexOf(text);
    return index >= 0 ? index : tabulka.push(text) - 1;
  };

  function dekorDoTabulky(dekor: ModelDveri['ponuky'][number]['dekory'][number]): number {
    const kluc = `${dekor.paleta}--${dekor.id}`;
    const existujuci = indexDekoru.get(kluc);
    if (existujuci !== undefined) return existujuci;
    const vzorka = vzorkyDekorov[`../assets/katalog/vzorky/${kluc}.webp`]?.default.src ?? '';
    if (!vzorka) chybajuceVzorky.add(kluc);
    const index =
      dekory.push({
        n: dekor.nazov,
        v: vzorka,
        f: dekor.skupiny.reduce((bity, id) => bity | bitySkupin[id]!, 0),
        a: dekor.bezOdtlackov ? 1 : 0,
      }) - 1;
    indexDekoru.set(kluc, index);
    return index;
  }

  // Poradie „najpredávanejšie“: modely z hlavnej stránky (kapitola 5.2), ostatné skladom,
  // potom na objednávku v poradí katalógu a úplne na konci vchodové dvere do bytu.
  const najpredavanejsie = subor.hlavnaStranka.map((polozka) => slug(polozka.model));
  const trieda = (model: ModelDveri) => {
    if (model.druh === 'vstupné') return 3;
    if (najpredavanejsie.includes(model.id)) return 0;
    return model.cenaOdSkladom ? 1 : 2;
  };
  const zoradene = vsetkyModely
    .map((model, i) => ({ model, i }))
    .sort((a, b) => {
      const rozdiel = trieda(a.model) - trieda(b.model);
      if (rozdiel !== 0) return rozdiel;
      if (trieda(a.model) === 0) return najpredavanejsie.indexOf(a.model.id) - najpredavanejsie.indexOf(b.model.id);
      return a.i - b.i;
    })
    .map(({ model }) => model);

  const karty: KartaHladaca[] = [];
  for (const [poradie, model] of zoradene.entries()) {
    // --- varianty: skladom pred objednávkou, pri rovnakom dekore platí najnižšia cena ---
    const varianty: Variant[] = [];
    const podlaKluca = new Map<string, Variant>();
    const ponuky = [...model.ponuky].sort((a, b) => Number(b.dostupnost === 'skladom') - Number(a.dostupnost === 'skladom'));
    let prvyVlastnyObrazok: { variant: Variant; zdroj: ImageMetadata } | null = null;

    for (const ponuka of ponuky) {
      const skladom = ponuka.dostupnost === 'skladom';
      // Lehota dodania skladom: 1 = prvá v tabuľke lehôt, 2 = druhá… (0 = na objednávku).
      const lehota = skladom ? KLUCE_LEHOT.indexOf(ponuka.dodanie ?? '') + 1 : 0;
      if (skladom && lehota === 0) {
        throw new Error(`Model „${model.nazov}“ (${ponuka.zdroj}) je skladom, ale jeho „dodanie“ nie je v tabuľke lehôt v dvere.json: „${ponuka.dodanie ?? ''}“.`);
      }
      const cena = Math.min(...ponuka.ceny.map((c) => c.cena));
      const konstrukcia = ponuka.konstrukcia === 'falcové' ? 1 : ponuka.konstrukcia === 'bezfalcové' ? 2 : 0;
      for (const dekor of ponuka.dekory) {
        const kluc = `${skladom ? 's' : 'o'}:${dekor.kod ?? dekor.id}`;
        const novy = {
          d: dekorDoTabulky(dekor),
          c: cena,
          st: ponuka.stitok ? doTabulky(stitky, ponuka.stitok) : -1,
          t: doTabulky(texty, ponuka.vCene),
        };
        const existujuci = podlaKluca.get(kluc);
        if (existujuci) {
          existujuci.k |= konstrukcia;
          if (cena < existujuci.c) Object.assign(existujuci, novy);
          continue;
        }
        const vlastny = kridlaDekorov[`../assets/modely/${model.id}--${dekor.id}.webp`]?.default;
        const variant: Variant = { ...novy, s: lehota, k: konstrukcia, o: vlastny ? obrazky.push(await obrazok(vlastny)) - 1 : -1 };
        if (vlastny && !prvyVlastnyObrazok) prvyVlastnyObrazok = { variant, zdroj: vlastny };
        podlaKluca.set(kluc, variant);
        varianty.push(variant);
      }
    }

    // --- obrázok, s ktorým sa karta ukáže, a dekor na ňom ---
    const zKatalogu = kridlaModelov[`../assets/katalog/modely/${model.id}.webp`]?.default;
    let obrazokKarty: ObrazokKridla | null = null;
    let naObrazku = '';
    if (prvyVlastnyObrazok) {
      obrazokKarty = obrazky[prvyVlastnyObrazok.variant.o]!;
      naObrazku = dekory[prvyVlastnyObrazok.variant.d]!.n;
    } else if (zKatalogu) {
      obrazokKarty = await obrazok(zKatalogu);
      naObrazku = naObrazkoch[model.id]?.dekor ?? '';
    } else {
      chybajuceObrazky.push(model.nazov);
    }

    const zapisane = varianty.map(zapis);
    const klucSady = JSON.stringify(zapisane);
    if (!indexSady.has(klucSady)) indexSady.set(klucSady, sady.push(zapisane) - 1);

    const stav = stavKarty(varianty, prazdneFiltre(), dekory, bitySkupin, naObrazku);
    if (!stav) throw new Error(`Model „${model.nazov}“ nemá žiadny variant.`);
    // Karta sa ukáže s obrázkom vybraného dekoru, ak ho má.
    if (stav.vybrany.o >= 0) {
      obrazokKarty = obrazky[stav.vybrany.o]!;
      naObrazku = dekory[stav.vybrany.d]!.n;
    }

    const vchodove = model.druh === 'vstupné';
    karty.push({
      id: model.id,
      nazov: model.nazov,
      znacka: model.znacka,
      znackaId: slug(model.znacka),
      typ: vchodove ? 'vchodove' : model.typ ? TYP[model.typ]! : '',
      typText: vchodove ? 'vchodové dvere do bytu' : (model.typ ?? ''),
      poradie,
      varianty,
      sada: indexSady.get(klucSady)!,
      obrazok: obrazokKarty,
      naObrazku,
      stav,
    });
  }

  // Výrobcovia v poradí, v akom ich uvádza zadanie (kapitola 5.2); prípadní noví na konci.
  const PORADIE_VYROBCOV = ['Defendoor', 'DRE', 'Svet dverí', 'Erkado', 'Invado', 'Porta'];
  const miesto = (znacka: string) => (PORADIE_VYROBCOV.indexOf(znacka) + 1 || PORADIE_VYROBCOV.length + 1);
  const vyrobcovia = [...new Set(vsetkyModely.map((model) => model.znacka))]
    .sort((a, b) => miesto(a) - miesto(b))
    .map((nazov) => ({ id: slug(nazov), nazov }));

  return { karty, dekory, obrazky, texty, stitky, sady, bitySkupin, vyrobcovia, chybajuceObrazky, chybajuceVzorky: [...chybajuceVzorky] };
}

/** Lehoty dodania skladom v poradí, na ktoré sa odvoláva `Variant.s` (1 = prvá). */
const KLUCE_LEHOT = Object.keys(subor.lehoty.skladom);
export const lehotySkladom = Object.values(subor.lehoty.skladom);
export const lehotaObjednavka = subor.lehoty.objednavka;
