/**
 * NAČÍTANIE HODÍN A VÝNIMIEK V PREHLIADAČI (kapitola 6.8)
 *
 * Stránka sa najprv ukáže s hodinami, s ktorými bola zostavená (src/data/firma.ts).
 * Potom si ich overí v zázemí, kde ich majiteľ mení v správe webu. Ak odpoveď
 * nepríde do 3 sekúnd alebo nedáva zmysel, ostanú zostavené hodiny a sviatky –
 * žiadna chyba, žiadne prázdne miesto.
 *
 * Na stránke sa sťahujú len raz, aj keď ich potrebuje viac častí.
 */
import { NAZOV_DNA, zoskupHodiny, type TyzdenneHodiny } from './otvorene';
import { citajHodiny, citajVynimky, type Vynimka } from './vynimky';
import { pripojenie, zavolaj } from './zazemie';

const NAJDLHSIE_CAKANIE_MS = 3000;

export interface HodinyZoZazemia {
  /** Bežné hodiny; null = zázemie ich nedalo, platia tie zostavené v stránke. */
  hodiny: TyzdenneHodiny | null;
  vynimky: Vynimka[];
}

let nacitanie: Promise<HodinyZoZazemia> | null = null;

export function hodinyZoZazemia(): Promise<HodinyZoZazemia> {
  nacitanie ??= (async () => {
    if (!pripojenie()) return { hodiny: null, vynimky: [] };
    try {
      const udaje = await zavolaj<{ hodiny?: unknown; vynimky?: unknown } | null>('verejne_hodiny', undefined, { cakat: NAJDLHSIE_CAKANIE_MS });
      return { hodiny: citajHodiny(udaje?.hodiny), vynimky: citajVynimky(udaje?.vynimky) };
    } catch {
      return { hodiny: null, vynimky: [] };
    }
  })();
  return nacitanie;
}

/** Riadky otváracích hodín: „Utorok – piatok“, „9:00 – 15:00“. */
export const riadkyHodin = (hodiny: TyzdenneHodiny) =>
  zoskupHodiny(hodiny).map((skupina) => ({
    dni: skupina.od === skupina.po ? NAZOV_DNA[skupina.od] : `${NAZOV_DNA[skupina.od]} – ${NAZOV_DNA[skupina.po].toLowerCase()}`,
    cas: skupina.hodiny ? `${skupina.hodiny.od} – ${skupina.hodiny.do}` : 'zatvorené',
    otvorene: skupina.hodiny !== null,
  }));

/**
 * Prepíše zoznamy hodín v stránke (<dl data-hodiny-zoznam>), ak sa v správe zmenili.
 * `data-hodiny-zoznam="otvorene"` ukazuje len dni, keď je otvorené.
 */
export async function obnovZoznamyHodin(): Promise<void> {
  const { hodiny } = await hodinyZoZazemia();
  if (!hodiny) return;
  for (const zoznam of document.querySelectorAll<HTMLElement>('[data-hodiny-zoznam]')) {
    const vzor = zoznam.firstElementChild;
    if (!vzor) continue;
    const riadky = riadkyHodin(hodiny).filter((r) => r.otvorene || zoznam.dataset.hodinyZoznam !== 'otvorene');
    zoznam.replaceChildren(
      ...riadky.map((r) => {
        // Kópia existujúceho riadka, aby sedel vzhľad danej časti stránky.
        const riadok = vzor.cloneNode(true) as HTMLElement;
        riadok.querySelector('dt')!.textContent = r.dni;
        riadok.querySelector('dd')!.textContent = r.cas;
        return riadok;
      }),
    );
  }
}
