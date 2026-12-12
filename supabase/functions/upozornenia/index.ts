/**
 * ODOSIELANIE UPOZORNENÍ NA TELEFÓN (Supabase Edge Function „upozornenia“)
 *
 * Databáza sa sem ozve po každej novej rezervácii alebo dopyte
 * (supabase/migrations/20261212220000_upozornenia.sql). Funkcia si z nej prevezme čakajúce
 * správy, každú zašifruje pre konkrétny telefón a odovzdá službe, ktorá ju doručí
 * (Google, Apple, Mozilla, Microsoft). Tá vidí len zašifrovaný text.
 *
 * Nečíta nič z toho, čo jej volajúci pošle, a nič mu neprezradí – preto jej netreba heslo
 * a „Verify JWT“ je vypnuté. Kľúče odosielateľa si vyrobí pri prvom spustení a uloží do databázy.
 *
 * Do Supabase sa vkladá celá ako jeden súbor, preto nemá žiadne knižnice.
 * Normy: RFC 8291 (šifrovanie), RFC 8188 (obal), RFC 8292 (preukázanie odosielateľa).
 * Skúška: npm run skuska-upozorneni
 */

declare const Deno: {
  env: { get(nazov: string): string | undefined };
  serve(obsluha: (poziadavka: Request) => Response | Promise<Response>): unknown;
};

type Bajty = Uint8Array<ArrayBuffer>;

interface Telefon {
  id: string;
  adresa: string;
  kluc: string;
  tajomstvo: string;
}

interface Sprava {
  id: string;
  nadpis: string;
  text: string;
  odkaz: string;
  kedy: string;
  telefony: Telefon[];
}

interface Davka {
  kluc: string | null;
  sukromny: JsonWebKey;
  spravy: Sprava[];
}

/** Kto upozornenia posiela – doručovacia služba to chce vedieť pre prípad ťažkostí. */
const ODOSIELATEL = 'https://eliasstanislav14-ai.github.io/abcdvere-web/';
/** Ako dlho má služba čakať na vypnutý telefón. Staršie upozornenie už nepomôže. */
const PLATNOST_S = 12 * 3600;
/** Pauzy pred ďalším pokusom, keď služba práve neodpovedá. */
const PAUZY_MS = [1000, 4000];

// --- Drobnosti ---------------------------------------------------------------------------

const bajty = (text: string): Bajty => new TextEncoder().encode(text);

function spoj(...casti: Bajty[]): Bajty {
  const vysledok = new Uint8Array(casti.reduce((spolu, c) => spolu + c.length, 0));
  let kde = 0;
  for (const c of casti) {
    vysledok.set(c, kde);
    kde += c.length;
  }
  return vysledok;
}

const doBase64 = (b: Bajty) => btoa(String.fromCharCode(...b)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const zBase64 = (t: string): Bajty => Uint8Array.from(atob(t.replaceAll('-', '+').replaceAll('_', '/')), (z) => z.charCodeAt(0));

// --- Šifrovanie ---------------------------------------------------------------------------

const ECDH = { name: 'ECDH', namedCurve: 'P-256' };
const ECDSA = { name: 'ECDSA', namedCurve: 'P-256' };

async function odvod(sol: Bajty, zaklad: Bajty, ucel: Bajty, dlzka: number): Promise<Bajty> {
  const kluc = await crypto.subtle.importKey('raw', zaklad, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: sol, info: ucel }, kluc, dlzka * 8));
}

/** Zašifruje text tak, že ho prečíta len daný telefón. Kľúče a soľ sa zadávajú len v skúške. */
export async function zasifruj(
  text: string,
  telefon: { kluc: string; tajomstvo: string },
  sol: Bajty = crypto.getRandomValues(new Uint8Array(16)),
  jednorazove?: CryptoKeyPair,
): Promise<Bajty> {
  const moje = jednorazove ?? ((await crypto.subtle.generateKey(ECDH, true, ['deriveBits'])) as CryptoKeyPair);
  const mojVerejny = new Uint8Array(await crypto.subtle.exportKey('raw', moje.publicKey));
  const klucTelefonu = zBase64(telefon.kluc);
  const verejnyTelefonu = await crypto.subtle.importKey('raw', klucTelefonu, ECDH, false, []);
  const spolocne = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: verejnyTelefonu }, moje.privateKey, 256));

  const zaklad = await odvod(zBase64(telefon.tajomstvo), spolocne, spoj(bajty('WebPush: info\0'), klucTelefonu, mojVerejny), 32);
  const sifrovaci = await crypto.subtle.importKey('raw', await odvod(sol, zaklad, bajty('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['encrypt']);
  const pociatok = await odvod(sol, zaklad, bajty('Content-Encoding: nonce\0'), 12);
  // Bajt 2 na konci znamená „toto je posledný kus“.
  const obsah = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: pociatok }, sifrovaci, spoj(bajty(text), new Uint8Array([2])));
  // Hlavička: soľ, veľkosť kusa 4096, dĺžka a hodnota jednorazového kľúča.
  return spoj(sol, new Uint8Array([0, 0, 16, 0, mojVerejny.length]), mojVerejny, new Uint8Array(obsah));
}

/** Podpísané potvrdenie, že správu posielame my (platí pre jednu doručovaciu službu). */
async function preukaz(sluzba: string, verejny: string, sukromny: JsonWebKey): Promise<string> {
  const { kty, crv, x, y, d } = sukromny;
  const kluc = await crypto.subtle.importKey('jwk', { kty, crv, x, y, d }, ECDSA, false, ['sign']);
  const cast = (o: unknown) => doBase64(bajty(JSON.stringify(o)));
  const telo = `${cast({ typ: 'JWT', alg: 'ES256' })}.${cast({ aud: sluzba, exp: Math.floor(Date.now() / 1000) + PLATNOST_S, sub: ODOSIELATEL })}`;
  const podpis = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, kluc, bajty(telo));
  return `vapid t=${telo}.${doBase64(new Uint8Array(podpis))}, k=${verejny}`;
}

// --- Databáza -----------------------------------------------------------------------------

/** Tajný kľúč, ktorý dáva funkcii samo Supabase (nový zápis, inak starší). */
function tajnyKluc(): string {
  const nove = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}') as Record<string, string>;
  const kluc = nove.default ?? Object.values(nove)[0] ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!kluc) throw new Error('Chýba kľúč k databáze');
  return kluc;
}

async function databaza<T>(funkcia: string, p?: unknown): Promise<T> {
  const kluc = tajnyKluc();
  const odpoved = await fetch(`${Deno.env.get('SUPABASE_URL')}/rest/v1/rpc/${funkcia}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: kluc,
      // Starší druh kľúča sa musí preukázať aj takto, nový druh by tu prekážal.
      ...(kluc.startsWith('eyJ') ? { Authorization: `Bearer ${kluc}` } : {}),
    },
    body: JSON.stringify(p === undefined ? {} : { p }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!odpoved.ok) throw new Error(`Databáza odpovedala ${odpoved.status} na ${funkcia}`);
  return (await odpoved.json()) as T;
}

async function vyrobKluce() {
  const par = (await crypto.subtle.generateKey(ECDSA, true, ['sign', 'verify'])) as CryptoKeyPair;
  const { kty, crv, x, y, d } = await crypto.subtle.exportKey('jwk', par.privateKey);
  const verejny = doBase64(new Uint8Array(await crypto.subtle.exportKey('raw', par.publicKey)));
  // Keby to naraz robili dvaja, databáza si nechá kľúče od prvého.
  await databaza('upozornenia_uloz_kluce', { verejny, sukromny: { kty, crv, x, y, d } });
}

// --- Odoslanie ----------------------------------------------------------------------------

type Vysledok = 'dorucene' | 'neplatne' | 'chyba';

async function posli(sprava: Sprava, telefon: Telefon, hlavicka: string): Promise<Vysledok> {
  const { id, nadpis, text, odkaz, kedy } = sprava;
  const telo = await zasifruj(JSON.stringify({ id, nadpis, text, odkaz, kedy }), telefon);
  for (let pokus = 0; ; pokus++) {
    let stav = 0;
    try {
      const odpoved = await fetch(telefon.adresa, {
        method: 'POST',
        headers: {
          Authorization: hlavicka,
          'Content-Encoding': 'aes128gcm',
          'Content-Type': 'application/octet-stream',
          TTL: String(PLATNOST_S),
          Urgency: 'high',
        },
        body: telo,
        redirect: 'manual',
        signal: AbortSignal.timeout(10_000),
      });
      stav = odpoved.status;
      await odpoved.body?.cancel();
    } catch {
      // Služba neodpovedá – o chvíľu to skúsime znova.
    }
    if (stav >= 200 && stav < 300) return 'dorucene';
    // Telefón si upozornenia vypol alebo odinštaloval prehliadač.
    if (stav === 404 || stav === 410) return 'neplatne';
    const skusitZnova = stav === 0 || stav === 429 || stav >= 500;
    const pauza = PAUZY_MS[pokus];
    if (!skusitZnova || pauza === undefined) {
      console.error(`Upozornenie sa nepodarilo odovzdať službe ${new URL(telefon.adresa).host}: ${stav || 'neodpovedá'}`);
      return 'chyba';
    }
    await new Promise((hotovo) => setTimeout(hotovo, pauza));
  }
}

/** Odošle všetko, čo čaká. */
export async function odosliCakajuce(): Promise<void> {
  let davka = await databaza<Davka>('upozornenia_prevezmi');
  if (!davka.kluc) {
    await vyrobKluce();
    davka = await databaza<Davka>('upozornenia_prevezmi');
  }
  const { kluc, sukromny, spravy } = davka;
  if (!kluc) throw new Error('Kľúče sa nepodarilo uložiť');
  if (!spravy.length) return;

  const preukazy = new Map<string, Promise<string>>();
  const preukazPre = (adresa: string) => {
    const sluzba = new URL(adresa).origin;
    if (!preukazy.has(sluzba)) preukazy.set(sluzba, preukaz(sluzba, kluc, sukromny));
    return preukazy.get(sluzba)!;
  };

  const neplatne = new Set<string>();
  const odoslane: string[] = [];
  await Promise.all(
    spravy.map(async (sprava) => {
      const vysledky = await Promise.all(
        sprava.telefony.map(async (telefon): Promise<Vysledok> => {
          // Jeden pokazený telefón nesmie zastaviť ostatné.
          const vysledok = await preukazPre(telefon.adresa)
            .then((hlavicka) => posli(sprava, telefon, hlavicka))
            .catch((chyba: unknown) => {
              console.error('Upozornenie sa nepodarilo pripraviť:', chyba);
              return 'chyba' as const;
            });
          if (vysledok === 'neplatne') neplatne.add(telefon.id);
          return vysledok;
        }),
      );
      // Znova sa skúsi len správa, ktorá nedošla nikam – inak by niekomu prišla dvakrát.
      if (vysledky.includes('dorucene') || !vysledky.includes('chyba')) odoslane.push(sprava.id);
    }),
  );
  await databaza('upozornenia_hotovo', { odoslane, neplatne: [...neplatne] });
}

Deno.serve(async () => {
  try {
    await odosliCakajuce();
    return Response.json({ stav: 'ok' });
  } catch (chyba) {
    console.error(chyba);
    return Response.json({ stav: 'chyba' }, { status: 500 });
  }
});
