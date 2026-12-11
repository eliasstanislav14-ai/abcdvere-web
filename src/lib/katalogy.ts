/**
 * KATALÓGY NA STIAHNUTIE – spojí ručne písaný zoznam (src/data/katalogy.json)
 * s údajmi, ktoré dopĺňa skript (počet strán a veľkosť v katalogy-subory.json),
 * a s obálkami v src/assets/katalogy/.
 */
import type { ImageMetadata } from 'astro';
import zoznam from '../data/katalogy.json';
import udajeSuborov from '../data/katalogy-subory.json';
import dvere from '../data/dvere.json';
import { cesta } from './cesta';

const obrazky = import.meta.glob<{ default: ImageMetadata }>('../assets/katalogy/*.{webp,jpg}', { eager: true });
const udaje = udajeSuborov as Record<string, { strany: number; bajty: number } | undefined>;

function obrazok(subor: string): ImageMetadata {
  const najdeny = obrazky[`../assets/katalogy/${subor}`]?.default;
  if (!najdeny) throw new Error(`Chýba obrázok ${subor} – spustite „npm run priprav-podklady -- katalogy“.`);
  return najdeny;
}

function udajeSuboru(id: string) {
  const najdene = udaje[id];
  if (!najdene) throw new Error(`Katalóg „${id}“ nemá údaje o súbore – spustite „npm run priprav-podklady -- katalogy“.`);
  return najdene;
}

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

interface ZaznamKatalogu {
  id: string;
  nazov: string;
  rok: string;
  popis: string;
  subor: string;
  zverejnit?: boolean;
  /** Katalóg okien alebo farieb – v dopyte sa medzi dverami neponúka. */
  bezDveri?: boolean;
}

export const skupinyKatalogov: SkupinaKatalogov[] = zoznam.skupiny.map((skupina) => ({
  id: skupina.id,
  nazov: skupina.nazov,
  katalogy: (skupina.katalogy as ZaznamKatalogu[])
    .filter((katalog) => katalog.zverejnit !== false)
    .map((katalog) => {
      const subor = udajeSuboru(katalog.id);
      return {
        id: katalog.id,
        nazov: katalog.nazov,
        rok: katalog.rok,
        popis: katalog.popis,
        saDvermi: katalog.bezDveri !== true,
        odkaz: cesta(`katalogy/${katalog.subor}`),
        obalka: obrazok(`obalka-${katalog.id}.webp`),
        strany: stranyText(subor.strany),
        velkost: velkostText(subor.bajty),
      };
    }),
}));

/** Čo je na letáku – z dát vyhľadávača, aby popis obrázka sedel s cenami na webe. */
function obsahLetaku(kod: string): string {
  const bloky = (dvere.bloky as { zdroj: string; modely: { nazov: string }[]; riadky: { ceny?: [string, number][] }[] }[]).filter(
    (blok) => blok.zdroj === kod,
  );
  return bloky
    .map((blok) => {
      const ceny = blok.riadky.flatMap((riadok) => (riadok.ceny ?? []).map(([, cena]) => cena));
      return `${blok.modely.map((model) => model.nazov).join(', ')} od ${Math.min(...ceny)} €`;
    })
    .join(', ');
}

const suborLetakov = udajeSuboru(zoznam.letaky.id);

export const letaky = {
  nazov: zoznam.letaky.nazov,
  popis: zoznam.letaky.popis,
  odkaz: cesta(`katalogy/${zoznam.letaky.subor}`),
  strany: stranyText(suborLetakov.strany),
  velkost: velkostText(suborLetakov.bajty),
  obrazky: zoznam.letaky.obrazky.map((letak, i) => ({
    nazov: letak.nazov,
    obrazok: obrazok(`letak-${i + 1}.jpg`),
    popis: `Leták ${letak.nazov}: ${obsahLetaku(letak.kod)}`,
  })),
};
