/**
 * VYHĽADÁVAČ DVERÍ – príprava kariet pri zostavení webu (ZADANIE.md, kapitola 6.7).
 *
 * Z modelov v src/data/dvere.json a z dverí SOFIA urobí karty pre stránku /skladom/.
 * Karta je rodina modelov (rodiny.ts), každý jej typ má varianty (dekor + dostupnosť + cena),
 * obrázok krídla a vzorky dekorov. Pravidlá filtrovania sú v hladac-vyber.ts (spoločné
 * so skriptom v prehliadači).
 *
 * Obrázky:
 *   src/assets/modely/<model>--<dekor>.webp   krídlo v konkrétnom dekore (len niektoré modely)
 *   src/assets/katalog/modely/<model>.webp    krídlo tak, ako je odfotené v katalógu (jeden dekor)
 *   src/assets/katalog/vzorky/<paleta>--<dekor>.webp   vzorka dekoru
 *   src/assets/typy/<model>.webp              malý obrys krídla na prepínanie typu
 *   src/assets/sofia/                         dvere SOFIA a vzorky ich farieb
 *   src/data/dvere-obrazky.json               v akom dekore je model na obrázku z katalógu
 */
import type { ImageMetadata } from 'astro';
import { getImage } from 'astro:assets';
import { slug, type ModelDveri } from './dvere-rozbal';
import { subor, vsetkyModely } from './dvere';
import { prazdneFiltre, stavKarty, stavRodiny, variantyModelu, zapis, type DekorTabulky, type StavRodiny, type TextyStavov, type TypDveri, type TypVRodine, type Variant, type VariantZapis } from './hladac-vyber';
import { doRodin } from './rodiny';
import { sofia, STRANKA_SOFIA, typySofia } from './sofia';

type Obrazky = Record<string, { default: ImageMetadata }>;
const kridlaDekorov = import.meta.glob<{ default: ImageMetadata }>('../assets/modely/*.webp', { eager: true }) as Obrazky;
const kridlaModelov = import.meta.glob<{ default: ImageMetadata }>('../assets/katalog/modely/*.webp', { eager: true }) as Obrazky;
const vzorkyDekorov = import.meta.glob<{ default: ImageMetadata }>('../assets/katalog/vzorky/*.webp', { eager: true }) as Obrazky;
const miniaturyTypov = import.meta.glob<{ default: ImageMetadata }>('../assets/typy/*.webp', { eager: true }) as Obrazky;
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
  /** Nie sú to celé dvere, len ich detail (SOFIA Retro). */
  detail?: boolean;
}

async function obrazok(zdroj: ImageMetadata): Promise<ObrazokKridla> {
  const sirky = [...new Set(SIRKY_KRIDLA.filter((s) => s < zdroj.width).concat(Math.min(zdroj.width, 380), zdroj.width))];
  const vysledok = await getImage({ src: zdroj, widths: sirky, format: 'webp', quality: 82 });
  return { src: vysledok.src, srcset: vysledok.srcSet.attribute, sirka: zdroj.width, vyska: zdroj.height };
}

/** Obrázky pre správu webu: krídlo modelu (aj v jednotlivých dekoroch) a vzorky dekorov. */
export async function obrazkyPreSpravu() {
  // Tie isté súbory, ktoré už má stránka /skladom/ – stačí šírka do 300 bodov.
  const maly = async (zdroj: ImageMetadata) => {
    const adresy = (await obrazok(zdroj)).srcset.split(', ').map((cast) => cast.split(' ') as [string, string]);
    return (adresy.filter(([, sirka]) => parseInt(sirka, 10) <= 300).at(-1) ?? adresy[0]!)[0];
  };
  const nazov = (cesta: string) => cesta.split('/').at(-1)!.replace('.webp', '');
  const modely: Record<string, { src: string; dekor: string; vlastne: Record<string, string> }> = {};
  const zapisModel = (id: string) => (modely[id] ??= { src: '', dekor: '', vlastne: {} });
  for (const [cesta, subor] of Object.entries(kridlaModelov)) {
    const id = nazov(cesta);
    Object.assign(zapisModel(id), { src: await maly(subor.default), dekor: naObrazkoch[id]?.dekor ?? '' });
  }
  for (const [cesta, subor] of Object.entries(kridlaDekorov)) {
    const [id, dekor] = nazov(cesta).split('--') as [string, string];
    zapisModel(id).vlastne[dekor] = await maly(subor.default);
  }
  const vzorky = Object.fromEntries(Object.entries(vzorkyDekorov).map(([cesta, subor]) => [nazov(cesta), subor.default.src]));
  return { modely, vzorky };
}

/** Krídlo tak, ako je odfotené v katalógu, a dekor, v ktorom je (prázdny = katalóg ho neuvádza). */
export async function kridloZKatalogu(id: string): Promise<{ obrazok: ObrazokKridla; dekor: string } | null> {
  const zdroj = kridlaModelov[`../assets/katalog/modely/${id}.webp`]?.default;
  return zdroj ? { obrazok: await obrazok(zdroj), dekor: naObrazkoch[id]?.dekor ?? '' } : null;
}

export const vzorkaZKatalogu = (dekor: { paleta: string; id: string }): string => vzorkyDekorov[`../assets/katalog/vzorky/${dekor.paleta}--${dekor.id}.webp`]?.default.src ?? '';

/** Malý obrys krídla do radu „Typ“. Vyrába ho krok „miniatury“ v npm run priprav-podklady. */
export function miniaturaTypu(id: string): string {
  const miniatura = miniaturyTypov[`../assets/typy/${id}.webp`];
  if (!miniatura) throw new Error(`Typ „${id}“ nemá miniatúru – spustite „npm run priprav-podklady -- miniatury“.`);
  return miniatura.default.src;
}

export interface TypHladaca extends TypVRodine {
  /** Názov do zoznamu dopytu (SOFIA tam má celý názov). */
  doDopytu: string;
  /** „Erkado · presklené“ */
  popisok: string;
  /** „Laurencia 3, presklené“ – popis miniatúry. */
  popis: string;
  miniatura: string;
  /** Poradie zoznamu variantov v tabuľke `sady` (modely z jedného rámčeka katalógu ho majú spoločný). */
  sada: number;
  /** Obrázok, s ktorým sa typ ukáže (poradie v tabuľke `obrazky`), -1 = obrázok chýba. */
  obrazok: number;
}

export interface KartaHladaca {
  id: string;
  /** Názov rodiny: „Laurencia“; pri modeli bez rodiny názov modelu. */
  nazov: string;
  /** SOFIA má namiesto dekorov farby. */
  slovo: 'Dekor' | 'Farba';
  odkaz?: { text: string; kam: string };
  typy: TypHladaca[];
  /** Stav karty bez filtrov – tak sa vykreslí pri zostavení. */
  stav: StavRodiny;
}

export interface Hladac {
  karty: KartaHladaca[];
  /** Tabuľky, na ktoré sa varianty odvolávajú číslom. */
  dekory: DekorTabulky[];
  obrazky: ObrazokKridla[];
  texty: string[];
  stitky: string[];
  sady: VariantZapis[][];
  stavy: TextyStavov;
  bitySkupin: Record<string, number>;
  vyrobcovia: { id: string; nazov: string }[];
  chybajuceObrazky: string[];
  chybajuceVzorky: string[];
}

const TYP: Record<string, TypDveri> = { 'plné': 'plne', 'presklené': 'presklene' };
/** Typ na popisku karty pri vchodových dverách – nie sú plné ani presklené. */
const VCHODOVE = 'vchodové dvere do bytu';

/** Lehoty dodania skladom v poradí, na ktoré sa odvoláva `Variant.s` (1 = prvá). */
const KLUCE_LEHOT = Object.keys(subor.lehoty.skladom);

/** Pevné medzery za čiarkou: na úzkej karte sa pás zalomí len za čiarkou, nie uprostred lehoty. */
const pevne = (text: string) => text.replace(/, (.*)$/, (_, lehota: string) => `, ${lehota.replaceAll(' ', '\u00a0')}`);

export async function nacitajHladac(): Promise<Hladac> {
  const bitySkupin = Object.fromEntries(subor.farebneSkupiny.map((skupina, i) => [skupina.id, 1 << i]));
  const bity = (skupiny: string[]) => skupiny.reduce((spolu, id) => spolu | bitySkupin[id]!, 0);
  const dekory: DekorTabulky[] = [];
  const indexDekoru = new Map<string, number>();
  const obrazky: ObrazokKridla[] = [];
  const texty: string[] = [];
  const stitky: string[] = [];
  const sady: VariantZapis[][] = [];
  const indexSady = new Map<string, number>();
  const stavy: TextyStavov = {
    skladom: Object.values(subor.lehoty.skladom).map(({ dlhy, kratky }) => ({ dlhy: pevne(dlhy), kratky: pevne(kratky) })),
    objednavka: [pevne(`Na objednávku, ${subor.lehoty.objednavka}`)],
  };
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
    const vzorka = vzorkaZKatalogu(dekor);
    if (!vzorka) chybajuceVzorky.add(kluc);
    const index = dekory.push({ n: dekor.nazov, v: vzorka, f: bity(dekor.skupiny), a: dekor.bezOdtlackov ? 1 : 0 }) - 1;
    indexDekoru.set(kluc, index);
    return index;
  }

  const tabulky = { dekor: dekorDoTabulky, stitok: (text: string) => doTabulky(stitky, text), text: (text: string) => doTabulky(texty, text) };

  /** Doplní k typu spoločnú sadu variantov a obrázok zvoleného dekoru, ak ho má. */
  function dokonci(typ: Omit<TypHladaca, 'sada'>): TypHladaca {
    const zapisane = typ.varianty.map(zapis);
    const klucSady = JSON.stringify(zapisane);
    if (!indexSady.has(klucSady)) indexSady.set(klucSady, sady.push(zapisane) - 1);
    const stav = stavKarty(typ.varianty, prazdneFiltre(), dekory, bitySkupin, typ.naObrazku);
    if (!stav) throw new Error(`Model „${typ.nazov}“ nemá žiadny variant.`);
    const vlastny = stav.vybrany.o >= 0 ? { obrazok: stav.vybrany.o, naObrazku: dekory[stav.vybrany.d]!.n } : {};
    return { ...typ, ...vlastny, sada: indexSady.get(klucSady)! };
  }

  // --- dvere z letákov a z Akciového katalógu ---

  // Poradie „najpredávanejšie“: modely z hlavnej stránky (kapitola 5.2), ostatné skladom,
  // potom na objednávku v poradí katalógu a úplne na konci vchodové dvere do bytu, prvá SOFIA.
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
  const interierovych = zoradene.filter((model) => model.druh !== 'vstupné').length;

  async function typModelu(model: ModelDveri, vRodine: boolean): Promise<TypHladaca> {
    const varianty: Variant[] = [];
    let naKarte = -1;
    let naObrazku = '';
    for (const { variant, dekor } of variantyModelu(model.ponuky, KLUCE_LEHOT, tabulky, model.nazov)) {
      const vlastny = kridlaDekorov[`../assets/modely/${model.id}--${dekor.id}.webp`]?.default;
      if (vlastny) {
        variant.o = obrazky.push(await obrazok(vlastny)) - 1;
        if (naKarte < 0) [naKarte, naObrazku] = [variant.o, dekor.nazov];
      }
      varianty.push(variant);
    }
    // Bez vlastných obrázkov po dekoroch ukáže karta krídlo tak, ako je odfotené v katalógu.
    const zKatalogu = naKarte < 0 && (await kridloZKatalogu(model.id));
    if (zKatalogu) [naKarte, naObrazku] = [obrazky.push(zKatalogu.obrazok) - 1, zKatalogu.dekor];
    if (naKarte < 0) chybajuceObrazky.push(model.nazov);

    const vchodove = model.druh === 'vstupné';
    const typText = vchodove ? VCHODOVE : (model.typ ?? '');
    const poradie = zoradene.indexOf(model);
    return dokonci({
      id: model.id,
      nazov: model.nazov,
      doDopytu: model.nazov,
      popisok: typText ? `${model.znacka} · ${typText}` : model.znacka,
      popis: typText ? `${model.nazov}, ${typText}` : model.nazov,
      miniatura: vRodine ? miniaturaTypu(model.id) : '',
      znackaId: slug(model.znacka),
      typ: vchodove ? 'vchodove' : model.typ ? TYP[model.typ]! : '',
      // Pred vchodovými dverami ostáva miesto pre typy SOFIA.
      poradie: vchodove ? poradie + typySofia.length : poradie,
      varianty,
      obrazok: naKarte,
      naObrazku,
    });
  }

  // --- dvere SOFIA: jedna rodina so šiestimi typmi ---

  async function typSofie(typ: (typeof typySofia)[number], poradie: number): Promise<TypHladaca> {
    const { vCene, vCenePlus, farebneSkupiny: skupinyFarieb } = sofia.vyhladavac;
    const varianty: Variant[] = [];
    for (const farba of typ.farby) {
      const riadok = typ.riadky[farba.riadok]!;
      const skupiny = skupinyFarieb[farba.nazov];
      if (!skupiny) throw new Error(`SOFIA: farba „${farba.nazov}“ nemá v sofia.json farebnú skupinu pre filter.`);
      // Cenník uvádza dodanie len pri bielej a type Plus. Kde ho neuvádza, web lehotu nepíše.
      const dodanie = riadok.dodanie?.replace(/ od objednania$/, '');
      varianty.push({
        d: dekory.push({ n: farba.nazov, v: farba.vzorka.src, f: bity(skupiny), a: 0 }) - 1,
        s: -doTabulky(stavy.objednavka, dodanie ? pevne(`Na objednávku, ${dodanie}`) : 'Na objednávku'),
        c: Math.min(...riadok.ceny.map((c) => c.cena)),
        st: typ.stitok ? tabulky.stitok(typ.stitok) : -1,
        t: tabulky.text(`komplet: ${typ.id === 'plus' ? vCenePlus : vCene}`),
        k: 0,
        o: farba.obrazok ? obrazky.push(await obrazok(farba.obrazok)) - 1 : -1,
      });
    }
    return dokonci({
      id: `sofia-${typ.id}`,
      nazov: `SOFIA ${typ.nazov}`,
      doDopytu: typ.celyNazov,
      popisok: `SOFIA · ${VCHODOVE}`,
      popis: `SOFIA ${typ.nazov}`,
      miniatura: miniaturaTypu(`sofia-${typ.id}`),
      znackaId: 'sofia',
      typ: 'vchodove',
      poradie,
      varianty,
      obrazok: typ.detail ? obrazky.push({ ...(await obrazok(typ.detail.obrazok)), detail: true }) - 1 : varianty[0]!.o,
      naObrazku: typ.detail?.farba ?? typ.farby[0]!.nazov,
    });
  }

  // --- karty ---

  const bezStavu: Omit<KartaHladaca, 'stav'>[] = [];
  for (const { id, nazov, typy } of doRodin(subor.rodiny, zoradene)) {
    const vRodine = typy.length > 1;
    bezStavu.push({ id, nazov: vRodine ? nazov : typy[0]!.nazov, slovo: 'Dekor', typy: await Promise.all(typy.map((model) => typModelu(model, vRodine))) });
  }
  bezStavu.push({
    id: 'sofia',
    nazov: 'SOFIA',
    slovo: 'Farba',
    odkaz: { text: 'Všetky typy a ceny', kam: STRANKA_SOFIA },
    typy: await Promise.all(typySofia.map((typ, i) => typSofie(typ, interierovych + i))),
  });
  const karty = bezStavu
    .map((karta): KartaHladaca => ({ ...karta, stav: stavRodiny(karta.typy, prazdneFiltre(), dekory, bitySkupin)! }))
    .sort((a, b) => a.stav.poradie - b.stav.poradie);

  // Výrobcovia v poradí, v akom ich uvádza zadanie (kapitola 5.2); prípadní noví na konci.
  const PORADIE_VYROBCOV = ['Defendoor', 'DRE', 'Svet dverí', 'Erkado', 'Invado', 'Porta', 'SOFIA'];
  const miesto = (znacka: string) => (PORADIE_VYROBCOV.indexOf(znacka) + 1 || PORADIE_VYROBCOV.length + 1);
  const vyrobcovia = [...new Set([...vsetkyModely.map((model) => model.znacka), 'SOFIA'])]
    .sort((a, b) => miesto(a) - miesto(b))
    .map((nazov) => ({ id: slug(nazov), nazov }));

  return { karty, dekory, obrazky, texty, stitky, sady, stavy, bitySkupin, vyrobcovia, chybajuceObrazky, chybajuceVzorky: [...chybajuceVzorky] };
}
