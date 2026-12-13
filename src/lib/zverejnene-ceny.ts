/**
 * ZVEREJNENÉ CENY – úpravy majiteľa z databázy, načítané pri zostavení webu.
 *
 * Keď databáza neodpovie, zostavenie sa zastaví a na internete ostane starý web. Nikdy sa nesmú
 * potichu vrátiť pôvodné ceny. Používa sa len pri zostavení (nie v prehliadači).
 */
import { jeZazemie, skusobneCeny, zazemie } from './nastavenia';
import type { Upravy } from './upravy';

export interface ZverejneneCeny {
  /** Číslo zverejnenia, 0 = majiteľ ešte nič nezmenil. */
  cislo: number;
  kedy: string | null;
  upravy: Upravy;
}

const POKUSY = 5;
const PAUZA_MS = 5000;

async function nacitaj(): Promise<ZverejneneCeny> {
  const odpoved = await fetch(`${zazemie.adresa.replace(/\/$/, '')}/rest/v1/rpc/verejne_ceny`, {
    method: 'POST',
    headers: { apikey: zazemie.verejnyKluc, 'Content-Type': 'application/json' },
    body: '{}',
    signal: AbortSignal.timeout(20_000),
  });
  if (!odpoved.ok) throw new Error(`databáza odpovedala ${odpoved.status}`);
  const { vysledok, cislo, kedy, upravy } = (await odpoved.json()) as ZverejneneCeny & { vysledok?: string };
  if (vysledok !== 'ok' || !Number.isInteger(cislo) || typeof upravy !== 'object' || upravy === null) throw new Error('nečakaná odpoveď databázy');
  return { cislo, kedy, upravy };
}

async function nacitajSpolahlivo(): Promise<ZverejneneCeny> {
  for (let pokus = 1; ; pokus++) {
    try {
      return await nacitaj();
    } catch (chyba) {
      const preco = chyba instanceof Error ? chyba.message : String(chyba);
      if (pokus === POKUSY) throw new Error(`Zverejnené ceny sa nepodarilo načítať (${preco}). Web sa nezostaví, na internete ostáva doterajší.`);
      console.log(`Ceny z databázy, pokus ${pokus} z ${POKUSY}: ${preco}`);
      await new Promise((hotovo) => setTimeout(hotovo, PAUZA_MS));
    }
  }
}

export const zverejneneCeny: ZverejneneCeny = skusobneCeny ?? (jeZazemie ? await nacitajSpolahlivo() : { cislo: 0, kedy: null, upravy: {} });
