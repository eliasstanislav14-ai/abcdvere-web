/**
 * SKÚŠOBNÉ ZÁZEMIE V POČÍTAČI – odpovedá na tých istých adresách ako Supabase
 * (/rest/v1/rpc/…, /auth/v1/… a /storage/v1/…), ale beží nad skúšobnou databázou (databaza.mjs).
 * Slúži na kontrolu rezervácie a správy webu bez toho, aby sa niečo niekam poslalo.
 *
 * Len na náhľad:  node scripts/zazemie/server.mjs   (potom beží, kým ho nezastavíte)
 */
import http from 'node:http';
import { createHmac, randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { spustDatabazu, SPRAVCA, CUDZI } from './databaza.mjs';
import { ulozisko } from './ulozisko.mjs';

export const PORT = 54400;
export const VEREJNY_KLUC = 'sb_publishable_skuska';
/** Týmto sa databáze preukazuje odosielateľ upozornení (odosielatel.mjs). */
export const TAJNY_KLUC = 'sb_secret_skuska';
/** Vymyslené prihlásenie do skúšobnej správy – nikde inde neplatí. */
export const UCET = { email: 'spravca@skuska.test', heslo: 'skusobne-heslo-1' };
export const UCET_CUDZI = { email: 'cudzi@skuska.test', heslo: 'skusobne-heslo-2' };

const TAJOMSTVO = 'len-skuska';
const podpis = (text) => createHmac('sha256', TAJOMSTVO).update(text).digest('base64url');
const zakoduj = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');

export async function spustZazemie({ port = PORT, databaza = undefined } = {}) {
  const db = databaza ?? (await spustDatabazu());
  const sklad = ulozisko(db);
  const ucty = new Map([
    [UCET.email, { id: SPRAVCA, heslo: UCET.heslo }],
    [UCET_CUDZI.email, { id: CUDZI, heslo: UCET_CUDZI.heslo }],
  ]);
  const obnovovacie = new Map();
  /** Prepínače pre skúšky: výpadok, pomalosť, čas, dĺžka prihlásenia. */
  const stav = { vypadok: false, meskanie: 0, teraz: '', platnostS: 3600, volania: [], listy: [], ulozisko: sklad.stav };

  const zeton = (id) => {
    const telo = `${zakoduj({ alg: 'HS256', typ: 'JWT' })}.${zakoduj({ sub: id, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + stav.platnostS, n: randomUUID() })}`;
    return `${telo}.${podpis(telo)}`;
  };
  const prihlasenie = (id, email) => {
    const obnova = randomUUID();
    obnovovacie.set(obnova, { id, email });
    return { access_token: zeton(id), refresh_token: obnova, token_type: 'bearer', expires_in: stav.platnostS, user: { id, email } };
  };
  /** null = bez prihlásenia, false = neplatné alebo vypršané. */
  const ktoJe = (hlavicka) => {
    const t = hlavicka?.replace(/^Bearer /, '');
    if (!t) return null;
    const [a, b, c] = t.split('.');
    if (podpis(`${a}.${b}`) !== c) return false;
    const obsah = JSON.parse(Buffer.from(b, 'base64url').toString());
    return obsah.exp * 1000 > Date.now() ? obsah.sub : false;
  };

  const server = http.createServer(async (poziadavka, odpoved) => {
    const url = new URL(poziadavka.url, 'http://x');
    odpoved.setHeader('Access-Control-Allow-Origin', '*');
    odpoved.setHeader('Access-Control-Allow-Headers', 'apikey, authorization, content-type, tus-resumable, upload-length, upload-metadata, upload-offset');
    odpoved.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS');
    odpoved.setHeader('Access-Control-Expose-Headers', 'Location, Upload-Offset, Upload-Length');
    const posli = (kod, obsah) => {
      odpoved.writeHead(kod, { 'content-type': 'application/json' });
      odpoved.end(obsah === undefined ? '' : JSON.stringify(obsah));
    };
    if (poziadavka.method === 'OPTIONS') return posli(204);
    const kusy = [];
    for await (const kus of poziadavka) kusy.push(kus);
    const telo = Buffer.concat(kusy);
    stav.volania.push(url.pathname);
    if (stav.meskanie) await new Promise((r) => setTimeout(r, stav.meskanie));
    if (stav.vypadok) return posli(503, { message: 'výpadok' });
    const server = poziadavka.headers.apikey === TAJNY_KLUC;
    if (!server && poziadavka.headers.apikey !== VEREJNY_KLUC) return posli(401, { message: 'Invalid API key' });
    const { method: metoda, headers: hlavicky } = poziadavka;
    if (await sklad.vybav({ metoda, adresa: url.pathname, hlavicky, telo, kto: ktoJe(hlavicky.authorization), posli, odpoved, poziadavka })) return;
    let p = {};
    try {
      p = telo.length > 0 ? JSON.parse(telo.toString()) : {};
    } catch {
      return posli(400, { message: 'zlý JSON' });
    }

    const rpc = url.pathname.match(/^\/rest\/v1\/rpc\/([a-z_]+)$/)?.[1];
    if (rpc) {
      const kto = server ? 'service_role' : ktoJe(poziadavka.headers.authorization);
      if (kto === false) return posli(401, { code: 'PGRST303', message: 'JWT expired' });
      try {
        return posli(200, await db.rpc(rpc, 'p' in p ? p.p : undefined, { kto, teraz: stav.teraz, ip: poziadavka.headers['x-skuska-ip'] ?? '127.0.0.1' }));
      } catch (chyba) {
        const kod = chyba.code === '42501' ? (kto ? 403 : 401) : chyba.code === '42883' ? 404 : 400;
        return posli(kod, { code: chyba.code, message: chyba.message });
      }
    }

    if (url.pathname === '/auth/v1/token') {
      if (url.searchParams.get('grant_type') === 'refresh_token') {
        const u = obnovovacie.get(p.refresh_token);
        if (!u) return posli(400, { error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' });
        obnovovacie.delete(p.refresh_token);
        return posli(200, prihlasenie(u.id, u.email));
      }
      const u = ucty.get(p.email);
      if (!u || u.heslo !== p.password) return posli(400, { error_code: 'invalid_credentials', msg: 'Invalid login credentials' });
      return posli(200, prihlasenie(u.id, p.email));
    }
    if (url.pathname === '/auth/v1/recover') {
      // Skutočná služba neprezradí, či účet existuje.
      if (ucty.has(p.email)) {
        const s = prihlasenie(ucty.get(p.email).id, p.email);
        stav.listy.push({ komu: p.email, odkaz: `${url.searchParams.get('redirect_to')}#access_token=${s.access_token}&refresh_token=${s.refresh_token}&expires_in=${s.expires_in}&token_type=bearer&type=recovery` });
      }
      return posli(200, {});
    }
    if (url.pathname === '/auth/v1/user' && poziadavka.method === 'PUT') {
      const kto = ktoJe(poziadavka.headers.authorization);
      if (!kto) return posli(401, { error_code: 'bad_jwt', msg: 'invalid JWT' });
      if ((p.password ?? '').length < 8) return posli(422, { error_code: 'weak_password', msg: 'Password should be at least 8 characters' });
      for (const u of ucty.values()) if (u.id === kto) u.heslo = p.password;
      return posli(200, { id: kto });
    }
    if (url.pathname === '/auth/v1/logout') return posli(204);
    posli(404, { message: 'neznáma adresa' });
  });
  await new Promise((hotovo) => server.listen(port, '127.0.0.1', hotovo));

  return {
    db,
    stav,
    /** Nastaví heslo skúšobného účtu (skúška „zabudol som heslo“ ho zmení). */
    nastavHeslo: (email, heslo) => (ucty.get(email).heslo = heslo),
    adresa: `http://127.0.0.1:${server.address().port}`,
    async zastav() {
      server.closeAllConnections();
      await new Promise((hotovo) => server.close(hotovo));
      if (!databaza) await db.zastav();
    },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { adresa, zastav } = await spustZazemie();
  console.log(`Skúšobné zázemie beží na ${adresa}. Prihlásenie do správy: ${UCET.email} / ${UCET.heslo}`);
  process.on('SIGINT', () => void zastav().then(() => process.exit(0)));
}
