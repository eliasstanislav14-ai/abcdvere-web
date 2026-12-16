/**
 * SKÚŠKA E-MAILOV – funkcia zo supabase/functions/emaily nad skúšobnou databázou.
 * Službu Resend hrá skúška sama, na internet nič neodíde a nikomu nič nepríde.
 *
 * Spustenie: npm run skuska-emailov
 * S premennou ABC_EMAILY=priečinok uloží aj ukážky e-mailov (HTML).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { firma } from '../../src/data/firma.ts';
import { odkazNavigacie } from '../../src/lib/showroom.ts';
import { CUDZI, SPRAVCA } from './databaza.mjs';
import { spustZazemie, TAJNY_KLUC } from './server.mjs';

const TERAZ = '2026-12-10 08:00:00+01';
const KLUC = 're_skuska';
let dobre = 0;
const chyby = [];
function over(nazov, podmienka, podrobnosti) {
  if (podmienka) return void dobre++;
  chyby.push(`${nazov}${podrobnosti === undefined ? '' : ` – ${JSON.stringify(podrobnosti)}`}`);
  console.log(`  ! ${chyby.at(-1)}`);
}

const z = await spustZazemie({ port: 54402 });
const cas = (t) => (z.stav.teraz = t);
cas(TERAZ);
const { pool } = z.db;
const pocet = async (kde = 'true') => Number((await pool.query(`select count(*) from interne.emaily where ${kde}`)).rows[0].count);
const volani = async () => Number((await pool.query("select count(*) from net.volania where url like '%/emaily'")).rows[0].count);
const chybyVRade = async () => (await pool.query('select chyba from interne.emaily where chyba is not null order by vytvorene, id')).rows.map((r) => r.chyba);
const nastav = (sql) => pool.query(`update interne.emaily_nastavenia set ${sql} where id`);

// --- Náhrada za Resend ----------------------------------------------------------------------

const premenne = { SUPABASE_URL: z.adresa, SUPABASE_SECRET_KEYS: JSON.stringify({ default: TAJNY_KLUC }), RESEND_API_KEY: `${KLUC}\n` };
const maily = [];
const CHYBY = {
  overenie: [403, 'validation_error', 'The abcdvere.com domain is not verified. Please, add and verify your domain.'],
  kluc: [401, 'validation_error', 'API key is invalid'],
  zlyZapisKluca: [400, 'validation_error', 'API key is invalid'],
  rychlo: [429, 'rate_limit_exceeded', 'Too many requests'],
  den: [429, 'daily_quota_exceeded', 'You have reached your daily email sending quota.'],
  adresa: [422, 'validation_error', 'Invalid `to` field: tajna.adresa@example.com'],
  uzBolo: [409, 'invalid_idempotent_request', 'body was modified'],
  prebieha: [409, 'concurrent_idempotent_requests', 'in progress'],
  vypadok: [500, 'internal_server_error', 'x'],
};
/** Vráti null (odoslané), názov chyby alebo 0 (služba neodpovedá). */
let odpoved = () => null;
/** Čo skutočne „odišlo“: podľa čísla e-mailu, presne ako to robí Resend. */
const odoslane = new Map();
let obsluha;
globalThis.Deno = { env: { get: (n) => premenne[n] }, serve: (f) => (obsluha = f) };
const naozaj = globalThis.fetch;
globalThis.fetch = async (adresa, moznosti = {}) => {
  if (!String(adresa).startsWith('https://')) return naozaj(adresa, moznosti);
  const m = { adresa: String(adresa), hlavicky: Object.fromEntries(new Headers(moznosti.headers)), ...JSON.parse(moznosti.body) };
  maily.push(m);
  const co = odpoved(m, maily.length);
  if (co === 0) throw new TypeError('služba neodpovedá');
  if (co) return Response.json({ statusCode: CHYBY[co][0], name: CHYBY[co][1], message: CHYBY[co][2] }, { status: CHYBY[co][0] });
  odoslane.set(m.hlavicky['idempotency-key'], m);
  return Response.json({ id: 'x' });
};
// Pauzy medzi pokusmi skúška nečaká naozaj.
const casovac = globalThis.setTimeout;
globalThis.setTimeout = (f, ms, ...d) => casovac(f, ms === 1000 || ms === 4000 ? 5 : ms, ...d);
const zapisane = [];
console.error = (...t) => zapisane.push(t.map(String).join(' '));
const funkcia = await import('../../supabase/functions/emaily/index.ts');
async function zavolaj() {
  const r = await obsluha(new Request('http://funkcia/', { method: 'POST', body: '{"komu":"utocnik@example.com"}' }));
  return { kod: r.status, text: await r.text() };
}
async function odosli(nova = () => null) {
  maily.length = 0;
  odpoved = nova;
  return zavolaj();
}

// --- Ako zákazník ---------------------------------------------------------------------------

let cislo = 0;
const ip = () => ({ teraz: z.stav.teraz, ip: `10.2.${Math.floor(++cislo / 250)}.${cislo % 250}` });
const telefon = () => `0900 ${String(100000 + cislo).replace(/(...)(...)/, '$1 $2')}`;
let poradie = 0;
/** Každá rezervácia dostane iný voľný termín. */
async function rezervuj(udaje = {}) {
  const volne = (await z.db.rpc('volne_terminy', undefined, { teraz: z.stav.teraz })).dni;
  const [den, casy] = Object.entries(volne).filter(([d]) => d > '2026-12-14')[poradie++ % 8];
  const p = { den, cas: casy[0], meno: 'Tajné Meno', telefon: telefon(), email: 'zakaznik@example.com', suhlas: true, trvanie: 9000, ...udaje };
  const r = await z.db.rpc('rezervuj', p, ip());
  if (r.vysledok !== 'ok') throw new Error(`rezervácia: ${JSON.stringify(r)}`);
  return { ...r, ...p };
}
const dopyt = (udaje = {}) =>
  z.db.rpc('posli_dopyt', { druh: 'dopyt', meno: 'Tajné Meno', telefon: telefon(), mesto: 'Sabinov', montaz: 'áno', polozky: [{ nazov: 'Negra pokoj', dekor: 'colum tmavý', pocet: '3', sirka: '80', otvaranie: 'pravé' }], suhlas: true, trvanie: 9000, ...udaje }, ip());
const volanie = (udaje = {}) => z.db.rpc('posli_dopyt', { druh: 'volanie', meno: 'Tajné Meno', telefon: telefon(), suhlas: true, trvanie: 9000, ...udaje }, ip());
const vyprazdni = () => pool.query('delete from interne.emaily');
/** Uvoľní počítadlo, ktoré pri mnohých rezerváciách za hodinu web samo pozastaví. */
const uvolni = () => pool.query('update public.nastavenia set pozastavene = null, obnovene = $1, strop_za_hodinu = 100 where id', [TERAZ]);

const ukazky = {};
const ukaz = (nazov, m) => (ukazky[nazov] = m.html);

try {
  await uvolni();

  // -------------------------------------------------------------------------
  // Údaje firmy vo funkcii sú odpísané, lebo sa do Supabase vkladá ako jeden súbor.
  const F = funkcia.FIRMA;
  const ako = (a) => ({ ulica: a.ulica, mesto: `${a.psc} ${a.mesto}`, odkaz: odkazNavigacie(a) });
  const vo = (a) => ({ ulica: a.ulica, mesto: a.mesto, odkaz: `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(a.ciel)}` });
  over('údaje firmy sedia s webom (src/data/firma.ts)', JSON.stringify([F.nazov, F.telefon, F.tel, F.datumStahovania, vo(F.sucasna), vo(F.nova)]) === JSON.stringify([firma.nazov, firma.telefon.text, firma.telefon.odkaz, firma.datumStahovania, ako(firma.adresa.sucasna), ako(firma.adresa.nova)]), F);
  over('adresa showroomu sa riadi dňom návštevy', funkcia.showroom('2027-02-28', '2027-03-01').ulica === 'Čapajevova 9' && funkcia.showroom('2027-03-01', '2027-03-01').ulica === 'Čapajevova 15' && funkcia.showroom('2030-01-01', '').ulica === 'Čapajevova 9');
  const { majitel, web } = (await pool.query('select * from interne.emaily_nastavenia')).rows[0];
  over('oznámenia a odpovede chodia do schránky firmy', majitel === firma.email && web === `https://${firma.domena}/`);

  // -------------------------------------------------------------------------
  // Kým sú e-maily vypnuté, nedeje sa nič.
  const skor = await rezervuj();
  await dopyt();
  over('po nahratí sú e-maily vypnuté', (await pocet()) === 0 && (await volani()) === 0);
  over('vypnutá funkcia nič neposiela', (await odosli()).text === '{"stav":"ok"}' && maily.length === 0);
  await nastav('zapnute = true');
  over('po zapnutí sa staré rezervácie neposielajú', (await odosli()).kod === 200 && maily.length === 0);
  await z.db.rpc('zrus_moj_termin', { kod: skor.kod }, { teraz: TERAZ });
  over('zrušenie staršej rezervácie už e-mail má', (await pocet()) === 2);
  await vyprazdni();

  // -------------------------------------------------------------------------
  // Rezervácia
  const predVolanim = await volani();
  const zlyText = '<img src=x onerror=alert(1)> "úvodzovky" & \n druhý riadok http://podvod.example';
  const r1 = await rezervuj({ den: '2026-12-22', cas: '10:30', meno: 'Tajné <b>Meno</b>\nBcc: x@example.com', telefon: '0911 222 333', zaujem: zlyText });
  over('databáza sa ozvala raz za rezerváciu', (await volani()) === predVolanim + 1);
  over('v rade nie sú údaje zákazníka', !/Tajn|0911|example/.test(JSON.stringify((await pool.query('select * from interne.emaily')).rows)));
  await odosli();
  over('odišli dva e-maily', maily.length === 2, maily.length);
  const zak = maily.find((m) => m.to[0] === 'zakaznik@example.com');
  const maj = maily.find((m) => m.to[0] === firma.email);
  ukaz('zakaznik-potvrdenie', zak);
  ukaz('majitel-rezervacia', maj);
  over('zákazník: odosielateľ, príjemca, odpoveď', zak.from === 'ABC DVERE <rezervacie@abcdvere.com>' && zak.to.length === 1 && zak.reply_to === firma.email, zak);
  over('zákazník: predmet a termín', zak.subject === 'Návšteva showroomu: utorok 22. 12. o 10:30' && zak.html.includes('utorok 22. decembra') && zak.html.includes('>10:30<') && zak.text.includes('utorok 22. decembra o 10:30'), zak.subject);
  over('zákazník: adresa, mapa, zrušenie, telefón', ['Čapajevova 9', 'google.com/maps/dir', `https://abcdvere.com/#zrusit=${r1.kod}`, '0918 729 707'].every((t) => zak.html.includes(t) && zak.text.includes(t)));
  over('zákazníkovi nejde nič, čo sa dá napísať do formulára', !/Tajn|podvod|0911|onerror|druhý/.test(JSON.stringify(zak)));
  over('majiteľ: odosielateľ a odpoveď ide zákazníkovi', maj.from === 'Web ABC DVERE <rezervacie@abcdvere.com>' && maj.reply_to === 'zakaznik@example.com', [maj.from, maj.reply_to]);
  over('majiteľ: meno, telefón, záujem, odkaz do správy', ['tel:+421911222333', '0911 222 333', 'druhý riadok', 'https://abcdvere.com/sprava/#rezervacia/'].every((t) => maj.html.includes(t)) && maj.text.includes('0911 222 333'));
  over('cudzie značky sa v e-maile nespustia', !maj.html.includes('<img src=x') && !maj.html.includes('<b>Meno') && maj.html.includes('&lt;img src=x'));
  over('predmet je jeden riadok', !/[\r\n]/.test(maj.subject) && maj.subject.startsWith('Nová rezervácia: utorok 22. 12. o 10:30, Tajné <b>Meno</b> Bcc'), maj.subject);
  over('kód na zrušenie majiteľovi nejde', !JSON.stringify(maj).includes(r1.kod));
  over('kľúč ide bez prázdnych znakov, len v hlavičke', maily.every((m) => m.hlavicky.authorization === `Bearer ${KLUC}` && m.adresa === 'https://api.resend.com/emails'));
  over('každý e-mail má vlastné číslo', new Set(maily.map((m) => m.hlavicky['idempotency-key'])).size === 2);
  over('automatické odpovede sú vypnuté', maily.every((m) => m.headers['Auto-Submitted'] === 'auto-generated'));
  over('volajúci nemá vplyv na príjemcu', maily.every((m) => !JSON.stringify(m).includes('utocnik')));
  over('e-maily sú vybavené', (await pocet('vybavene is null')) === 0);
  await odosli();
  over('a druhý raz neodídu', maily.length === 0);

  // Rovnaké odoslanie dvakrát (výpadok spojenia) nepošle druhé potvrdenie.
  await z.db.rpc('rezervuj', { den: '2026-12-22', cas: '10:30', meno: 'x', telefon: '0911 222 333', email: 'zakaznik@example.com', suhlas: true, trvanie: 9000, kod: r1.kod }, ip());
  over('opakované odoslanie formulára nepridá e-mail', (await pocet()) === 2);

  // Bez e-mailu: len majiteľ.
  await rezervuj({ email: undefined });
  await odosli();
  over('bez e-mailu zákazníka píšeme len majiteľovi', maily.length === 1 && maily[0].to[0] === firma.email && maily[0].reply_to === undefined && !maily[0].html.includes('odpoveď príde priamo'));

  // -------------------------------------------------------------------------
  // Zrušenie
  await z.db.rpc('zrus_moj_termin', { kod: r1.kod }, { teraz: TERAZ });
  await odosli();
  const zz = maily.find((m) => m.to[0] === 'zakaznik@example.com');
  const zm = maily.find((m) => m.to[0] === firma.email);
  ukaz('zakaznik-zrusenie', zz);
  ukaz('majitel-zrusenie', zm);
  over('zruší zákazník: e-mail dostanú obaja', maily.length === 2 && zz.subject === 'Zrušená návšteva showroomu: utorok 22. 12. o 10:30' && zm.subject.startsWith('Zákazník zrušil návštevu: utorok 22. 12. o 10:30'), maily.map((m) => m.subject));
  over('zrušenie: zákazníkovi opäť nič z formulára, odkaz na nový termín', !/Tajn|podvod|0911/.test(JSON.stringify(zz)) && zz.html.includes('https://abcdvere.com/#rezervacia') && zz.reply_to === firma.email);
  await z.db.rpc('zrus_moj_termin', { kod: r1.kod }, { teraz: TERAZ });
  over('druhé kliknutie na zrušenie nič nepošle', (await odosli()).kod === 200 && maily.length === 0);

  const r2 = await rezervuj();
  const r3 = await rezervuj({ email: undefined });
  await odosli();
  const idcka = (await pool.query('select id from public.rezervacie where kod = any($1)', [[r2.kod, r3.kod]])).rows.map((r) => r.id);
  await z.db.rpc('sprava_zrus_rezervacie', { id: idcka }, { kto: SPRAVCA, teraz: TERAZ });
  await odosli();
  over('zruší majiteľ: e-mail dostane len zákazník, ktorý ho uviedol', maily.length === 1 && maily[0].to[0] === 'zakaznik@example.com', maily.map((m) => m.to));

  await z.db.rpc('sprava_pridaj_rezervaciu', { den: '2026-12-29', cas: '10:00', meno: 'Ručná', telefon: '0911 111 111' }, { kto: SPRAVCA, teraz: TERAZ });
  over('ručne zapísaná rezervácia nič nepošle', (await odosli()).kod === 200 && maily.length === 0);

  // -------------------------------------------------------------------------
  // Dopyty
  await dopyt({ email: 'zakaznik@example.com', poznamka: 'Do konca januára.', polozky: [{ nazov: 'Negra pokoj', dekor: 'colum tmavý', pocet: '3', sirka: '80', otvaranie: 'pravé' }, { nazov: 'Enzo pokoj', dekor: 'dub wotan', pocet: '1', sirka: '70', otvaranie: 'ľavé', poznamka: 'do kúpeľne <script>' }] });
  await dopyt();
  await volanie({ poznamka: 'Posuvné dvere do spálne' });
  await odosli();
  over('každý dopyt má jeden e-mail, všetky majiteľovi', maily.length === 3 && maily.every((m) => m.to.join() === firma.email), maily.map((m) => m.to));
  const [d1, d2, v1] = ['a ďalšie', 'Negra pokoj, Sabinov', 'Zavolajte'].map((t) => maily.find((m) => m.subject.includes(t)));
  ukaz('majitel-dopyt', d1);
  ukaz('majitel-volanie', v1);
  over('predmet dopytu podľa zadania: model a mesto', d1.subject === 'Dopyt z webu – Negra pokoj a ďalšie (1), Sabinov' && d2.subject === 'Dopyt z webu – Negra pokoj, Sabinov', [d1.subject, d2.subject]);
  over('dopyt obsahuje celý zoznam', ['Negra pokoj, colum tmavý', '3×', 'šírka 80 cm, pravé', 'Enzo pokoj, dub wotan', 'do kúpeľne', 'Sabinov', 'áno', 'Do konca januára.'].every((t) => d1.html.includes(t) && d1.text.includes(t)));
  over('dopyt: bezpečný zápis a odpoveď zákazníkovi', !d1.html.includes('<script>') && d1.reply_to === 'zakaznik@example.com' && d2.reply_to === undefined);
  over('zavolajte mi späť', /^Zavolajte mi späť: Tajné Meno, 0900 /.test(v1.subject) && v1.html.includes('Posuvné dvere do spálne') && v1.html.includes('/sprava/#dopyt/'), v1.subject);
  await dopyt({ telefon: undefined, email: 'len@example.com' });
  await odosli();
  over('dopyt bez telefónu nemá tlačidlo Zavolať', maily.length === 1 && !maily[0].html.includes('Zavolať'));

  // -------------------------------------------------------------------------
  // Keď Resend nespolupracuje. Rezervácia sa pri tom vždy uloží.
  await vyprazdni();
  await rezervuj();
  await odosli((_, n) => (n === 1 ? 'vypadok' : null));
  over('krátky výpadok: hneď to skúsi znova', maily.length === 3 && (await pocet('vybavene is null')) === 0, maily.length);
  over('pri opakovaní má e-mail to isté číslo', maily[0].hlavicky['idempotency-key'] === maily[1].hlavicky['idempotency-key']);

  for (const [co, pokusov] of [['vypadok', 3], [0, 3], ['rychlo', 3], ['prebieha', 3], ['den', 1]]) {
    await vyprazdni();
    await rezervuj();
    const o = await odosli(() => co);
    over(`${co || 'neodpovedá'}: po ${pokusov} pokusoch počká a ďalšie už neskúša`, o.kod === 200 && maily.length === pokusov && (await pocet('vybavene is null')) === 2, maily.length);
  }
  over('hneď nato sa to neposiela znova', (await odosli()).kod === 200 && maily.length === 0);
  const predCasovacom = await volani();
  await pool.query("select set_config('abc.teraz', $1, false)", [TERAZ]);
  const casuj = async (kedy) => {
    cas(kedy);
    await z.db.ako(null, async (k) => { await k.query('reset role'); await k.query('select interne.emaily_casovac()'); }, { teraz: kedy });
  };
  await casuj('2026-12-10 08:01:00+01');
  over('časovač počká, kým skončí predošlý pokus', (await volani()) === predCasovacom);
  await casuj('2026-12-10 08:10:00+01');
  over('potom sa funkcii ozve', (await volani()) === predCasovacom + 1);
  await odosli();
  over('a e-maily odídu', maily.length === 2 && (await pocet('vybavene is null')) === 0);
  await casuj('2026-12-10 08:20:00+01');
  over('keď nič nečaká, časovač mlčí', (await volani()) === predCasovacom + 1);
  const uloha = (await pool.query('select * from cron.job')).rows;
  over('časovač je nastavený na desať minút', uloha.length === 1 && uloha[0].schedule === '*/10 * * * *' && uloha[0].command === 'select interne.emaily_casovac()', uloha);

  // Doména ešte nie je overená alebo je zlý kľúč: e-maily čakajú a majú dôvod.
  for (const [co, dovod] of [['overenie', 'doména nie je overená'], ['kluc', '401'], ['zlyZapisKluca', '400']]) {
    await vyprazdni();
    await rezervuj();
    await odosli(() => co);
    over(`${co}: každý e-mail sa skúsi raz a čaká`, maily.length === 2 && (await pocet('vybavene is null')) === 2 && (await chybyVRade()).every((c) => c.includes(dovod)), await chybyVRade());
  }
  const kluc = premenne.RESEND_API_KEY;
  delete premenne.RESEND_API_KEY;
  await vyprazdni();
  await rezervuj();
  await odosli();
  over('bez kľúča e-maily čakajú', maily.length === 0 && (await pocet('vybavene is null')) === 2 && (await chybyVRade()).every((c) => c === 'chýba RESEND_API_KEY'));
  premenne.RESEND_API_KEY = kluc;

  // Denná kontrola o tom povie, ale len o čerstvých prípadoch.
  const denna = async (kedy) => (await z.db.rpc('denna_kontrola', undefined, { teraz: kedy })).emaily_viaznu;
  over('denná kontrola hlási uviaznuté e-maily', (await denna('2026-12-10 08:30:00+01')) === 0 && (await denna('2026-12-10 10:00:00+01')) === 2 && (await denna('2026-12-12 10:00:00+01')) === 0);
  cas('2026-12-11 08:00:00+01');
  over('po 23 hodinách sa to už neskúša', (await odosli()).kod === 200 && maily.length === 0);
  cas('2026-12-18 08:30:00+01');
  await odosli();
  over('po týždni sa rad uprace', (await pocet()) === 0);
  cas('2026-12-10 09:00:00+01');

  // Odmietnutá adresa.
  await rezervuj();
  await odosli((m) => (m.to[0] === 'zakaznik@example.com' ? 'adresa' : null));
  over('odmietnutá adresa zákazníka sa neopakuje, majiteľ e-mail má', maily.length === 2 && (await pocet('vybavene is null')) === 0);
  await rezervuj();
  await odosli((m) => (m.reply_to === 'zakaznik@example.com' ? 'adresa' : null));
  const majitelovi = maily.filter((m) => m.to[0] === firma.email);
  over('keď sa nepáči adresa na odpoveď, majiteľ dostane e-mail bez nej', majitelovi.length === 2 && majitelovi[1].reply_to === undefined && majitelovi[1].html.includes('zakaznik@example.com') && majitelovi[0].hlavicky['idempotency-key'] !== majitelovi[1].hlavicky['idempotency-key']);
  await rezervuj({ email: 'a,b@example.com' });
  await odosli();
  over('adresa, ktorá sa dá čítať ako dve, sa nepoužije', maily.length === 1 && maily[0].to[0] === firma.email && maily[0].reply_to === undefined, maily.map((m) => [m.to, m.reply_to]));
  await rezervuj();
  await odosli((m) => (m.to[0] === firma.email ? 'uzBolo' : null));
  over('čo už Resend raz odoslal, sa neopakuje', (await pocet('vybavene is null')) === 0);

  // Medzitým zrušený termín: potvrdenie by zmiatlo.
  await vyprazdni();
  const r4 = await rezervuj();
  await z.db.rpc('zrus_moj_termin', { kod: r4.kod }, { teraz: z.stav.teraz });
  await odosli();
  over('zrušené skôr, než odišlo potvrdenie: zákazník dostane len zrušenie', maily.filter((m) => m.to[0] === 'zakaznik@example.com').map((m) => m.subject.split(':')[0]).join() === 'Zrušená návšteva showroomu' && maily.length === 3, maily.map((m) => m.subject));
  await rezervuj();
  await pool.query('delete from public.rezervacie');
  over('so zmazanou rezerváciou zmizne aj čakajúci e-mail', (await pocet()) === 0);

  // Dve volania naraz (databáza sa ozve po každom zápise) si e-maily rozdelia.
  for (let i = 0; i < 6; i++) await volanie();
  maily.length = 0;
  odpoved = () => null;
  await Promise.all([zavolaj(), zavolaj(), zavolaj()]);
  over('súbežné volania nepošlú nič dvakrát', maily.length === 6 && new Set(maily.map((m) => m.hlavicky['idempotency-key'])).size === 6, maily.length);
  for (let i = 0; i < 25; i++) await pool.query("insert into interne.emaily (druh, dopyt, vytvorene) select 'volanie', id, $1 from public.dopyty where druh = 'volanie' limit 1", [z.stav.teraz]);
  await odosli();
  over('aj väčší počet odíde na jedno zavolanie', maily.length === 25 && (await pocet('vybavene is null')) === 0, maily.length);

  // -------------------------------------------------------------------------
  // Pokazené e-maily nesmú pokaziť rezerváciu.
  await pool.query('alter table interne.emaily rename to emaily_prec');
  let presla = true;
  try { await rezervuj(); await dopyt(); } catch { presla = false; }
  over('rezervácia aj dopyt prejdú, aj keď sú e-maily pokazené', presla);
  await pool.query('alter table interne.emaily_prec rename to emaily');
  await pool.query('alter function net.http_post rename to prec');
  try { await rezervuj(); } catch { presla = false; }
  over('aj keď sa funkcii nedá ozvať', presla && (await pocet('vybavene is null')) === 2);
  await pool.query('alter function net.prec rename to http_post');

  // Kto sa k čomu dostane.
  for (const [kto, nazov] of [[null, 'návštevník'], [CUDZI, 'cudzí prihlásený'], [SPRAVCA, 'správca']]) {
    for (const [f, p] of [['emaily_prevezmi', undefined], ['emaily_hotovo', { vysledky: [] }]]) {
      const kod = await z.db.rpc(f, p, { kto }).then(() => 'prešlo', (ch) => ch.code);
      over(`${nazov} nezavolá ${f}`, kod === '42501', kod);
    }
    for (const t of ['emaily', 'emaily_nastavenia']) {
      const kod = await z.db.ako(kto, (k) => k.query(`select * from interne.${t}`)).then(() => 'prešlo', (ch) => ch.code);
      over(`${nazov} neprečíta ${t}`, kod === '42501', kod);
    }
  }
  z.stav.vypadok = true;
  const vypadok = await zavolaj();
  over('výpadok databázy: slušná odpoveď bez podrobností', vypadok.kod === 500 && vypadok.text === '{"stav":"chyba"}', vypadok);
  z.stav.vypadok = false;
  over('v zápisoch funkcie nie je kľúč ani údaje zákazníka', !zapisane.some((t) => /re_skuska|sb_secret|@example|Tajn/.test(t)), zapisane.filter((t) => /re_skuska|sb_secret|@example|Tajn/.test(t)));
  over('ani v databáze pri chybe nie je cudzia adresa', !(await chybyVRade()).some((c) => c.includes('@')));
} catch (chyba) {
  chyby.push(`skúška spadla: ${chyba.stack}`);
} finally {
  globalThis.fetch = naozaj;
  globalThis.setTimeout = casovac;
  await z.zastav();
}

if (process.env.ABC_EMAILY) {
  mkdirSync(process.env.ABC_EMAILY, { recursive: true });
  for (const [nazov, html] of Object.entries(ukazky)) writeFileSync(`${process.env.ABC_EMAILY}/${nazov}.html`, html);
}
console.log(chyby.length === 0 ? `\nVŠETKO V PORIADKU – ${dobre} kontrol.` : `\n${chyby.length} CHÝB, ${dobre} kontrol v poriadku:\n- ${chyby.join('\n- ')}`);
process.exit(chyby.length === 0 ? 0 : 1);
