/**
 * KATALÓGY NA STIAHNUTIE – spojí ručne písaný zoznam (src/data/katalogy.json)
 * s údajmi, ktoré dopĺňa skript (počet strán a veľkosť v katalogy-subory.json),
 * s obálkami v src/assets/katalogy/ a s tým, čo majiteľ zmenil v správe webu.
 */
import type { ImageMetadata } from 'astro';
import { letakyPdf, obrazky as zoSpravy, udajePdf } from 'virtual:zo-spravy';
import udaje from '../data/katalogy-subory.json';
import zoznam from '../data/katalogy.json';
import dvere from '../data/dvere.json';
import { cesta } from './cesta';
import type { Subor } from './dvere-rozbal';
import { obsahLetaku, stranyText, upravKatalogy, velkostText, type StavKatalogu, type StavLetaku, type UdajeSuborov, type ZoznamKatalogov } from './katalogy-upravy';
import { zverejneneCeny } from './zverejnene-ceny';

const povodne = import.meta.glob<{ default: ImageMetadata }>('../assets/katalogy/*.{webp,jpg}', { eager: true });

/** Obrázok zo správy, alebo pôvodný z kódu webu. */
function obrazok(vUlozisku: string | null, subor: string): ImageMetadata {
  const najdeny = vUlozisku ? zoSpravy[vUlozisku] : povodne[`../assets/katalogy/${subor}`]?.default;
  if (!najdeny) throw new Error(`Chýba obrázok ${vUlozisku ?? subor} – spustite „npm run priprav-podklady -- katalogy“.`);
  return najdeny;
}
const obalka = (katalog: StavKatalogu) => obrazok(katalog.cesta, `obalka-${katalog.id}.webp`);
const poradieLetaku = new Map(zoznam.letaky.obrazky.map(({ kod }, i) => [kod, `letak-${i + 1}.jpg`]));
const obrazokLetaku = (letak: StavLetaku) => obrazok(letak.cesta, poradieLetaku.get(letak.kod ?? '') ?? '');

export interface Katalog {
  id: string;
  nazov: string;
  rok: string;
  popis: string;
  /** Je v ňom, čo sa dá vybrať ako „Dvere z katalógu“ v dopyte? */
  saDvermi: boolean;
  /** Adresa PDF na webe. */
  odkaz: string;
  obalka: ImageMetadata;
  strany: string;
  velkost: string;
}

export interface SkupinaKatalogov {
  id: string;
  nazov: string;
  katalogy: Katalog[];
}

const stav = upravKatalogy(zoznam as ZoznamKatalogov, { ...udaje, ...udajePdf } as UdajeSuborov, zverejneneCeny.upravy);

/** Skupiny v poradí na webe, len s katalógmi, ktoré sa ukazujú. Skupina môže byť aj prázdna. */
export const skupinyKatalogov: SkupinaKatalogov[] = stav.skupiny.map((skupina) => ({
  id: skupina.id,
  nazov: skupina.nazov,
  katalogy: skupina.katalogy
    .filter((katalog) => !katalog.skryty)
    .map((katalog) => {
      if (!katalog.strany) throw new Error(`Katalóg „${katalog.id}“ nemá údaje o súbore – spustite „npm run priprav-podklady -- katalogy“.`);
      return {
        id: katalog.id,
        nazov: katalog.nazov,
        rok: katalog.rok,
        popis: katalog.popis,
        saDvermi: katalog.saDvermi,
        odkaz: cesta(`katalogy/${katalog.pdf}`),
        obalka: obalka(katalog),
        strany: stranyText(katalog.strany),
        velkost: velkostText(katalog.bajty),
      };
    }),
}));

const suborLetakov = letakyPdf ?? udaje['akciove-letaky'];
const viditelne = stav.letaky.filter((letak) => !letak.skryty);

/** null = majiteľ všetky letáky skryl. */
export const letaky = viditelne.length > 0 ? {
  nazov: zoznam.letaky.nazov,
  popis: zoznam.letaky.popis,
  odkaz: cesta(`katalogy/${zoznam.letaky.subor}`),
  strany: stranyText(suborLetakov.strany),
  velkost: velkostText(suborLetakov.bajty),
  obrazky: viditelne.map((letak) => ({
    nazov: letak.nazov,
    obrazok: obrazokLetaku(letak),
    // Čo je na pôvodných letákoch, vieme z dát vyhľadávača. Pri nových len ich názov.
    popis: [`Leták ${letak.nazov}`, letak.kod && obsahLetaku(dvere as unknown as Subor, letak.kod).map(({ nazov, cena }) => `${nazov} od ${cena} €`).join(', ')].filter(Boolean).join(': '),
  })),
} : null;

/** Obrázky pre správu webu: do zoznamu a na porovnanie so súborom, ktorý majiteľ vybral. */
export async function obrazkyPreSpravu(): Promise<Record<string, { mala: string; velka: string }>> {
  const { getImage } = await import('astro:assets');
  const dvojica = async (id: string, src: ImageMetadata, quality: number) => {
    const [mala, velka] = await Promise.all([240, 480].map((width) => getImage({ src, width, format: 'webp', quality })));
    return [id, { mala: mala!.src, velka: velka!.src }] as const;
  };
  const zaklad = upravKatalogy(zoznam as ZoznamKatalogov, udaje as UdajeSuborov, {});
  return Object.fromEntries(await Promise.all([
    ...zaklad.letaky.map((letak) => dvojica(`letak:${letak.id}`, obrazokLetaku(letak), 82)),
    ...zaklad.skupiny.flatMap((s) => s.katalogy).filter((k) => !k.zamknuty).map((katalog) => dvojica(`katalog:${katalog.id}`, obalka(katalog), 80)),
  ]));
}
