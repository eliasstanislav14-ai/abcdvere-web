/**
 * ÚDAJE PRE VYHĽADÁVAČE A AI NÁSTROJE (ZADANIE.md, kapitola 7)
 *
 * Titulok, popis a štruktúrované dáta (JSON-LD) stránok. Všetko sa skladá z tých istých údajov,
 * z ktorých je zostavená stránka, aby sa nikdy nerozišli.
 *
 * Firma sa všade volá celým menom „ABC DVERE s. r. o.“ s adresou a telefónom, aby si
 * ju nikto neplietol s inou firmou (rozhodnutie 15. 12. 2026).
 * Hodnotenie z Google do štruktúrovaných dát nepatrí.
 */
import { firma, type Adresa } from '../data/firma';
import { cesta } from './cesta';
import { tyzdenneHodiny } from './hodiny-zostavenia';
import { DNI_OD_PONDELKA, type Den } from './otvorene';
import { stavShowroomu } from './showroom';

const adresa: Adresa = stavShowroomu(new Date(), firma).adresa;
const ulicaBezCisla = adresa.ulica.replace(/ \d.*$/, '');

/** „Katalógy a akciové letáky | ABC DVERE s. r. o., Čapajevova“. Dlhší titulok by Google odsekol, telefón je v popise. */
export const titulokStranky = (titulok: string) => `${titulok} | ${firma.nazov}, ${ulicaBezCisla}`;

/** Popis pod titulkom vo výsledkoch hľadania, na konci vždy s adresou a telefónom. */
export const popisStranky = (popis: string) => `${popis} ${firma.nazov}, ${adresa.ulica}, ${adresa.mesto}, ${firma.telefon.text}.`;

/** Celá adresa stránky alebo súboru aj s doménou. */
export const celaAdresa = (ciel: string) => new URL(cesta(ciel), import.meta.env.SITE).href;

const DNI: Record<Den, string> = {
  pondelok: 'Monday',
  utorok: 'Tuesday',
  streda: 'Wednesday',
  stvrtok: 'Thursday',
  piatok: 'Friday',
  sobota: 'Saturday',
  nedela: 'Sunday',
};

/** Označenie firmy, na ktoré sa odvolávajú ponuky dverí. */
const FIRMA = { '@id': celaAdresa('#firma') };

export const obrazokZdielania = celaAdresa('zdielanie.jpg');

export const udajeFirmy = {
  '@type': ['LocalBusiness', 'HomeGoodsStore'],
  ...FIRMA,
  name: firma.nazov,
  legalName: firma.nazov,
  url: celaAdresa(''),
  telephone: firma.telefon.odkaz.replace('tel:', ''),
  email: firma.email,
  image: obrazokZdielania,
  logo: celaAdresa('ikona-512.png'),
  address: {
    '@type': 'PostalAddress',
    streetAddress: adresa.ulica,
    postalCode: adresa.psc,
    addressLocality: adresa.mesto,
    addressCountry: 'SK',
  },
  ...(adresa.suradnice && { geo: { '@type': 'GeoCoordinates', latitude: adresa.suradnice.sirka, longitude: adresa.suradnice.dlzka } }),
  hasMap: firma.google.profil,
  openingHoursSpecification: DNI_OD_PONDELKA.flatMap((den) => {
    const hodiny = tyzdenneHodiny[den];
    return hodiny
      ? [{ '@type': 'OpeningHoursSpecification', dayOfWeek: `https://schema.org/${DNI[den]}`, opens: hodiny.od.padStart(5, '0'), closes: hodiny.do.padStart(5, '0') }]
      : [];
  }),
  sameAs: [firma.odkazy.facebook, firma.odkazy.instagram],
  foundingDate: firma.udajeFirmy.vznik,
  taxID: firma.udajeFirmy.dic,
  vatID: firma.udajeFirmy.icDph,
};

/** Názov webu – Google ho ukazuje nad titulkom. Patrí len na úvodnú stránku. */
export const udajeWebu = {
  '@type': 'WebSite',
  '@id': celaAdresa('#web'),
  name: firma.nazov,
  alternateName: firma.znacka,
  url: celaAdresa(''),
  inLanguage: 'sk',
  publisher: FIRMA,
};

/** Cesta „Úvod / Katalógy“, ktorá je na stránke vidieť nad nadpisom. */
export const udajeCesty = (nazov: string, adresaStranky: URL | string) => ({
  '@type': 'BreadcrumbList',
  itemListElement: [
    { '@type': 'ListItem', position: 1, name: 'Úvod', item: celaAdresa('') },
    { '@type': 'ListItem', position: 2, name: nazov, item: String(adresaStranky) },
  ],
});

interface Dvere {
  nazov: string;
  znacka: string;
  popis: string;
  /** Stránka, na ktorej tieto dvere sú, napr. 'skladom/?dvere=kavala'. */
  ciel: string;
  /** Obrázok od koreňa webu ('/abcdvere-web/_astro/…'). */
  obrazok?: string;
  /** Ceny s DPH všetkých ponúk. */
  ceny: number[];
  skladom: boolean;
}

/** Dvere s cenou: najnižšia a najvyššia cena, obe s DPH. */
export const udajeDveri = ({ nazov, znacka, popis, ciel, obrazok, ceny, skladom }: Dvere) => ({
  '@type': 'Product',
  name: nazov,
  description: popis,
  ...(obrazok && { image: new URL(obrazok, import.meta.env.SITE).href }),
  brand: { '@type': 'Brand', name: znacka },
  offers: {
    '@type': 'AggregateOffer',
    url: celaAdresa(ciel),
    priceCurrency: 'EUR',
    lowPrice: Math.min(...ceny),
    highPrice: Math.max(...ceny),
    offerCount: ceny.length,
    itemCondition: 'https://schema.org/NewCondition',
    ...(skladom && { availability: 'https://schema.org/InStock' }),
    seller: FIRMA,
  },
});

/** Text do značky <script type="application/ld+json">. */
export const doStranky = (...udaje: object[]) =>
  JSON.stringify({ '@context': 'https://schema.org', '@graph': udaje }).replace(/</g, '\\u003c');
