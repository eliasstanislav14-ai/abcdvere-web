/**
 * ÚLOŽISKO SÚBOROV – nahrávanie katalógov a letákov a ich ukazovanie v správe.
 *
 * Veľké PDF ide po kusoch (protokol TUS, ktorý používa Supabase). Keď vypadne internet,
 * pokračuje sa tam, kde nahrávanie skončilo. Úložisko je zamknuté, číta z neho len správca
 * a zostavenie webu (supabase/migrations/20261214190000_katalogy.sql).
 */
import { ChybaZazemia, poziadaj, pripojenie } from '../lib/zazemie';
import { sPrihlasenim } from './prihlasenie';

const KOS = 'katalogy';
/** Supabase prijíma kusy presne po 6 MB, len posledný smie byť menší. */
const KUS = 6 * 1048576;
/** Ako dlho sa čaká, keď sa nehýbe nič. */
const BEZ_POHYBU_MS = 45_000;
/** Pauzy medzi pokusmi po výpadku; potom sa nahrávanie zastaví a čaká na človeka alebo na internet. */
const PAUZY_MS = [1000, 3000, 6000];

interface Odpoved {
  stav: number;
  hlavicka: (nazov: string) => string | null;
}
interface Poziadavka {
  hlavicky?: Record<string, string>;
  telo?: Blob | ArrayBuffer;
  signal?: AbortSignal;
  priebeh?: (bajty: number) => void;
}

/** Jedna požiadavka. Cez XMLHttpRequest, lebo len ten vie povedať, koľko už odišlo. */
function odosli(metoda: string, cesta: string, pristup: string, { hlavicky = {}, telo, signal, priebeh }: Poziadavka): Promise<Odpoved> {
  const spojenie = pripojenie()!;
  return new Promise((hotovo, chyba) => {
    const x = new XMLHttpRequest();
    let casovac = 0;
    const pohyb = () => {
      window.clearTimeout(casovac);
      casovac = window.setTimeout(() => x.abort(), BEZ_POHYBU_MS);
    };
    const zrus = () => x.abort();
    x.open(metoda, `${spojenie.adresa}/storage/v1/${cesta}`);
    for (const [nazov, hodnota] of Object.entries({ apikey: spojenie.kluc, authorization: `Bearer ${pristup}`, ...hlavicky })) x.setRequestHeader(nazov, hodnota);
    x.upload.onprogress = (udalost) => {
      pohyb();
      priebeh?.(udalost.loaded);
    };
    x.onloadend = () => {
      window.clearTimeout(casovac);
      signal?.removeEventListener('abort', zrus);
      if (signal?.aborted) return chyba(new DOMException('Zrušené', 'AbortError'));
      if (x.status === 0) return chyba(new ChybaZazemia(0));
      if (x.status < 300) return hotovo({ stav: x.status, hlavicka: (nazov) => x.getResponseHeader(nazov) });
      // Úložisko posiela skutočný dôvod vo vnútri odpovede. Vypršané prihlásenie treba rozoznať, dá sa obnoviť.
      let vnutri: { statusCode?: string; message?: string } = {};
      try {
        vnutri = JSON.parse(x.responseText) as typeof vnutri;
      } catch {
        vnutri = { message: x.responseText };
      }
      const vyprsane = x.status === 401 || (x.status < 500 && /jwt|"?exp"? claim/i.test(vnutri.message ?? ''));
      chyba(new ChybaZazemia(vyprsane ? 401 : Number(vnutri.statusCode) || x.status, vnutri.message));
    };
    if (signal?.aborted) return chyba(new DOMException('Zrušené', 'AbortError'));
    signal?.addEventListener('abort', zrus);
    pohyb();
    x.send(telo ?? null);
  });
}

const posli = (metoda: string, cesta: string, p: Poziadavka = {}) => sPrihlasenim((pristup) => odosli(metoda, cesta, pristup, p));
const stavChyby = (chyba: unknown) => (chyba instanceof ChybaZazemia ? chyba.stav : -1);
const adresa = (cesta: string) => cesta.split('/').map(encodeURIComponent).join('/');

/** Malý súbor (obálka, leták) naraz. */
export async function nahrajObrazok(cesta: string, obrazok: Blob, signal?: AbortSignal): Promise<void> {
  try {
    await posli('POST', `object/${KOS}/${adresa(cesta)}`, { hlavicky: { 'content-type': 'image/jpeg' }, telo: obrazok, signal });
  } catch (chyba) {
    // Názov je náhodný: keď už existuje, prišiel pri predošlom pokuse a stratila sa len odpoveď.
    if (stavChyby(chyba) !== 409) throw chyba;
  }
}

/** Veľké PDF po kusoch. `pokracuj` sa dá volať znova, ide ďalej od posledného prijatého kusu. */
export class Nahravanie {
  #subor: Blob;
  #cesta: string;
  #nahravka = '';
  #prislo = 0;

  constructor(cesta: string, subor: Blob) {
    this.#cesta = cesta;
    this.#subor = subor;
  }

  async pokracuj(naPriebeh: (bajty: number) => void, signal: AbortSignal): Promise<void> {
    for (let pokus = 0; ; pokus++) {
      const predtym = this.#prislo;
      try {
        return await this.#kusy(naPriebeh, signal);
      } catch (chyba) {
        // Výpadok internetu alebo služby sa skúsi prekonať, všetko ostatné je konečné.
        const docasna = stavChyby(chyba) === 0 || stavChyby(chyba) >= 500 || stavChyby(chyba) === 409;
        if (!docasna) throw chyba;
        if (this.#prislo > predtym) pokus = 0;
        const pauza = PAUZY_MS[pokus];
        if (pauza === undefined) throw chyba;
        await new Promise((dalej) => window.setTimeout(dalej, pauza));
        if (signal.aborted) throw new DOMException('Zrušené', 'AbortError');
      }
    }
  }

  async #kusy(naPriebeh: (bajty: number) => void, signal: AbortSignal) {
    const TUS = { 'tus-resumable': '1.0.0' };
    const { size } = this.#subor;
    if (this.#nahravka) {
      // Koľko naozaj prišlo, vie len úložisko. Po dni nahrávka prepadne a začne sa odznova.
      try {
        this.#prislo = Number((await posli('HEAD', this.#nahravka, { hlavicky: TUS, signal })).hlavicka('upload-offset')) || 0;
      } catch (chyba) {
        if (![404, 410].includes(stavChyby(chyba))) throw chyba;
        this.#nahravka = '';
      }
    }
    if (!this.#nahravka) {
      this.#prislo = 0;
      const udaje = { bucketName: KOS, objectName: this.#cesta, contentType: 'application/pdf', cacheControl: '3600' };
      const hlavicky = { ...TUS, 'upload-length': String(size), 'upload-metadata': Object.entries(udaje).map(([k, v]) => `${k} ${btoa(v)}`).join(',') };
      let odpoved: Odpoved;
      try {
        odpoved = await posli('POST', 'upload/resumable', { hlavicky, signal });
      } catch (chyba) {
        // Náhodný názov už existuje len vtedy, keď sa súbor nahral celý a stratila sa posledná odpoveď.
        if (stavChyby(chyba) === 409) return naPriebeh(size);
        throw chyba;
      }
      this.#nahravka = `upload/resumable/${(odpoved.hlavicka('location') ?? '').split('/').at(-1)!}`;
    }
    while (this.#prislo < size) {
      const od = this.#prislo;
      naPriebeh(od);
      const odpoved = await posli('PATCH', this.#nahravka, {
        hlavicky: { ...TUS, 'content-type': 'application/offset+octet-stream', 'upload-offset': String(od) },
        // Kus sa najprv načíta do pamäte: výrez zo súboru nevedia všetky prehliadače poslať správne.
        telo: await this.#subor.slice(od, od + KUS).arrayBuffer(),
        signal,
        priebeh: (bajty) => naPriebeh(Math.min(od + bajty, size)),
      });
      this.#prislo = Number(odpoved.hlavicka('upload-offset')) || Math.min(od + KUS, size);
    }
    naPriebeh(size);
  }
}

const otvorene = new Map<string, Promise<string>>();

/** Adresa obrázka z úložiska, ktorá platí, kým je správa otvorená. */
export function obrazokZUloziska(cesta: string): Promise<string> {
  let obrazok = otvorene.get(cesta);
  if (!obrazok) {
    obrazok = sPrihlasenim(async (pristup) => {
      const spojenie = pripojenie()!;
      const odpoved = await fetch(`${spojenie.adresa}/storage/v1/object/authenticated/${KOS}/${adresa(cesta)}`, {
        headers: { apikey: spojenie.kluc, authorization: `Bearer ${pristup}` },
        credentials: 'omit',
      });
      if (!odpoved.ok) throw new ChybaZazemia(/jwt|"?exp"? claim/i.test(await odpoved.text()) ? 401 : odpoved.status);
      return URL.createObjectURL(await odpoved.blob());
    });
    otvorene.set(cesta, obrazok);
    // Po výpadku sa má dať skúsiť znova.
    obrazok.catch(() => otvorene.delete(cesta));
  }
  return obrazok;
}

/** Práve nahratý obrázok netreba sťahovať späť. */
export const zapamatajObrazok = (cesta: string, obrazok: string) => void otvorene.set(cesta, Promise.resolve(obrazok));

/** Zmaže staré vydania, ktoré už databáza označila za nepotrebné. Keď sa to nepodarí, skúsi sa to nabudúce. */
export async function uprac(zbytocne: string[]): Promise<void> {
  if (zbytocne.length === 0) return;
  await sPrihlasenim((pristup) => poziadaj(`/storage/v1/object/${KOS}`, { metoda: 'DELETE', telo: { prefixes: zbytocne }, prihlasenie: pristup })).catch(() => null);
}
