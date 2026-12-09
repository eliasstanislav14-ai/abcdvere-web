/**
 * REZERVAČNÝ KALENDÁR – vloženie do stránky (ZADANIE.md, kapitola 6.1)
 *
 * Stránka pozná len funkciu `vlozKalendar`. Ktorá služba kalendár dodá, sa
 * určí podľa odkazu v src/data/firma.ts (odkazy.rezervaciaUrl):
 *   • Cal.com (cal.com, cal.eu) – vložený kalendár so žltou farbou značky,
 *   • iná služba – jej stránka v okne (iframe).
 * Výmena poskytovateľa = nový záznam v zozname POSKYTOVATELIA, stránka sa nemení.
 *
 * Spúšťa sa len v prehliadači a až po akcii návštevníka (kvôli rýchlosti a súkromiu).
 */

export interface MoznostiKalendara {
  /** Farba značky, napr. '#FDCC03'. */
  farba: string;
  /** Popis okna pre čítačky. */
  nazov: string;
}

interface Poskytovatel {
  pozna: (odkaz: URL) => boolean;
  /** Vloží kalendár do prvku; sľub sa splní, keď je kalendár pripravený. */
  vloz: (miesto: HTMLElement, odkaz: URL, moznosti: MoznostiKalendara) => Promise<void>;
}

/** Najdlhšie čakanie na kalendár, potom sa ukáže náhradná správa s odkazom. */
const NAJDLHSIE_CAKANIE_MS = 20_000;

type CalFunkcia = ((...argumenty: unknown[]) => void) & {
  q?: unknown[][];
  ns?: Record<string, CalFunkcia>;
  loaded?: boolean;
};

/**
 * Oficiálny úvodný úryvok Cal.com prepísaný čitateľne: kým sa skript Cal.com
 * nenačíta, príkazy sa ukladajú do frontu a skript ich potom vykoná.
 */
function frontCal(adresaSkriptu: string, priChybe: () => void): CalFunkcia {
  const okno = window as unknown as { Cal?: CalFunkcia };
  if (okno.Cal) return okno.Cal;
  const zarad = (api: CalFunkcia, argumenty: unknown[]) => api.q!.push(argumenty);
  const cal: CalFunkcia = (...argumenty: unknown[]) => {
    if (!cal.loaded) {
      cal.ns = {};
      cal.q = cal.q ?? [];
      const skript = document.createElement('script');
      skript.src = adresaSkriptu;
      skript.onerror = priChybe;
      document.head.appendChild(skript);
      cal.loaded = true;
    }
    if (argumenty[0] === 'init') {
      const api: CalFunkcia = (...a: unknown[]) => zarad(api, a);
      api.q = [];
      const menny = argumenty[1];
      if (typeof menny === 'string') {
        cal.ns![menny] = cal.ns![menny] ?? api;
        zarad(cal.ns![menny]!, argumenty);
        zarad(cal, ['initNamespace', menny]);
      } else zarad(cal, argumenty);
      return;
    }
    zarad(cal, argumenty);
  };
  okno.Cal = cal;
  return cal;
}

const calcom: Poskytovatel = {
  pozna: (odkaz) => /(^|\.)cal\.(com|eu)$/.test(odkaz.hostname),
  vloz: (miesto, odkaz, moznosti) =>
    new Promise((hotovo, chyba) => {
      const domena = odkaz.hostname.endsWith('cal.eu') ? 'cal.eu' : 'cal.com';
      const cal = frontCal(`https://app.${domena}/embed/embed.js`, () => chyba(new Error('skript Cal.com sa nenačítal')));
      const menny = 'navsteva';
      cal('init', menny, { origin: `https://app.${domena}` });
      const api = cal.ns![menny]!;
      api('inline', {
        elementOrSelector: miesto,
        calLink: `${odkaz.pathname.replace(/^\/+|\/+$/g, '')}${odkaz.search}`,
        config: { layout: 'month_view', theme: 'light' },
      });
      api('ui', {
        theme: 'light',
        layout: 'month_view',
        hideEventTypeDetails: false,
        cssVarsPerTheme: { light: { 'cal-brand': moznosti.farba, 'cal-brand-text': '#000000' } },
      });
      api('on', { action: 'linkReady', callback: () => hotovo() });
      api('on', { action: 'linkFailed', callback: () => chyba(new Error('Cal.com odkaz nenašiel')) });
    }),
};

/** Iná služba: jej rezervačná stránka v okne. */
const okno: Poskytovatel = {
  pozna: () => true,
  vloz: (miesto, odkaz, moznosti) =>
    new Promise((hotovo) => {
      const ramec = document.createElement('iframe');
      ramec.src = odkaz.href;
      ramec.title = moznosti.nazov;
      ramec.className = 'kalendar__okno';
      ramec.addEventListener('load', () => hotovo(), { once: true });
      miesto.replaceChildren(ramec);
    }),
};

const POSKYTOVATELIA: Poskytovatel[] = [calcom, okno];

export function vlozKalendar(miesto: HTMLElement, adresa: string, moznosti: MoznostiKalendara): Promise<void> {
  let odkaz: URL;
  try {
    odkaz = new URL(adresa);
  } catch {
    return Promise.reject(new Error('neplatný odkaz na rezerváciu'));
  }
  const poskytovatel = POSKYTOVATELIA.find((p) => p.pozna(odkaz))!;
  return Promise.race([
    poskytovatel.vloz(miesto, odkaz, moznosti),
    new Promise<void>((_, chyba) => window.setTimeout(() => chyba(new Error('kalendár sa nenačítal včas')), NAJDLHSIE_CAKANIE_MS)),
  ]);
}
