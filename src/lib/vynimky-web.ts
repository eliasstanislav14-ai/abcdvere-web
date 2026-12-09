/**
 * NAČÍTANIE VÝNIMIEK V PREHLIADAČI (kapitola 6.8)
 *
 * Stránka sa najprv ukáže s bežnými hodinami. Potom si web stiahne Google
 * tabuľku majiteľa (adresa je v <body data-vynimky>) a výnimky doplní.
 * Ak tabuľka nepríde do 3 sekúnd, nedá sa prečítať alebo je prázdna, ostanú
 * bežné hodiny a sviatky – žiadna chyba, žiadne prázdne miesto.
 *
 * Tabuľka sa na stránke sťahuje len raz, aj keď ju potrebuje viac častí
 * (hlavička, kontakt, pätička, pás s oznamom).
 */
import { citajVynimky, type Vynimka } from './vynimky';

const NAJDLHSIE_CAKANIE_MS = 3000;

let nacitanie: Promise<Vynimka[]> | null = null;

export function vynimkyZTabulky(): Promise<Vynimka[]> {
  if (nacitanie) return nacitanie;
  const adresa = document.body.dataset.vynimky ?? '';
  if (!adresa) return (nacitanie = Promise.resolve([]));

  nacitanie = (async () => {
    const prerusenie = new AbortController();
    const casovac = window.setTimeout(() => prerusenie.abort(), NAJDLHSIE_CAKANIE_MS);
    try {
      const odpoved = await fetch(adresa, { signal: prerusenie.signal, credentials: 'omit' });
      if (!odpoved.ok) return [];
      return citajVynimky(await odpoved.text());
    } catch {
      return [];
    } finally {
      window.clearTimeout(casovac);
    }
  })();
  return nacitanie;
}
