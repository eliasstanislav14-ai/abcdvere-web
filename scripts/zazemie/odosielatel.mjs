/**
 * ODOSIELATEĽ UPOZORNENÍ V POČÍTAČI – spustí tú istú funkciu, aká beží v Supabase
 * (supabase/functions/upozornenia/index.ts), nad skúšobným zázemím. Namiesto Googlu či Applu
 * zásielky prijme skúška: na internet nič neodíde.
 */
import { createDecipheriv, createECDH, hkdfSync, randomBytes } from 'node:crypto';
import { TAJNY_KLUC } from './server.mjs';

const SLUZBY = /^https:\/\/([a-z0-9-]+\.)+(google\.com|googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com|push\.apple\.com)\//;

/** Vymyslený telefón: to, čo správa pošle databáze, a súkromný kľúč, ktorý má len on. */
export function vymyslenyTelefon(adresa = `https://fcm.googleapis.com/fcm/send/skuska-${randomBytes(6).toString('hex')}:APA91b`) {
  const ecdh = createECDH('prime256v1');
  ecdh.generateKeys();
  return { adresa, kluc: ecdh.getPublicKey('base64url'), tajomstvo: randomBytes(16).toString('base64url'), sukromny: ecdh.getPrivateKey('base64url') };
}

/** Prečíta zásielku ako telefón. Napísané samostatne cez knižnicu Node, nie kódom, ktorý sa skúša. */
export function desifruj(telo, { kluc, tajomstvo, sukromny }) {
  const zasielka = Buffer.from(telo);
  const sol = zasielka.subarray(0, 16);
  const dlzka = zasielka.readUInt8(20);
  const verejnyOdosielatela = zasielka.subarray(21, 21 + dlzka);
  const obsah = zasielka.subarray(21 + dlzka);
  const ecdh = createECDH('prime256v1');
  ecdh.setPrivateKey(sukromny, 'base64url');
  const ucel = Buffer.concat([Buffer.from('WebPush: info\0'), Buffer.from(kluc, 'base64url'), verejnyOdosielatela]);
  const zaklad = Buffer.from(hkdfSync('sha256', ecdh.computeSecret(verejnyOdosielatela), Buffer.from(tajomstvo, 'base64url'), ucel, 32));
  const odvod = (nazov, n) => Buffer.from(hkdfSync('sha256', zaklad, sol, Buffer.from(`Content-Encoding: ${nazov}\0`), n));
  const sifra = createDecipheriv('aes-128-gcm', odvod('aes128gcm', 16), odvod('nonce', 12));
  sifra.setAuthTag(obsah.subarray(-16));
  const text = Buffer.concat([sifra.update(obsah.subarray(0, -16)), sifra.final()]);
  if (text.at(-1) !== 2) throw new Error('chýba značka posledného kusa');
  return text.subarray(0, -1).toString('utf8');
}

/** Spustí funkciu. `odpoved` hovorí, čo odpovie doručovacia služba; zásielky sa zbierajú do `zasielky`. */
export async function spustOdosielatela(adresaZazemia, prostredie = {}) {
  const premenne = { SUPABASE_URL: adresaZazemia, SUPABASE_SECRET_KEYS: JSON.stringify({ default: TAJNY_KLUC }), ...prostredie };
  const stav = { zasielky: [], odpoved: () => 201, premenne };
  let obsluha;
  globalThis.Deno = { env: { get: (nazov) => stav.premenne[nazov] }, serve: (f) => (obsluha = f) };

  const naozaj = globalThis.fetch;
  globalThis.fetch = async (adresa, moznosti = {}) => {
    if (!SLUZBY.test(String(adresa))) return naozaj(adresa, moznosti);
    const zasielka = { adresa: String(adresa), hlavicky: Object.fromEntries(new Headers(moznosti.headers)), telo: Buffer.from(moznosti.body) };
    stav.zasielky.push(zasielka);
    const kod = stav.odpoved(zasielka, stav.zasielky.length);
    if (!kod) throw new TypeError('služba neodpovedá');
    return new Response(null, { status: kod });
  };
  const funkcia = await import('../../supabase/functions/upozornenia/index.ts');
  return {
    stav,
    funkcia,
    /** Zavolá funkciu tak, ako ju volá databáza. Vráti kód a text odpovede. */
    async zavolaj(poziadavka = new Request('http://funkcia/', { method: 'POST', body: '{}' })) {
      const odpoved = await obsluha(poziadavka);
      return { kod: odpoved.status, text: await odpoved.text() };
    },
    zastav() {
      globalThis.fetch = naozaj;
      delete globalThis.Deno;
    },
  };
}
