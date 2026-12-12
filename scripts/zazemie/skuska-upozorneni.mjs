/**
 * SKÚŠKA ODOSIELANIA UPOZORNENÍ – funkcia zo supabase/functions/upozornenia nad skúšobnou
 * databázou. Doručovaciu službu aj telefóny hrá skúška sama, na internet nič neodíde.
 *
 * Spustenie: npm run skuska-upozorneni
 */
import { createPublicKey, verify } from 'node:crypto';
import { SPRAVCA } from './databaza.mjs';
import { desifruj, spustOdosielatela, vymyslenyTelefon } from './odosielatel.mjs';
import { spustZazemie } from './server.mjs';

const TERAZ = '2026-12-10 08:00:00+01';
let dobre = 0;
const chyby = [];
function over(nazov, podmienka, podrobnosti) {
  if (podmienka) return void dobre++;
  chyby.push(`${nazov}${podrobnosti === undefined ? '' : ` – ${JSON.stringify(podrobnosti)}`}`);
  console.log(`  ! ${chyby.at(-1)}`);
}

const z = await spustZazemie({ port: 54401 });
z.stav.teraz = TERAZ;
const o = await spustOdosielatela(z.adresa);
const sprava = (f, p) => z.db.rpc(`sprava_${f}`, p, { kto: SPRAVCA, teraz: TERAZ });
const pocet = async (tabulka, kde = 'true') => Number((await z.db.pool.query(`select count(*) from ${tabulka} where ${kde}`)).rows[0].count);
const b64 = (t) => new Uint8Array(Buffer.from(t, 'base64url'));
const zapni = ({ adresa, kluc, tajomstvo }) => sprava('zapni_upozornenia', { adresa, kluc, tajomstvo });
let cislo = 0;
const volanie = () => z.db.rpc('posli_dopyt', { druh: 'volanie', meno: 'Tajné Meno', telefon: `0900 00${1000 + ++cislo}`, suhlas: true, trvanie: 9000 }, { teraz: TERAZ, ip: `10.1.1.${cislo}` });
/** Tiché chyby funkcie – v skúške výpadkov sú očakávané. */
const zapisane = [];
console.error = (...t) => zapisane.push(t.map(String).join(' '));

try {
  // Príklad priamo z normy RFC 8291 – ak sedí do posledného bajtu, šifrovanie je správne.
  const ua = { kluc: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', tajomstvo: 'BTBZMqHH6r4Tts7J_aSIgg' };
  const asVerejny = 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8';
  const bod = b64(asVerejny);
  const jwk = { kty: 'EC', crv: 'P-256', x: Buffer.from(bod.slice(1, 33)).toString('base64url'), y: Buffer.from(bod.slice(33)).toString('base64url'), d: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw' };
  const ECDH = { name: 'ECDH', namedCurve: 'P-256' };
  const par = { publicKey: await crypto.subtle.importKey('raw', bod, ECDH, true, []), privateKey: await crypto.subtle.importKey('jwk', jwk, ECDH, true, ['deriveBits']) };
  const vysledok = Buffer.from(await o.funkcia.zasifruj('When I grow up, I want to be a watermelon', ua, b64('DGv6ra1nlYgDCS1FRnbzlw'), par)).toString('base64url');
  over('šifrovanie sedí s príkladom v norme', vysledok === 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN', vysledok);

  // Prvé zavolanie vyrobí kľúče.
  over('prvé zavolanie prejde', JSON.stringify(await o.zavolaj()) === '{"kod":200,"text":"{\\"stav\\":\\"ok\\"}"}');
  const kluc = (await sprava('upozornenia', { adresa: null })).kluc;
  over('vyrobili sa kľúče', /^B[\w-]{86}$/.test(kluc), kluc);
  await Promise.all([o.zavolaj(), o.zavolaj()]);
  over('ďalšie zavolania ich nemenia', (await sprava('upozornenia', { adresa: null })).kluc === kluc);
  over('bez upozornenia sa nič neposiela', o.stav.zasielky.length === 0);

  // Bežné upozornenie na dva telefóny rôznych značiek.
  const android = vymyslenyTelefon();
  const iphone = vymyslenyTelefon('https://web.push.apple.com/QSkuska');
  for (const t of [android, iphone]) over('telefón sa prihlási', (await zapni(t)).vysledok === 'ok');
  await z.db.rpc('rezervuj', { den: '2026-12-15', cas: '10:30', meno: 'Tajné Meno', telefon: '0911 222 333', suhlas: true, trvanie: 9000, zariadenie: 'x' }, { teraz: TERAZ });
  over('databáza sa ozvala funkcii', (await pocet('net.volania')) === 1);
  await o.zavolaj();
  over('zásielka ide na oba telefóny', o.stav.zasielky.length === 2 && new Set(o.stav.zasielky.map((x) => x.adresa)).size === 2);
  for (const t of [android, iphone]) {
    const zasielka = o.stav.zasielky.find((x) => x.adresa === t.adresa);
    const obsah = JSON.parse(desifruj(zasielka.telo, t));
    over('telefón zásielku prečíta', obsah.nadpis === 'Nová rezervácia' && obsah.text === 'Utorok 15. 12. o 10:30' && /^rezervacia\/[0-9a-f-]{36}$/.test(obsah.odkaz) && obsah.id && obsah.kedy, obsah);
    over('v zásielke nie je nič osobné', !/Tajn|0911/.test(JSON.stringify(obsah)));
    let precital = true;
    try { desifruj(zasielka.telo, vymyslenyTelefon()); } catch { precital = false; }
    over('iný telefón ju neprečíta', !precital);

    const { authorization, ttl, urgency, 'content-encoding': kodovanie } = zasielka.hlavicky;
    over('hlavičky podľa normy', ttl === '43200' && urgency === 'high' && kodovanie === 'aes128gcm', zasielka.hlavicky);
    const [, telo, podpis, k] = authorization.match(/^vapid t=([\w-]+\.[\w-]+)\.([\w-]+), k=([\w-]+)$/) ?? [];
    const tvrdenia = JSON.parse(Buffer.from(telo.split('.')[1], 'base64url'));
    over('preukaz je pre správnu službu a platí najviac deň', tvrdenia.aud === new URL(t.adresa).origin && tvrdenia.exp > Date.now() / 1000 && tvrdenia.exp < Date.now() / 1000 + 86400 && tvrdenia.sub.startsWith('https://'), tvrdenia);
    const bodK = Buffer.from(k, 'base64url');
    const verejny = createPublicKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: bodK.subarray(1, 33).toString('base64url'), y: bodK.subarray(33).toString('base64url') } });
    over('podpis sedí s kľúčom, ktorý pozná telefón', k === kluc && verify('sha256', Buffer.from(telo), { key: verejny, dsaEncoding: 'ieee-p1363' }, Buffer.from(podpis, 'base64url')));
  }
  over('správa je zapísaná ako odoslaná', (await pocet('interne.upozornenia', 'odoslane is null')) === 0);
  await o.zavolaj();
  over('a druhý raz sa neposiela', o.stav.zasielky.length === 2);

  // Zlé dni.
  o.stav.zasielky.length = 0;
  o.stav.odpoved = (zasielka) => (zasielka.adresa === iphone.adresa ? 410 : 201);
  await volanie();
  await o.zavolaj();
  over('odhlásený telefón sa vyradí, druhý ostane', (await pocet('interne.telefony')) === 1 && o.stav.zasielky.length === 2);

  o.stav.zasielky.length = 0;
  o.stav.odpoved = (_, kolky) => (kolky === 1 ? 503 : 201);
  await volanie();
  await o.zavolaj();
  over('po krátkom výpadku to skúsi znova', o.stav.zasielky.length === 2 && (await pocet('interne.upozornenia', 'odoslane is null')) === 0);

  o.stav.zasielky.length = 0;
  o.stav.odpoved = () => 0;
  await volanie();
  over('keď služba vôbec neodpovedá, funkcia nespadne', (await o.zavolaj()).kod === 200 && o.stav.zasielky.length === 3);
  over('správa počká na ďalší pokus', (await pocet('interne.upozornenia', 'odoslane is null')) === 1);
  z.stav.teraz = '2026-12-10 08:05:00+01';
  o.stav.zasielky.length = 0;
  o.stav.odpoved = () => 201;
  await o.zavolaj();
  over('a pri ďalšom volaní odíde', o.stav.zasielky.length === 1 && (await pocet('interne.upozornenia', 'odoslane is null')) === 0);

  o.stav.odpoved = () => 403;
  o.stav.zasielky.length = 0;
  await volanie();
  await o.zavolaj();
  over('odmietnutie sa neopakuje dokola', o.stav.zasielky.length === 1 && zapisane.some((t) => t.includes('fcm.googleapis.com: 403')), zapisane);
  o.stav.odpoved = () => 201;

  await z.db.pool.query("insert into interne.telefony (user_id, adresa, kluc, tajomstvo) values ($1, 'https://fcm.googleapis.com/pokazeny', $2, $3)", [SPRAVCA, 'A'.repeat(87), 'x'.repeat(22)]);
  z.stav.teraz = '2026-12-10 08:20:00+01';
  o.stav.zasielky.length = 0;
  await o.zavolaj();
  over('pokazený telefón nezastaví ostatné', o.stav.zasielky.length === 1 && o.stav.zasielky[0].adresa === android.adresa, o.stav.zasielky.length);

  z.stav.vypadok = true;
  const vypadok = await o.zavolaj();
  over('výpadok databázy: slušná odpoveď bez podrobností', vypadok.kod === 500 && vypadok.text === '{"stav":"chyba"}', vypadok);
  z.stav.vypadok = false;
  o.stav.premenne = { SUPABASE_URL: z.adresa };
  over('bez kľúča k databáze nič neprezradí', (await o.zavolaj()).text === '{"stav":"chyba"}');
  o.stav.premenne = { SUPABASE_URL: z.adresa, SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_skuska' };
  over('pozná aj starší názov kľúča', (await o.zavolaj()).kod === 200);
  over('v zápisoch funkcie nie je kľúč ani adresa telefónu', !zapisane.some((t) => t.includes('sb_secret') || t.includes(android.adresa)), zapisane);
} catch (chyba) {
  chyby.push(`skúška spadla: ${chyba.stack}`);
} finally {
  o.zastav();
  await z.zastav();
}

console.log(chyby.length === 0 ? `\nVŠETKO V PORIADKU – ${dobre} kontrol.` : `\n${chyby.length} CHÝB, ${dobre} kontrol v poriadku:\n- ${chyby.join('\n- ')}`);
process.exit(chyby.length === 0 ? 0 : 1);
