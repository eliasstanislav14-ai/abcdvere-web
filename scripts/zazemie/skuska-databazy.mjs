/**
 * SKÚŠKA DATABÁZY – prístupové práva, rezervácie, súbežné kliknutie, ochrana proti
 * zneužitiu, výnimky z hodín a mazanie údajov (ZADANIE.md, kapitola 6.9, „Overenie“).
 *
 * Beží celé v počítači na skúšobnej databáze, mená sú vymyslené a po skúške sa všetko zmaže.
 * Spustenie: npm run skuska-databazy
 */
import { spustDatabazu, SPRAVCA, CUDZI } from './databaza.mjs';
import { firma } from '../../src/data/firma.ts';
import { jeSviatok } from '../../src/lib/otvorene.ts';

const db = await spustDatabazu();
let dobre = 0;
const chyby = [];
const over = (veta, podmienka, dodatok = '') => {
  if (podmienka) dobre++;
  else {
    chyby.push(veta);
    console.log(`  ✗ ${veta} ${dodatok === '' ? '' : JSON.stringify(dodatok)}`);
  }
};
const cast = (nazov) => console.log(`• ${nazov}`);

/** Štvrtok 10. 12. 2026 o 8:00 – pevné „teraz“ pre všetky skúšky. */
const TERAZ = '2026-12-10 08:00:00+01';
let poradie = 0;
/** Vymyslený zákazník; každý má iné číslo, zariadenie aj sieť. */
const zakaznik = (navyse = {}) => {
  poradie++;
  return {
    den: '2026-12-15', cas: '10:30', meno: `Skúšobný ${poradie}`, telefon: `0900 ${String(100000 + poradie)}`,
    suhlas: true, web: '', trvanie: 9000, zariadenie: `zar-${poradie}`, ...navyse,
  };
};
const siet = () => `198.51.100.${poradie % 250}-${poradie}`;
const rezervuj = (p, moznosti = {}) => db.rpc('rezervuj', p, { teraz: TERAZ, ip: siet(), ...moznosti });
const sprava = (nazov, p, moznosti = {}) => db.rpc(`sprava_${nazov}`, p, { kto: SPRAVCA, teraz: TERAZ, ...moznosti });
const terminy = async (teraz = TERAZ) => db.rpc('volne_terminy', undefined, { teraz });
const casy = async (den, teraz = TERAZ) => (await terminy(teraz)).dni?.[den] ?? [];
const pocet = async (tabulka, kde = 'true') => Number((await db.pool.query(`select count(*) from ${tabulka} where ${kde}`)).rows[0].count);
async function vycisti() {
  await db.pool.query(`truncate public.rezervacie, public.dopyty, public.vynimky, public.blokovania, public.mimoriadne, interne.pokusy, interne.emaily;
    update public.nastavenia set kapacita = 2, dlzka_min = 45, predstih_min = 180, dni_dopredu = 21, rezervacie_zapnute = true,
      pozastavene = null, obnovene = '2026-01-01', strop_za_hodinu = 10;
    update public.hodiny set cas_od = case when den = 1 then '10:00'::time else '9:00' end, cas_do = '15:00' where den <= 5;
    update public.hodiny set cas_od = null, cas_do = null where den > 5`);
}
/** Vráti kód chyby databázy ('42501' = nemá právo), alebo null, ak prešlo. */
const kodChyby = async (praca) => {
  try {
    await praca();
    return null;
  } catch (chyba) {
    return chyba.code ?? 'ina';
  }
};

try {
  // -------------------------------------------------------------------------
  cast('Prístupové práva');
  const tabulky = (await db.pool.query("select tablename, rowsecurity from pg_tables where schemaname = 'public'")).rows;
  over('všetkých 8 tabuliek má zapnuté pravidlá prístupu', tabulky.length === 8 && tabulky.every((t) => t.rowsecurity), tabulky);

  await rezervuj(zakaznik({ meno: 'Tajné Meno', telefon: '0911 222 333', email: 'tajny@priklad.sk' }));
  await db.rpc('posli_dopyt', { druh: 'volanie', meno: 'Tajné Volanie', telefon: '0911 222 334', suhlas: true, trvanie: 9000 }, { teraz: TERAZ });

  for (const { tablename } of tabulky) {
    for (const [co, sql] of [
      ['čítať', `select * from public.${tablename} limit 1`],
      ['mazať', `delete from public.${tablename}`],
      ['prepísať', `update public.${tablename} set ${{ spravcovia: 'vytvorene = now()', nastavenia: 'kapacita = 5', hodiny: 'cas_od = null', vynimky: "oznam = 'x'", blokovania: "poznamka = 'x'", mimoriadne: 'den = den', rezervacie: "meno = 'x'", dopyty: "meno = 'x'" }[tablename]}`],
      ['pridať', `insert into public.${tablename} default values`],
    ]) {
      const kod = await kodChyby(() => db.ako(null, (k) => k.query(sql)));
      over(`neprihlásený nesmie ${co} v ${tablename}`, kod === '42501', kod);
    }
  }
  // Prihlásený, ale nie správca (keby sa niekomu podarilo zaregistrovať).
  for (const tabulka of ['nastavenia', 'hodiny', 'rezervacie', 'dopyty']) {
    const riadky = await db.ako(CUDZI, async (k) => (await k.query(`select * from public.${tabulka}`)).rows);
    over(`cudzí prihlásený neprečíta nič z ${tabulka}`, riadky.length === 0, riadky);
    const zmenene = await db.ako(CUDZI, async (k) => (await k.query(`delete from public.${tabulka}`)).rowCount);
    over(`cudzí prihlásený nič nezmaže z ${tabulka}`, zmenene === 0, zmenene);
  }
  over('cudzí prihlásený si nepridá rezerváciu priamo', (await kodChyby(() => db.ako(CUDZI, (k) => k.query("insert into public.rezervacie (zaciatok, dlzka_min, meno, zdroj) values (now(), 45, 'x', 'rucne')")))) === '42501');
  over('cudzí prihlásený sa neurobí správcom', (await kodChyby(() => db.ako(CUDZI, (k) => k.query(`insert into public.spravcovia values ('${CUDZI}')`)))) === '42501');
  over('ani správca nemení zoznam správcov cez web', (await kodChyby(() => db.ako(SPRAVCA, (k) => k.query(`insert into public.spravcovia values ('${CUDZI}')`)))) === '42501');

  const funkcie = (await db.pool.query(`select n.nspname || '.' || p.proname as nazov,
      has_function_privilege('anon', p.oid, 'execute') as anon, has_function_privilege('authenticated', p.oid, 'execute') as prihlaseny,
      p.prosecdef as definer, coalesce(array_to_string(p.proconfig, ','), '') as nastavenie, p.prosrc as telo
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public', 'interne')`)).rows;
  const preVsetkych = funkcie.filter((f) => f.anon).map((f) => f.nazov).sort();
  over('neprihlásený má presne osem funkcií a jedno pravidlo úložiska', JSON.stringify(preVsetkych) === JSON.stringify(['interne.web_subor_verejny', 'public.denna_kontrola', 'public.moj_termin', 'public.posli_dopyt', 'public.rezervuj', 'public.verejne_ceny', 'public.verejne_hodiny', 'public.volne_terminy', 'public.zrus_moj_termin']), preVsetkych);
  over('každá funkcia má pevne dané, kde hľadá tabuľky', funkcie.filter((f) => f.nazov !== 'interne.teraz').every((f) => f.nastavenie.includes('search_path')), funkcie.filter((f) => !f.nastavenie.includes('search_path')));
  // Supabase má pri požiadavkách z internetu zapnutú poistku „safeupdate“: zmazanie alebo zmenu celej tabuľky
  // bez podmienky odmietne. Skúšobný Postgres ju nemá, preto sa príkazy bez „where“ hľadajú priamo vo funkciách.
  const bezPodmienky = funkcie.flatMap((f) =>
    f.telo.replace(/--.*/g, '').replace(/'(?:[^']|'')*'/g, "''").split(';')
      .flatMap((prikaz) => [...prikaz.matchAll(/\bdelete\s+from\s+[\w.]+|(?<!\bfor\s+)(?<!\bdo\s+)\bupdate\s+[\w.]+\s+(?:\w+\s+)?set\b/gi)].map((m) => prikaz.slice(m.index)))
      .filter((prikaz) => !/\bwhere\b/i.test(prikaz))
      .map((prikaz) => `${f.nazov}: ${prikaz.trim().replace(/\s+/g, ' ').slice(0, 80)}`));
  over('žiadna funkcia nemaže ani nemení celú tabuľku bez podmienky', bezPodmienky.length === 0, bezPodmienky);
  for (const f of funkcie.filter((x) => x.nazov.startsWith('public.sprava_'))) {
    const nazov = f.nazov.slice('public.'.length);
    const p = ['sprava_nacitaj', 'sprava_web', 'sprava_web_znova'].includes(nazov) ? undefined : {};
    over(`${nazov}: neprihlásený nie`, (await kodChyby(() => db.rpc(nazov, p))) === '42501');
    over(`${nazov}: cudzí prihlásený nie`, (await kodChyby(() => db.rpc(nazov, p, { kto: CUDZI }))) === '42501');
    // Upozornenia siahajú na tabuľky (kľúče, telefóny), ktoré nesmie čítať ani prihlásený správca.
    // Ceny tiež: zverejnené verzie sa nesmú dať prepísať ani priamo, len pridať cez tieto funkcie.
    const cezDatabazu = nazov.includes('upozorneni') || nazov.startsWith('sprava_web');
    over(`${nazov}: beží s právami ${cezDatabazu ? 'databázy' : 'prihláseného, nie databázy'}`, f.definer === cezDatabazu);
  }
  const verejne = JSON.stringify([await terminy(), await db.rpc('verejne_hodiny', undefined, { teraz: TERAZ })]);
  over('verejné odpovede neobsahujú nič osobné', !/Tajn|0911|tajny/i.test(verejne));
  over('správca vidí rezerváciu aj dopyt', await (async () => { const s = await sprava('nacitaj'); return s.rezervacie.length === 1 && s.dopyty.length === 1; })());
  for (const tabulka of ['sol', 'pokusy', 'upozornenia_nastavenia', 'telefony', 'upozornenia']) {
    for (const kto of [null, CUDZI, SPRAVCA]) {
      const kod = await kodChyby(() => db.ako(kto, (k) => k.query(`select * from interne.${tabulka}`)));
      over(`vnútornú tabuľku ${tabulka} nečíta nikto z webu`, kod === '42501', kod);
    }
  }
  over('všetky vnútorné tabuľky majú pravidlá prístupu', (await pocet('pg_tables', "schemaname = 'interne' and not rowsecurity")) === 0);
  for (const [f, p] of [['upozornenia_uloz_kluce', {}], ['upozornenia_prevezmi', undefined], ['upozornenia_hotovo', {}]]) {
    for (const kto of [null, CUDZI, SPRAVCA]) over(`${f}: z webu ju nezavolá nikto`, (await kodChyby(() => db.rpc(f, p, { kto }))) === '42501');
  }

  // -------------------------------------------------------------------------
  cast('Voľné termíny');
  await vycisti();
  over('utorok: 9:00 až 14:15 po 45 minútach', (await casy('2026-12-15')).join() === '9:00,9:45,10:30,11:15,12:00,12:45,13:30,14:15', await casy('2026-12-15'));
  over('pondelok až od 10:00', (await casy('2026-12-14')).join() === '10:00,10:45,11:30,12:15,13:00,13:45');
  over('sobota a nedeľa nič', (await casy('2026-12-12')).length === 0 && (await casy('2026-12-13')).length === 0);
  over('sviatky 24. – 25. 12. nič', (await casy('2026-12-24')).length === 0 && (await casy('2026-12-25')).length === 0);
  over('dnes najskôr o 3 hodiny', (await casy('2026-12-10'))[0] === '11:15', await casy('2026-12-10'));
  over('posledný deň je 30. 12. (21 dní)', (await casy('2026-12-30')).length > 0 && (await casy('2026-12-31')).length === 0);
  over('počet miest zákazník nevidí', !/kapacita|miest|obsaden/.test(JSON.stringify(await terminy())));
  const leto = await casy('2027-06-15', '2027-06-14 08:00+02');
  over('v lete (posunutý čas) tiež 9:00', leto[0] === '9:00', leto);
  await db.rpc('rezervuj', zakaznik({ den: '2027-06-15', cas: '9:00' }), { teraz: '2027-06-14 08:00+02', ip: siet() });
  over('letná rezervácia je naozaj o 9:00 letného času', (await db.pool.query('select zaciatok at time zone \'UTC\' as u from public.rezervacie')).rows[0].u.getHours() === 7);

  let nezhoda = '';
  for (let d = Date.UTC(2026, 0, 1); d < Date.UTC(2041, 0, 1); d += 86_400_000) {
    const den = new Date(d);
    const text = den.toISOString().slice(0, 10);
    const v = (await db.pool.query({ name: 'sviatok', text: 'select interne.je_sviatok($1::date) as s', values: [text] })).rows[0].s;
    if (v !== jeSviatok(den, firma.sviatky)) nezhoda ||= text;
  }
  over('sviatky 2026 – 2040 sedia s webom', nezhoda === '', nezhoda);
  const hodinyDb = (await db.rpc('verejne_hodiny')).hodiny;
  over('začiatočné hodiny v databáze sedia s webom', Object.entries(firma.otvaracieHodiny).every(([den, h]) => JSON.stringify(h) === JSON.stringify(hodinyDb[den] && { od: hodinyDb[den].od, do: hodinyDb[den].do })), hodinyDb);

  // -------------------------------------------------------------------------
  cast('Rezervácia a viac návštev naraz');
  await vycisti();
  const prva = await rezervuj(zakaznik());
  over('prvá návšteva prejde', prva.vysledok === 'ok', prva);
  over('čas ostáva v ponuke (1 z 2)', (await casy('2026-12-15')).includes('10:30'));
  over('druhá návšteva v tom istom čase prejde', (await rezervuj(zakaznik())).vysledok === 'ok');
  over('plný čas z ponuky zmizne', !(await casy('2026-12-15')).includes('10:30'));
  over('tretia neprejde', (await rezervuj(zakaznik())).vysledok === 'obsadene');
  await sprava('nastav', { kapacita: 3 });
  over('po zvýšení na 3 sa čas znova ponúka', (await casy('2026-12-15')).includes('10:30'));
  over('tretia prejde', (await rezervuj(zakaznik())).vysledok === 'ok');
  await sprava('nastav', { kapacita: 1 });
  over('zníženie na 1 nezruší dohodnuté návštevy', (await pocet('public.rezervacie', "stav = 'potvrdena'")) === 3);
  over('ale ďalšie neponúkne', !(await casy('2026-12-15')).includes('10:30'));
  for (const zly of [0, 6, -1, 'veľa']) over(`počet naraz „${zly}“ sa nedá nastaviť`, (await sprava('nastav', { kapacita: zly })).vysledok === 'neplatne');
  await sprava('nastav', { kapacita: 2 });
  const ruc = await sprava('pridaj_rezervaciu', { den: '2026-12-15', cas: '10:30', meno: 'Ručný' });
  over('ručne nad počet: najprv upozornenie s počtom', ruc.vysledok === 'plne' && ruc.obsadene === 3 && ruc.kapacita === 2, ruc);
  over('ručne nad počet po potvrdení prejde', (await sprava('pridaj_rezervaciu', { den: '2026-12-15', cas: '10:30', meno: 'Ručný', nadPocet: true })).vysledok === 'ok');
  over('zákazník si „nad počet“ nevymôže', (await rezervuj(zakaznik({ nadPocet: true, nad_pocet: true }))).vysledok === 'obsadene');
  const opakovana = zakaznik({ den: '2026-12-18', kod: '22222222-2222-4222-8222-222222222222' });
  await rezervuj(opakovana);
  const druhyRaz = await rezervuj(opakovana);
  over('opakované odoslanie tej istej rezervácie nevyrobí druhú', druhyRaz.vysledok === 'ok' && (await pocet('public.rezervacie', `kod = '${opakovana.kod}' or telefon = '${opakovana.telefon}'`)) === 1, druhyRaz);
  over('cudzie číslo rezervácie sa nedá použiť', (await kodChyby(() => rezervuj(zakaznik({ den: '2026-12-18', cas: '9:00', kod: opakovana.kod })))) !== null);
  over('mimo mriežky časov nejde', (await rezervuj(zakaznik({ cas: '10:31' }))).vysledok === 'obsadene');
  over('mimo otváracích hodín nejde', (await rezervuj(zakaznik({ cas: '20:15' }))).vysledok === 'obsadene');
  over('v sobotu nejde', (await rezervuj(zakaznik({ den: '2026-12-12' }))).vysledok === 'obsadene');
  over('do minulosti nejde', (await rezervuj(zakaznik({ den: '2026-12-09' }))).vysledok === 'obsadene');
  over('o pol roka nejde', (await rezervuj(zakaznik({ den: '2027-06-15' }))).vysledok === 'obsadene');
  await sprava('nastav', { dlzka_min: 60 });
  const po60 = await casy('2026-12-15');
  over('po zmene dĺžky na 60 minút sa čas pri dohodnutých návštevách neponúka', po60.includes('9:00') && !po60.includes('10:00') && !po60.includes('11:00') && po60.includes('12:00'), po60);

  // -------------------------------------------------------------------------
  cast('Dvaja (tridsiati) kliknú v tej istej sekunde');
  for (const [kapacita, uzJe] of [[1, 0], [2, 1], [3, 1], [5, 0]]) {
    for (let kolo = 0; kolo < 3; kolo++) {
      await vycisti();
      await sprava('nastav', { kapacita });
      for (let i = 0; i < uzJe; i++) await rezervuj(zakaznik());
      const vysledky = await Promise.all(Array.from({ length: 30 }, () => rezervuj(zakaznik())));
      const ok = vysledky.filter((v) => v.vysledok === 'ok').length;
      const obsadene = vysledky.filter((v) => v.vysledok === 'obsadene').length;
      over(`30 naraz, kapacita ${kapacita}, obsadené ${uzJe}: prejde presne ${kapacita - uzJe}`, ok === kapacita - uzJe && ok + obsadene === 30, { ok, obsadene });
      over('a v databáze ich je presne toľko, koľko smie', (await pocet('public.rezervacie')) === kapacita);
    }
  }
  await vycisti();
  const priamo = await Promise.allSettled(Array.from({ length: 20 }, (_, i) => db.pool.query("insert into public.rezervacie (zaciatok, dlzka_min, meno, zdroj) values ('2026-12-15 10:30+01', 45, $1, 'web')", [`P${i}`])));
  over('aj priamy zápis 20 naraz pustí databáza len dvakrát', priamo.filter((v) => v.status === 'fulfilled').length === 2);
  await vycisti();
  const zmes = await Promise.all([...Array.from({ length: 10 }, () => rezervuj(zakaznik())), ...Array.from({ length: 10 }, () => sprava('pridaj_rezervaciu', { den: '2026-12-15', cas: '10:30', meno: 'Majiteľ' }))]);
  over('zákazníci a majiteľ naraz: spolu dve', zmes.filter((v) => v.vysledok === 'ok').length === 2 && (await pocet('public.rezervacie')) === 2);

  // -------------------------------------------------------------------------
  cast('Ochrana proti zneužitiu');
  await vycisti();
  over('skryté pole vyplnené robotom: tvári sa, že prešlo', (await rezervuj(zakaznik({ web: 'http://spam' }))).vysledok === 'ok');
  over('odoslané do 3 sekúnd: tvári sa, že prešlo', (await rezervuj(zakaznik({ trvanie: 800 }))).vysledok === 'ok');
  over('ale neuložilo sa nič', (await pocet('public.rezervacie')) === 0);
  const dni = ['2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18'];
  const tel = ['0905 111 222', '+421905111222', '00421 905 111 222', '0905/111-222'];
  const poTelefone = [];
  for (let i = 0; i < 4; i++) poTelefone.push((await rezervuj(zakaznik({ den: dni[i], telefon: tel[i] }))).vysledok);
  over('z jedného čísla najviac 3 za deň (aj inak zapísaného)', poTelefone.join() === 'ok,ok,ok,limit', poTelefone);
  over('na druhý deň už zase môže', (await db.rpc('rezervuj', zakaznik({ den: dni[3], telefon: tel[0] }), { teraz: '2026-12-11 09:00+01', ip: siet() })).vysledok === 'ok');
  await vycisti();
  const poZariadeni = [];
  for (let i = 0; i < 4; i++) poZariadeni.push((await rezervuj(zakaznik({ den: dni[i], zariadenie: 'to-iste' }))).vysledok);
  over('z jedného zariadenia najviac 3 za deň', poZariadeni.join() === 'ok,ok,ok,limit', poZariadeni);
  await vycisti();
  await db.pool.query('update public.nastavenia set strop_za_hodinu = 100');
  const poSieti = [];
  for (let i = 0; i < 12; i++) poSieti.push((await rezervuj(zakaznik({ den: dni[i % 4], cas: ['9:00', '9:45', '11:15'][i % 3] }), { ip: '203.0.113.77' })).vysledok);
  over('z jednej siete najviac 10 za deň', poSieti.slice(0, 10).every((v) => v === 'ok') && poSieti[10] === 'limit' && poSieti[11] === 'limit', poSieti);
  over('adresa siete sa neukladá, len odtlačok', (await pocet('interne.pokusy', "odtlacok like '%203.0%'")) === 0 && (await pocet('interne.pokusy')) > 0);
  await vycisti();
  const naplno = [];
  for (let i = 0; i < 12; i++) naplno.push((await rezervuj(zakaznik({ den: dni[i % 4], cas: ['9:00', '9:45', '11:15'][i % 3] }))).vysledok);
  over('desať rezervácií za hodinu ich pozastaví', naplno.filter((v) => v === 'ok').length === 10 && naplno[10] === 'vypnute', naplno);
  over('na webe sa vtedy neponúka nič', (await terminy()).stav === 'vypnute');
  over('majiteľ to v správe vidí', (await sprava('nacitaj')).nastavenia.pozastavene !== null);
  await sprava('nastav', { rezervacie_zapnute: true });
  over('a jedným ťuknutím zase zapne', (await terminy()).stav === 'ok' && (await rezervuj(zakaznik({ den: '2026-12-21', cas: '10:00' }))).vysledok === 'ok');
  over('po zapnutí sa hneď znova nepozastavia', (await terminy()).stav === 'ok');
  await sprava('nastav', { rezervacie_zapnute: false });
  over('vypínač „Rezervácie z webu“ platí hneď', (await terminy()).stav === 'vypnute' && (await rezervuj(zakaznik())).vysledok === 'vypnute');
  await vycisti();
  const sNaraz = await Promise.all(Array.from({ length: 8 }, (_, i) => rezervuj(zakaznik({ den: dni[i % 4], cas: i < 4 ? '9:00' : '9:45', telefon: '0905 999 888' }))));
  over('denný počet sa nedá obísť ani ôsmimi kliknutiami naraz', sNaraz.filter((v) => v.vysledok === 'ok').length === 3, sNaraz.map((v) => v.vysledok));

  // -------------------------------------------------------------------------
  cast('Nezmyselné a zlomyseľné vstupy');
  await vycisti();
  for (const [p, pole] of [
    [{ den: 'zajtra' }, 'cas'], [{ den: '2026-02-30' }, 'cas'], [{ cas: '25:00' }, 'cas'], [{ meno: '   ' }, 'meno'], [{ meno: null }, 'meno'],
    [{ telefon: '123' }, 'telefon'], [{ telefon: 'abc' }, 'telefon'], [{ email: 'zle@' }, 'email'], [{ suhlas: false }, 'suhlas'], [{ suhlas: 'true' }, 'suhlas'],
  ]) {
    const v = await rezervuj(zakaznik(p));
    over(`odmietne ${JSON.stringify(p)}`, v.vysledok === 'neplatne' && v.pole === pole, v);
  }
  for (const p of [null, [], 'text', 5, {}]) over(`prežije ${JSON.stringify(p)}`, (await kodChyby(() => db.rpc('rezervuj', p, { teraz: TERAZ }))) === null);
  const utok = `Robert'); drop table public.rezervacie; -- <script>alert(1)</script>`;
  over('zlomyseľný text sa uloží len ako text', (await rezervuj(zakaznik({ meno: utok, zaujem: 'x'.repeat(5000) }))).vysledok === 'ok' && (await db.pool.query('select meno, length(zaujem) as l from public.rezervacie')).rows[0].l === 1000);

  // -------------------------------------------------------------------------
  cast('Dovolenka, výnimočné hodiny, blokovanie, mimoriadny termín');
  await vycisti();
  await sprava('vynimka', { od: '2026-12-15', do: '2026-12-16', otvorene: false, oznam: 'Dovolenka' });
  over('zatvorené dni nič neponúknu', (await casy('2026-12-15')).length === 0 && (await casy('2026-12-16')).length === 0 && (await casy('2026-12-17')).length > 0);
  over('ani sa do nich nedá rezervovať', (await rezervuj(zakaznik())).vysledok === 'obsadene');
  await sprava('vynimka', { od: '2026-12-16', otvorene: true, casOd: '9:00', casDo: '10:30' });
  over('novšia výnimka má prednosť', (await casy('2026-12-16')).join() === '9:00,9:45');
  await sprava('vynimka', { od: '2026-12-24', otvorene: true, casOd: '9:00', casDo: '11:00' });
  over('výnimka má prednosť pred sviatkom', (await casy('2026-12-24')).join() === '9:00,9:45');
  await sprava('vynimka', { od: '2026-12-19', otvorene: true, casOd: '10:00', casDo: '12:00' });
  over('výnimka otvorí aj sobotu', (await casy('2026-12-19')).join() === '10:00,10:45');
  over('výnimka s hodinami naopak sa neuloží', (await sprava('vynimka', { od: '2026-12-20', otvorene: true, casOd: '12:00', casDo: '10:00' })).vysledok === 'neplatne');
  over('výnimka s koncom pred začiatkom sa neuloží', (await sprava('vynimka', { od: '2026-12-20', do: '2026-12-18', otvorene: false })).vysledok === 'neplatne');
  const verejneVynimky = (await db.rpc('verejne_hodiny', undefined, { teraz: TERAZ })).vynimky;
  over('web dostane výnimky v poradí, ako vznikli', verejneVynimky.length === 4 && verejneVynimky[0].oznam === 'Dovolenka' && verejneVynimky[1].hodiny.do === '10:30', verejneVynimky);
  const idVynimky = (await sprava('nacitaj')).vynimky.find((v) => v.oznam === 'Dovolenka').id;
  await sprava('vynimka', { id: idVynimky, od: '2026-12-15', do: '2026-12-15', otvorene: false, oznam: 'Len utorok' });
  over('výnimka sa dá zmeniť', (await sprava('nacitaj')).vynimky.find((v) => v.id === idVynimky).oznam === 'Len utorok');
  await sprava('zmaz_vynimku', { id: idVynimky });
  over('aj zmazať – termíny sa vrátia', (await casy('2026-12-15')).length === 8);
  await sprava('blokuj', { den: '2026-12-15', od: '10:00', do: '11:30', poznamka: 'u dodávateľa' });
  over('blokovanie zoberie len zasiahnuté časy', (await casy('2026-12-15')).join() === '9:00,12:00,12:45,13:30,14:15', await casy('2026-12-15'));
  over('poznámku k blokovaniu zákazník nevidí', !JSON.stringify(await terminy()).includes('dodávateľa'));
  await sprava('odblokuj', { id: (await sprava('nacitaj')).blokovania[0].id });
  await sprava('blokuj', { den: '2026-12-17', celyDen: true });
  over('blokovanie celého dňa', (await casy('2026-12-17')).length === 0 && (await casy('2026-12-15')).length === 8);
  await sprava('mimoriadny', { den: '2026-12-13', od: '16:00', do: '17:30' });
  over('mimoriadny termín v nedeľu sa ponúka', (await casy('2026-12-13')).join() === '16:00,16:45');
  over('a dá sa rezervovať', (await rezervuj(zakaznik({ den: '2026-12-13', cas: '16:45' }))).vysledok === 'ok');
  over('príliš krátky mimoriadny termín sa neuloží', (await sprava('mimoriadny', { den: '2026-12-13', od: '18:00', do: '18:20' })).vysledok === 'neplatne');
  await sprava('hodiny', { hodiny: [{ den: 2, od: '8:00', do: '9:30' }, { den: 3 }] });
  over('zmena bežných hodín platí hneď', (await casy('2026-12-22')).join() === '8:00,8:45' && (await casy('2026-12-23')).length === 0);

  // -------------------------------------------------------------------------
  cast('Zrušenie termínu');
  await vycisti();
  const moja = await rezervuj(zakaznik());
  await rezervuj(zakaznik());
  const info = await db.rpc('moj_termin', { kod: moja.kod }, { teraz: TERAZ });
  over('podľa kódu vidno svoj termín, bez mena', info.stav === 'plati' && info.den === '2026-12-15' && info.cas === '10:30' && !('meno' in info), info);
  over('cudzí kód nič nezruší', (await db.rpc('zrus_moj_termin', { kod: '11111111-1111-4111-8111-111111111111' })).stav === 'nenajdene');
  for (const zly of ['x', '', null, "' or 1=1", '------------------------------------']) over(`nezmyselný kód ${JSON.stringify(zly)} nič nepokazí`, (await db.rpc('zrus_moj_termin', { kod: zly })).stav === 'nenajdene');
  over('zrušenie kódom prejde', (await db.rpc('zrus_moj_termin', { kod: moja.kod }, { teraz: TERAZ })).stav === 'zrusena');
  over('čas sa znova uvoľní', (await casy('2026-12-15')).includes('10:30'));
  const poZruseni = (await sprava('nacitaj')).rezervacie.find((r) => r.stav === 'zrusena');
  over('majiteľ vidí, že to zrušil zákazník, a je to označené ako nové', poZruseni?.zrusil === 'zakaznik' && poZruseni.videne === false);
  over('minulý termín sa už zrušiť nedá', (await (async () => { const r = await rezervuj(zakaznik()); return db.rpc('zrus_moj_termin', { kod: r.kod }, { teraz: '2026-12-16 08:00+01' }); })()).stav === 'prebehla');
  const naZrusenie = (await sprava('nacitaj')).rezervacie.filter((r) => r.stav === 'potvrdena').map((r) => r.id);
  over('majiteľ zruší viac naraz', (await sprava('zrus_rezervacie', { id: naZrusenie })).pocet === naZrusenie.length && (await pocet('public.rezervacie', "stav = 'potvrdena'")) === 0);

  // -------------------------------------------------------------------------
  cast('Dopyty a „Zavolajte mi späť“');
  await vycisti();
  const dopyt = (p = {}) => db.rpc('posli_dopyt', { druh: 'dopyt', polozky: [{ druh: 'dvere', nazov: 'Negra pokoj', dekor: 'colum tmavý', popis: 'do spálne', pocet: '3', tajne: 'x' }], mesto: 'Prešov', montaz: 'áno', meno: 'Skúšobný', telefon: '0900 000 001', suhlas: true, trvanie: 9000, ...p }, { teraz: TERAZ, ip: `198.51.100.${(poradie += 1) % 250}` });
  over('dopyt sa uloží', (await dopyt()).vysledok === 'ok');
  const ulozeny = (await sprava('nacitaj')).dopyty[0];
  over('uložia sa len známe polia položky', JSON.stringify(Object.keys(ulozeny.polozky[0]).sort()) === '["dekor","druh","nazov","pocet","popis"]', ulozeny.polozky);
  over('príliš dlhý popis položky sa skráti', (await dopyt({ polozky: [{ nazov: 'Okná', popis: 'x'.repeat(900) }] })).vysledok === 'ok' && (await sprava('nacitaj')).dopyty.some((d) => d.polozky[0].popis?.length === 300));
  over('zoznam viacerých položiek je jeden dopyt', (await dopyt({ polozky: [{ nazov: 'A' }, { nazov: 'B' }, { nazov: '' }, 'x'] })).vysledok === 'ok' && (await sprava('nacitaj')).dopyty.filter((d) => d.polozky.length === 2).length === 1);
  over('stačí e-mail', (await dopyt({ telefon: '', email: 'a@b.sk' })).vysledok === 'ok');
  for (const [p, pole] of [[{ telefon: '', email: '' }, 'telefon'], [{ meno: '' }, 'meno'], [{ mesto: '' }, 'mesto'], [{ polozky: [] }, 'model'], [{ polozky: 'x' }, 'model'], [{ suhlas: null }, 'suhlas'], [{ druh: 'x' }, 'druh'], [{ druh: 'volanie', telefon: '', email: 'a@b.sk' }, 'telefon']]) {
    const v = await dopyt(p);
    over(`dopyt odmietne ${JSON.stringify(p)}`, v.vysledok === 'neplatne' && v.pole === pole, v);
  }
  over('žiadosť o zavolanie', (await dopyt({ druh: 'volanie', polozky: undefined, mesto: undefined })).vysledok === 'ok');
  await sprava('dopyt', { id: ulozeny.id, stav: 'vybavujem', poznamka: 'Volané' });
  const zmeneny = (await sprava('nacitaj')).dopyty.find((d) => d.id === ulozeny.id);
  over('stav a poznámka majiteľa sa uložia', zmeneny.stav === 'vybavujem' && zmeneny.poznamka_majitela === 'Volané' && zmeneny.videne);
  await sprava('dopyt', { id: ulozeny.id, stav: 'vybavene' });
  over('zmena stavu nezmaže poznámku', (await sprava('nacitaj')).dopyty.find((d) => d.id === ulozeny.id).poznamka_majitela === 'Volané');
  over('neznámy stav odmietne', (await sprava('dopyt', { id: ulozeny.id, stav: 'x' })).vysledok === 'neplatne');
  const vela = [];
  for (let i = 0; i < 12; i++) vela.push((await dopyt({ zariadenie: 'jedno' })).vysledok);
  over('z jedného zariadenia najviac 10 dopytov za deň', vela.filter((v) => v === 'ok').length === 10 && vela[11] === 'limit', vela);
  over('robot dopyt neuloží', await (async () => { const pred = await pocet('public.dopyty'); await dopyt({ web: 'x' }); return pred === (await pocet('public.dopyty')); })());

  // -------------------------------------------------------------------------
  cast('Upozornenia na telefón');
  await vycisti();
  const server = (f, p, teraz = TERAZ) => db.rpc(`upozornenia_${f}`, p, { kto: 'service_role', teraz });
  const volani = () => pocet('net.volania');
  const spravy = async () => (await db.pool.query('select nadpis, text, odkaz from interne.upozornenia order by vytvorene, nadpis')).rows;
  const telefon = (cislo, navyse = {}) => ({ adresa: `https://fcm.googleapis.com/fcm/send/skuska-${cislo}:APA91b`, kluc: 'B'.padEnd(87, 'a'), tajomstvo: 'x'.repeat(22), ...navyse });

  await rezervuj(zakaznik());
  over('kým si nikto upozornenia nezapol, nič sa nepripravuje', (await pocet('interne.upozornenia')) === 0 && (await volani()) === 0);
  over('bez kľúčov odosielateľ nič nedostane', (await server('prevezmi')).kluc === null);
  over('správa sa dozvie, že kľúč ešte nie je', JSON.stringify(await sprava('upozornenia', { adresa: null })) === '{"kluc": null, "zapnute": false, "vysledok": "ok"}'.replaceAll(': ', ':').replaceAll(', ', ','), await sprava('upozornenia', { adresa: null }));
  const verejny = 'B'.padEnd(87, 'k');
  await server('uloz_kluce', { verejny, sukromny: { d: 'tajne' } });
  await server('uloz_kluce', { verejny: 'B'.padEnd(87, 'z'), sukromny: { d: 'ine' } });
  const stavKluca = await sprava('upozornenia', { adresa: null });
  over('kľúče sa uložia raz a nedajú sa prepísať', stavKluca.kluc === verejny, stavKluca);
  over('súkromný kľúč sa do správy nedostane', !JSON.stringify(stavKluca).includes('tajne'));

  for (const zly of [{}, telefon(1, { adresa: 'http://fcm.googleapis.com/x' }), telefon(1, { adresa: 'https://zlodej.sk/fcm.googleapis.com/x' }), telefon(1, { adresa: 'https://fcm.googleapis.com.zlodej.sk/x' }),
    telefon(1, { adresa: 'https://fcm.googleapis.com@zlodej.sk/x' }), telefon(1, { adresa: 'https://127.0.0.1/x' }), telefon(1, { adresa: `https://fcm.googleapis.com/${'x'.repeat(1000)}` }), telefon(1, { kluc: 'kratky' }), telefon(1, { tajomstvo: "' or 1=1" })]) {
    over(`nezmyselný telefón odmietne ${JSON.stringify(zly).slice(0, 60)}`, (await sprava('zapni_upozornenia', zly)).vysledok === 'neplatne');
  }
  for (const adresa of ['https://fcm.googleapis.com/fcm/send/a:b', 'https://jmt17.google.com/fcm/send/a:b', 'https://updates.push.services.mozilla.com/wpush/v2/g', 'https://wns2-par02p.notify.windows.com/w/?token=a%3d', 'https://web.push.apple.com/Qx']) {
    over(`skutočnú službu prijme: ${adresa.slice(0, 40)}`, (await sprava('zapni_upozornenia', telefon(0, { adresa }))).vysledok === 'ok');
  }
  await db.pool.query('truncate interne.telefony cascade');

  await sprava('zapni_upozornenia', telefon(1));
  await sprava('zapni_upozornenia', telefon(1));
  over('telefón je zapísaný len raz', (await pocet('interne.telefony')) === 1);
  over('správa vie, že na tomto telefóne sú zapnuté', (await sprava('upozornenia', { adresa: telefon(1).adresa })).zapnute === true && (await sprava('upozornenia', { adresa: telefon(2).adresa })).zapnute === false);

  const r1 = await rezervuj(zakaznik({ den: '2026-12-15', cas: '10:30', meno: 'Tajné Meno', telefon: '0911 222 333', zaujem: 'tajný záujem' }));
  await db.rpc('posli_dopyt', { druh: 'dopyt', polozky: [{ nazov: 'A', pocet: '3' }, { nazov: 'B' }, { nazov: 'C', pocet: 'x' }, { nazov: 'D', pocet: '3' }], mesto: 'Tajné Mesto', meno: 'Tajné Meno', telefon: '0911 222 333', suhlas: true, trvanie: 9000 }, { teraz: TERAZ });
  await db.rpc('posli_dopyt', { druh: 'volanie', meno: 'Tajné Meno', telefon: '0911 222 333', poznamka: 'tajná', suhlas: true, trvanie: 9000 }, { teraz: TERAZ });
  await db.rpc('zrus_moj_termin', { kod: r1.kod }, { teraz: TERAZ });
  const idR = (await db.pool.query("select id from public.rezervacie where meno = 'Tajné Meno'")).rows[0].id;
  const vsetky = await spravy();
  const text = (n) => vsetky.find((s) => s.nadpis === n)?.text;
  over('štyri prípady = štyri upozornenia', vsetky.length === 4 && (await volani()) === 4, vsetky);
  over('nová rezervácia: termín slovom', text('Nová rezervácia') === 'Utorok 15. 12. o 10:30', vsetky);
  over('zrušenie zákazníkom: termín slovom', text('Zákazník zrušil návštevu') === 'Utorok 15. 12. o 10:30', vsetky);
  over('nový dopyt: koľko toho je', text('Nový dopyt') === '4 položky, 8 kusov', vsetky);
  over('zavolajte mi späť', text('Zavolajte mi späť') === 'Zákazník čaká na zavolanie', vsetky);
  over('upozornenie neobsahuje nič osobné', !/Tajn|0911|tajn/i.test(JSON.stringify(vsetky)), vsetky);
  over('odkaz vedie na konkrétnu rezerváciu', vsetky.filter((s) => s.odkaz === `rezervacia/${idR}`).length === 2, vsetky);
  over('volá sa len vlastná funkcia, bez akýchkoľvek údajov', (await pocet('net.volania', "url <> 'https://cwevwbljgzxdyrvynawk.supabase.co/functions/v1/upozornenia' or body <> '{}'")) === 0);

  await sprava('pridaj_rezervaciu', { den: '2026-12-16', cas: '9:45', meno: 'Ručne' });
  await sprava('zrus_rezervacie', { id: [(await db.pool.query("select id from public.rezervacie where meno = 'Ručne'")).rows[0].id] });
  await rezervuj(zakaznik({ web: 'robot' }));
  over('na to, čo spraví sám majiteľ alebo robot, telefón nepípa', (await pocet('interne.upozornenia')) === 4);

  const davka = await server('prevezmi');
  over('odosielateľ dostane správy, kľúče aj telefón', davka.spravy.length === 4 && davka.sukromny.d === 'tajne' && davka.spravy[0].telefony[0].adresa === telefon(1).adresa, davka);
  over('tú istú správu nedostane naraz nikto druhý', (await server('prevezmi')).spravy.length === 0);
  await server('hotovo', { odoslane: davka.spravy.slice(0, 3).map((s) => s.id), neplatne: [] });
  over('čo sa neodoslalo, skúsi sa neskôr znova', (await server('prevezmi', undefined, '2026-12-10 08:03:00+01')).spravy.length === 1);
  over('po 12 hodinách sa už stará správa neposiela', (await server('prevezmi', undefined, '2026-12-10 21:00:00+01')).spravy.length === 0);
  await server('prevezmi', undefined, '2026-12-12 09:00:00+01');
  over('po dvoch dňoch sa správy zmažú', (await pocet('interne.upozornenia')) === 0);
  const naraz = await (async () => { for (let i = 0; i < 6; i++) await rezervuj(zakaznik({ den: '2026-12-17', cas: ['9:00', '9:45', '10:30'][i % 3] })); return Promise.all(Array.from({ length: 8 }, () => server('prevezmi'))); })();
  over('pri ôsmich odosielateľoch naraz ide každá správa len raz', naraz.flatMap((d) => d.spravy).length === 6 && new Set(naraz.flatMap((d) => d.spravy.map((s) => s.id))).size === 6, naraz.map((d) => d.spravy.length));

  await sprava('zapni_upozornenia', telefon(2));
  over('skúšobné upozornenie len zo zapnutého telefónu', (await sprava('skus_upozornenie', { adresa: telefon(9).adresa })).vysledok === 'vypnute' && (await sprava('skus_upozornenie', { adresa: telefon(2).adresa })).vysledok === 'ok');
  const skusobna = (await server('prevezmi')).spravy;
  over('a príde len naň', skusobna.length === 1 && skusobna[0].telefony.length === 1 && skusobna[0].telefony[0].adresa === telefon(2).adresa, skusobna);
  await server('hotovo', { odoslane: [], neplatne: [skusobna[0].telefony[0].id] });
  over('neplatný telefón sa vyradí', (await pocet('interne.telefony')) === 1);
  for (let i = 10; i < 24; i++) await sprava('zapni_upozornenia', telefon(i), { teraz: `2026-12-10 09:${i}:00+01` });
  over('najviac 10 telefónov na človeka, najstaršie vypadnú', (await pocet('interne.telefony')) === 10 && (await sprava('upozornenia', { adresa: telefon(1).adresa })).zapnute === false);
  await sprava('vypni_upozornenia', { adresa: telefon(23).adresa });
  over('vypnutie telefónu', (await pocet('interne.telefony')) === 9);

  // Pozastavenie po priveľa rezerváciách.
  await vycisti();
  await db.pool.query('truncate interne.upozornenia; update public.nastavenia set strop_za_hodinu = 3');
  for (let i = 0; i < 3; i++) await rezervuj(zakaznik({ den: '2026-12-18', cas: ['9:00', '9:45', '10:30'][i] }));
  over('samočinné pozastavenie pošle jedno upozornenie navyše', (await spravy()).filter((s) => s.odkaz === 'kontrola').length === 1 && (await spravy()).length === 4, await spravy());
  await sprava('nastav', { rezervacie_zapnute: true });
  over('opätovné zapnutie majiteľom nepípa', (await spravy()).length === 4);

  // Pokazené upozornenia nesmú pokaziť rezerváciu ani dopyt.
  await vycisti();
  await db.pool.query('alter function net.http_post rename to http_post_nejde');
  over('keď sa funkcii nedá ozvať, rezervácia prejde a správa počká', (await rezervuj(zakaznik())).vysledok === 'ok' && (await pocet('interne.upozornenia')) === 5);
  await db.pool.query('alter function net.http_post_nejde rename to http_post; alter table interne.upozornenia rename to upozornenia_preč');
  over('aj keby upozornenia boli celkom pokazené, rezervácia prejde', (await rezervuj(zakaznik())).vysledok === 'ok' && (await pocet('public.rezervacie')) === 2);
  over('aj dopyt prejde', (await db.rpc('posli_dopyt', { druh: 'volanie', meno: 'X Y', telefon: '0900 000 009', suhlas: true, trvanie: 9000 }, { teraz: TERAZ })).vysledok === 'ok' && (await pocet('public.dopyty')) === 1);
  await db.pool.query('alter table interne."upozornenia_preč" rename to upozornenia');
  await db.pool.query(`delete from public.spravcovia where user_id = '${SPRAVCA}'`);
  over('kto prestal byť správcom, upozornenia nedostáva', await (async () => { const pred = await pocet('interne.upozornenia'); await rezervuj(zakaznik({ den: '2026-12-21', cas: '10:00' })); return pred === (await pocet('interne.upozornenia')); })());
  await db.pool.query(`insert into public.spravcovia (user_id) values ('${SPRAVCA}')`);

  // -------------------------------------------------------------------------
  cast('Ceny na webe');
  const DETI = 'riadok:l2-kleopatra-dub-wotan';
  const MODEL = 'model:kleopatra';
  const cena = (nova, povodna = 175) => ({ ceny: { 'ceny.0': [povodna, nova] } });
  const web = () => sprava('web');
  const uloz = (...zmeny) => sprava('web_uloz', { zmeny: zmeny.map(([kluc, hodnota, predtym = null]) => ({ kluc, hodnota, predtym })) });
  const zverejni = async (navyse = {}) => { const w = await web(); return sprava('web_zverejni', { navrh: w.navrh, cislo: w.cislo, popis: 'Skúška', ...navyse }); };
  const zverejnene = () => db.rpc('verejne_ceny', undefined, { teraz: TERAZ });
  const volaniaGithub = async () => (await db.pool.query("select * from net.volania where url like '%github%' order by id")).rows;

  for (const t of ['web_verzie', 'web_navrh', 'web_zostavenie']) {
    for (const [meno, kto] of [['neprihlásený', null], ['cudzí', CUDZI], ['správca priamo', SPRAVCA], ['server', 'service_role']]) {
      over(`${meno} sa nedostane do interne.${t}`, (await kodChyby(() => db.ako(kto, (k) => k.query(`select * from interne.${t}`)))) === '42501');
    }
  }
  for (const [f, p] of [['web', undefined], ['web_uloz', { zmeny: [] }], ['web_zverejni', {}], ['web_vrat', {}], ['web_znova', undefined]]) {
    over(`sprava_${f}: neprihlásený ani cudzí nesmie`, (await kodChyby(() => sprava(f, p, { kto: null }))) === '42501' && (await kodChyby(() => sprava(f, p, { kto: CUDZI }))) === '42501');
  }
  for (const f of ["web_uprava_ok('x', '{}')", 'web_cislo()', 'web_upravy(1)', 'web_navrh_vsetko()', 'web_zostav()', 'web_stav_zostavenia()', "web_cena_ok('x', '{}')", "web_katalog_ok('x', '{}')", "web_subory('{}', true)", "web_chyba_subor('{}')", "web_potvrdit('{}', '{}')", "web_subor_verejny('x')"]) {
    over(`vnútorná ${f} sa zvonka nedá zavolať`, (await kodChyby(() => db.ako(SPRAVCA, (k) => k.query(`select interne.${f}`)))) === '42501');
  }
  over('na začiatku sú zverejnené pôvodné ceny', JSON.stringify(await zverejnene()) === JSON.stringify({ kedy: null, cislo: 0, upravy: {}, vysledok: 'ok' }), await zverejnene());
  over('bez zmien niet čo zverejniť', (await zverejni()).vysledok === 'nic');

  over('zmena ceny sa uloží do návrhu', (await uloz([DETI, cena(179)])).vysledok === 'ok' && (await web()).navrh[DETI].ceny['ceny.0'][1] === 179);
  over('zákazník ju ešte nevidí', (await zverejnene()).cislo === 0);
  over('kto medzitým nevidel novú hodnotu, neprepíše ju', (await uloz([DETI, cena(185)])).vysledok === 'medzitym' && (await web()).navrh[DETI].ceny['ceny.0'][1] === 179);
  over('pri nezhode sa neuloží ani zvyšok', (await uloz([MODEL, { skryty: true }], [DETI, cena(185)])).vysledok === 'medzitym' && !(await web()).navrh[MODEL]);
  over('s dnešnou hodnotou sa zmeniť dá', (await uloz([DETI, cena(185), cena(179)])).vysledok === 'ok');
  over('návrat na pôvodné zmenu z návrhu vyhodí', (await uloz([DETI, null, cena(185)])).vysledok === 'ok' && Object.keys((await web()).navrh).length === 0);

  const zle = [
    ['riadok:x', {}], ['riadok:x', { ceny: {} }], ['riadok:x', { ceny: { 'ceny.0': 179 } }], ['riadok:x', cena(0)], ['riadok:x', cena(19)], ['riadok:x', cena(20001)], ['riadok:x', cena(179.5)],
    ['riadok:x', cena('179')], ['riadok:x', { ceny: { 'ine.0': [1, 100] } }], ['riadok:x', { navyse: 1 }], ['riadok:x', { stitok: 'Novinka' }], ['riadok:x', { dostupnost: '' }], ['riadok:x', { skryte: [] }],
    ['riadok:x', { skryte: ['<script>'] }], ['model:x', { skryty: false }], ['model:x', { skryty: true, navyse: 1 }], ['ine:x', { skryty: true }], ['riadok:<b>', cena(179)], ['', cena(179)], ['riadok:x', [1]], ['riadok:x', 'x'],
  ];
  for (const [kluc, hodnota] of zle) over(`neplatná úprava sa neuloží: ${kluc} ${JSON.stringify(hodnota)}`, (await uloz([kluc, hodnota])).vysledok === 'neplatne');
  for (const p of [{}, { zmeny: [] }, { zmeny: 'x' }, null]) over(`neplatné volanie: ${JSON.stringify(p)}`, (await sprava('web_uloz', p)).vysledok === 'neplatne');
  over('a v návrhu nič neostalo', Object.keys((await web()).navrh).length === 0);
  over('platná úprava so všetkým', (await uloz(['riadok:x', { ceny: { 'falcove.1': [300, 310], kridlo: [100, 110] }, stitok: false, dostupnost: 'objednavka', skryte: ['dub-wotan'] }])).vysledok === 'ok' && (await uloz(['riadok:x', null, (await web()).navrh['riadok:x']])).vysledok === 'ok');

  // Zverejnenie bez kľúča, s kľúčom a odpovede GitHubu.
  await uloz([DETI, cena(179)], [MODEL, { skryty: true }]);
  over('zverejniť sa dá len to, čo si správca pozrel', (await zverejni({ navrh: { [DETI]: cena(179) } })).vysledok === 'medzitym' && (await zverejni({ cislo: 5 })).vysledok === 'medzitym' && (await zverejnene()).cislo === 0);
  const prve = await zverejni();
  over('zverejnenie spraví verziu 1', prve.vysledok === 'ok' && prve.cislo === 1 && (await zverejnene()).cislo === 1, prve);
  over('vo verzii sú obe zmeny a návrh je prázdny', Object.keys((await zverejnene()).upravy).length === 2 && Object.keys((await web()).navrh).length === 0);
  over('verejne nevidno, kto to zmenil', !/kto|popis|Skúška/.test(JSON.stringify(await zverejnene())));
  over('bez kľúča sa GitHub nevolá a správa to povie', (await volaniaGithub()).length === 0 && (await web()).zostavenie.stav === 'kluc');
  await db.pool.query("insert into vault.decrypted_secrets values ('github_zostavenie', ' vymysleny-kluc ')");
  await sprava('web_znova');
  const [volanie] = await volaniaGithub();
  over('s kľúčom ide správna požiadavka', volanie?.url === 'https://api.github.com/repos/eliasstanislav14-ai/abcdvere-web/actions/workflows/nasadenie.yml/dispatches' && volanie.headers.Authorization === 'Bearer vymysleny-kluc' && volanie.body.ref === 'main', volanie);
  over('kým GitHub neodpovie, čaká sa', (await web()).zostavenie.stav === 'caka');
  const odpovedal = async (kod, chyba = null) => { await db.pool.query('delete from net._http_response'); await db.pool.query('insert into net._http_response (id, status_code, error_msg, timed_out) select max(id), $1, $2, false from net.volania', [kod, chyba]); return (await web()).zostavenie.stav; };
  over('odpovede GitHubu', [await odpovedal(204), await odpovedal(200), await odpovedal(401), await odpovedal(403), await odpovedal(404), await odpovedal(500), await odpovedal(null, 'timeout')].join() === 'ok,ok,kluc,kluc,kluc,chyba,chyba');
  over('kľúč sa do správy nikdy nedostane', !JSON.stringify(await web()).includes('vymysleny'));

  // Ďalšia verzia, súbeh a vrátenie.
  await uloz([DETI, cena(189), cena(179)], [MODEL, null, { skryty: true }]);
  over('opätovné ukázanie modelu je tiež zmena', (await web()).navrh[MODEL] === null);
  const navrhTeraz = (await web()).navrh;
  const obaja = await Promise.all([1, 2, 3, 4].map(() => sprava('web_zverejni', { navrh: navrhTeraz, cislo: 1, popis: '' })));
  over('pri štyroch ťuknutiach naraz vznikne len jedna verzia', obaja.filter((o) => o.vysledok === 'ok').length === 1 && (await zverejnene()).cislo === 2, obaja);
  over('a v nej len zmenená cena', JSON.stringify((await zverejnene()).upravy) === JSON.stringify({ [DETI]: cena(189) }), await zverejnene());
  await uloz([DETI, cena(199), cena(189)]);
  over('vrátiť sa dá len na staršiu verziu', (await sprava('web_vrat', { kam: 2, cislo: 2 })).vysledok === 'neplatne' && (await sprava('web_vrat', { kam: -1, cislo: 2 })).vysledok === 'neplatne' && (await sprava('web_vrat', { cislo: 2 })).vysledok === 'neplatne');
  over('vrátenie so starým číslom sa odmietne', (await sprava('web_vrat', { kam: 1, cislo: 1 })).vysledok === 'medzitym');
  over('vrátenie je nová verzia', (await sprava('web_vrat', { kam: 1, cislo: 2, popis: 'Vrátené' })).cislo === 3 && Object.keys((await zverejnene()).upravy).length === 2);
  over('rozpracovaná zmena pri vrátení ostane', (await web()).navrh[DETI].ceny['ceny.0'][1] === 199);
  over('vrátenie na rovnaký obsah nič nerobí', (await sprava('web_vrat', { kam: 1, cislo: 3 })).vysledok === 'nic');
  over('dá sa vrátiť až na pôvodné ceny', (await sprava('web_vrat', { kam: 0, cislo: 3 })).cislo === 4 && JSON.stringify((await zverejnene()).upravy) === '{}');
  const historia = (await web()).historia;
  over('história je od najnovšej a staré verzie sa nezmenili', historia.map((v) => v.cislo).join() === '4,3,2,1' && historia[3].popis === 'Skúška' && Object.keys(historia[3].upravy).length === 2 && historia[0].kto === 'správca', historia);
  await db.pool.query("update public.spravcovia set meno = 'majiteľ'");
  over('v histórii je meno správcu', (await web()).historia[0].kto === 'majiteľ');
  await db.pool.query('alter function net.http_post rename to http_post_nejde');
  over('keď sa GitHub nedá zavolať, zmena sa aj tak zverejní', (await zverejni()).vysledok === 'ok' && (await zverejnene()).cislo === 5 && (await web()).zostavenie.stav === 'chyba');
  await db.pool.query('alter function net.http_post_nejde rename to http_post; drop table vault.decrypted_secrets');
  await uloz([DETI, cena(181), cena(199)]);
  over('aj bez trezoru', (await zverejni()).vysledok === 'ok' && (await web()).zostavenie.stav === 'kluc');

  // -------------------------------------------------------------------------
  cast('Katalógy a letáky');
  await db.pool.query("update interne.web_navrh set hodnota = null where 1 = 1; delete from interne.web_navrh; delete from interne.web_verzie");
  const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const cestaK = (n) => `katalog/${uuid(n)}`;
  const cestaL = (n) => `letak/${uuid(n)}`;
  const pdf = (n) => ({ cesta: cestaK(n), strany: 48, bajty: 35000000 });
  const K = 'katalog:akciovy-katalog';
  const nahraj = (meno, kto = SPRAVCA, kos = 'katalogy', kedy = TERAZ) => kodChyby(() => db.ako(kto, (k) => k.query('insert into storage.objects (bucket_id, name, created_at) values ($1, $2, $3)', [kos, meno, kedy]), { teraz: TERAZ }));
  const vidi = async (kto) => (await db.ako(kto, (k) => k.query('select name from storage.objects order by name'), { teraz: TERAZ })).rows.map((r) => r.name);
  const zmaz = (meno, kto = SPRAVCA) => db.ako(kto, async (k) => (await k.query('delete from storage.objects where name = $1', [meno])).rowCount, { teraz: TERAZ });

  const kos = (await db.pool.query('select * from storage.buckets')).rows;
  over('úložisko je zamknuté, do 50 MB, len PDF a obrázky', kos.length === 1 && kos[0].public === false && Number(kos[0].file_size_limit) === 50 * 1048576 && kos[0].allowed_mime_types.join() === 'application/pdf,image/jpeg', kos);
  await db.pool.query("insert into storage.buckets (id, name) values ('ine', 'ine')");
  for (const [meno, kto] of [['neprihlásený', null], ['cudzí', CUDZI]]) over(`${meno} nič nenahrá`, (await nahraj(`${cestaK(1)}.pdf`, kto)) === '42501');
  for (const zly of ['x.pdf', `${cestaK(1)}.html`, `${cestaK(1)}.PDF`, `katalog/../${uuid(1)}.pdf`, `katalog/A b/${uuid(1)}.pdf`, `${cestaL(1)}.pdf`, `${cestaK(1)}.pdf/x`]) over(`správca nenahrá súbor s iným názvom: ${zly}`, (await nahraj(zly)) === '42501');
  over('ani do iného úložiska', (await nahraj(`${cestaK(1)}.pdf`, SPRAVCA, 'ine')) === '42501');
  over('správca nahrá PDF s obálkou aj leták', [await nahraj(`${cestaK(1)}.pdf`), await nahraj(`${cestaK(1)}.jpg`), await nahraj(`${cestaL(1)}.jpg`)].every((k) => k === null));
  over('nahratý súbor sa nedá prepísať', (await nahraj(`${cestaK(1)}.pdf`)) === '23505' && (await db.ako(SPRAVCA, async (k) => (await k.query("update storage.objects set name = 'x'")).rowCount)) === 0);
  over('rozpracované súbory vidí len správca', (await vidi(SPRAVCA)).length === 3 && (await vidi(CUDZI)).length === 0 && (await vidi(null)).length === 0);

  const dobreK = [
    [K, { nazov: 'Akciový katalóg', rok: '2027/03', popis: '', subor: pdf(1) }], [K, { skryty: true }], ['letak:l2', { subor: { cesta: cestaL(1) } }], ['letak:l2', { nazov: 'Jar', skryty: true }],
    ...[['zlote'], ['suhlas'], ['zlote', 'suhlas']].map((pozor) => [K, { subor: { ...pdf(1), pozor } }]), ['letak:l2', { subor: { cesta: cestaL(1), pozor: ['zlote'] } }],
    ['poradie:najpredavanejsie', { ids: ['b', 'a'] }], ['katalog:novy', { novy: { skupina: 'interierove', dvere: true }, nazov: 'Nový', subor: pdf(5) }], ['letak:n-1', { novy: true, nazov: 'Nový', subor: { cesta: cestaL(5) } }],
  ];
  for (const [kluc, hodnota] of dobreK) over(`platná úprava sa uloží: ${kluc} ${Object.keys(hodnota)}`, (await uloz([kluc, hodnota])).vysledok === 'ok' && (await uloz([kluc, null, hodnota])).vysledok === 'ok');
  const zleK = [
    [K, {}], [K, { skryty: false }], [K, { nazov: '' }], [K, { nazov: ' x' }], [K, { nazov: 'a\nb' }], [K, { nazov: 'x'.repeat(81) }], [K, { nazov: 5 }], [K, { rok: 'x'.repeat(21) }], [K, { popis: 'x'.repeat(201) }], [K, { navyse: 1 }],
    [K, { subor: {} }], [K, { subor: 'x' }], [K, { subor: { ...pdf(1), cesta: `katalog/x/${uuid(1)}` } }], [K, { subor: { ...pdf(1), strany: 0 } }], [K, { subor: { ...pdf(1), bajty: 52428801 } }], [K, { subor: { ...pdf(1), bajty: 1.5 } }], [K, { subor: { cesta: cestaK(1) } }],
    ...[[], 'zlote', ['zlote', 'zlote'], ['suhlas', 'zlote'], ['ine'], [1], null, {}].map((pozor) => [K, { subor: { ...pdf(1), pozor } }]), ['letak:l2', { subor: { cesta: cestaL(1), pozor: ['ine'] } }],
    [K, { subor: { ...pdf(1), navyse: 1 } }], [K, { subor: { ...pdf(1), cesta: `${cestaK(1)}/../x` } }], [K, { subor: { ...pdf(1), cesta: cestaL(1) } }], ['katalog:novy', { novy: { skupina: 'interierove', dvere: true }, nazov: 'Bez súboru' }],
    ['katalog:novy', { novy: true, nazov: 'x', subor: pdf(1) }], ['katalog:novy', { novy: { skupina: 'x' }, nazov: 'x', subor: pdf(1) }], ['letak:l2', { rok: '2027' }], ['letak:l2', { subor: pdf(1) }], ['letak:n-1', { novy: true }],
    ['poradie:x', { ids: [] }], ['poradie:x', { ids: ['a', 'a'] }], ['poradie:x', { ids: ['<b>'] }], ['poradie:x', { ids: 'a' }], ['poradie:x', { ids: ['a'], navyse: 1 }], ['poradie:x', { skryty: true }], ['katalog:A', { skryty: true }], ['katalog:', { skryty: true }],
  ];
  for (const [kluc, hodnota] of zleK) over(`neplatná úprava sa neuloží: ${kluc} ${JSON.stringify(hodnota).slice(0, 90)}`, (await uloz([kluc, hodnota])).vysledok === 'neplatne');
  over('po pokusoch je návrh prázdny', Object.keys((await web()).navrh).length === 0);

  // Zverejnenie so súbormi.
  await uloz([K, { rok: '2027/03', subor: pdf(1) }], ['letak:l2', { subor: { cesta: cestaL(9) } }]);
  over('katalóg bez nahratého súboru sa nezverejní', (await zverejni()).vysledok === 'subor' && (await zverejnene()).cislo === 0 && Object.keys((await web()).navrh).length === 2);
  await uloz(['letak:l2', { subor: { cesta: cestaL(1) } }, { subor: { cesta: cestaL(9) } }]);
  over('so všetkými súbormi sa zverejní', (await zverejni()).cislo === 1);
  over('zostavenie webu vidí práve zverejnené súbory', JSON.stringify(await vidi(null)) === JSON.stringify([`${cestaK(1)}.jpg`, `${cestaK(1)}.pdf`, `${cestaL(1)}.jpg`]) && (await vidi(CUDZI)).length === 0);
  over('zverejnený súbor nezmaže ani správca, ani nikto z webu', (await zmaz(`${cestaK(1)}.pdf`)) === 0 && (await zmaz(`${cestaK(1)}.pdf`, null)) === 0 && (await zmaz(`${cestaK(1)}.pdf`, CUDZI)) === 0);
  for (const n of [2, 3]) for (const k of ['pdf', 'jpg']) await nahraj(`${cestaK(n)}.${k}`);
  await uloz([K, { subor: pdf(2) }, { rok: '2027/03', subor: pdf(1) }]);
  over('rozpracovaný katalóg zostavenie nevidí', !(await vidi(null)).some((m) => m.includes(uuid(2))));
  await zverejni();
  over('po výmene vidí len nový', (await vidi(null)).some((m) => m.includes(uuid(2))) && !(await vidi(null)).some((m) => m.includes(`${cestaK(1)}`)));
  await uloz([K, { skryty: true, subor: pdf(2) }, { subor: pdf(2) }]);
  await zverejni();
  over('súbor skrytého katalógu sa von nedá', !(await vidi(null)).some((m) => m.startsWith('katalog/')));

  // Upratovanie: ostáva súčasné a predchádzajúce vydanie a všetko, čo je v návrhu alebo mladšie než dva dni.
  over('čerstvé súbory sa nemažú', (await web()).zbytocne.length === 0);
  await db.pool.query("update storage.objects set created_at = '2026-12-01' where 1 = 1");
  over('nepoužitý súbor je po dvoch dňoch navyše', JSON.stringify((await web()).zbytocne.sort()) === JSON.stringify([`${cestaK(3)}.jpg`, `${cestaK(3)}.pdf`]), (await web()).zbytocne);
  await uloz([K, { subor: pdf(3) }, { skryty: true, subor: pdf(2) }]);
  over('kým je v návrhu, navyše nie je', (await web()).zbytocne.length === 0);
  await zverejni();
  over('po treťom vydaní je navyše prvé', JSON.stringify((await web()).zbytocne.sort()) === JSON.stringify([`${cestaK(1)}.jpg`, `${cestaK(1)}.pdf`]), (await web()).zbytocne);
  over('zmaže ho len správca', (await zmaz(`${cestaK(1)}.pdf`, CUDZI)) === 0 && (await zmaz(`${cestaK(1)}.pdf`, null)) === 0 && (await zmaz(`${cestaK(1)}.pdf`)) === 1 && (await zmaz(`${cestaK(2)}.pdf`)) === 0);
  const verzie = (await web()).historia;
  over('história povie, pri ktorej verzii už súbor nie je', JSON.stringify(verzie.map((v) => [v.cislo, v.chybaSubor])) === '[[4,false],[3,false],[2,false],[1,true]]', verzie.map((v) => [v.cislo, v.chybaSubor]));
  over('na takú verziu sa vrátiť nedá, na ostatné áno', (await sprava('web_vrat', { kam: 1, cislo: 4 })).vysledok === 'subor' && (await sprava('web_vrat', { kam: 2, cislo: 4 })).cislo === 5 && (await sprava('web_vrat', { kam: 0, cislo: 5 })).cislo === 6);
  over('cudzí ani neprihlásený sa k zoznamu nepotrebných nedostane', (await kodChyby(() => db.ako(null, (k) => k.query('select interne.web_zbytocne()')))) === '42501' && (await db.ako(CUDZI, (k) => k.query('select interne.web_zbytocne()'))).rows.length === 0);

  // Ceny v zlotých a súhlas výrobcu: bez potvrdenia sa nezverejnia, zakázané však nie sú.
  await db.pool.query("update storage.objects set created_at = '2026-12-12' where 1 = 1");
  for (const n of [6, 7]) for (const k of ['pdf', 'jpg']) await nahraj(`${cestaK(n)}.${k}`);
  await nahraj(`${cestaL(6)}.jpg`);
  const zlote = { subor: { ...pdf(6), pozor: ['zlote'] } };
  const oboje = { subor: { ...pdf(7), pozor: ['zlote', 'suhlas'] } };
  const letakZ = { subor: { cesta: cestaL(6), pozor: ['zlote'] } };
  const INV = 'katalog:invado';
  const pustit = async (potvrdene) => { const w = await web(); return (await sprava('web_zverejni', { navrh: w.navrh, cislo: w.cislo, popis: '', ...(potvrdene !== undefined && { potvrdene }) })).vysledok; };
  for (const kluc of Object.keys((await web()).navrh)) await uloz([kluc, null, (await web()).navrh[kluc]]);
  await uloz([K, zlote, (await zverejnene()).upravy[K] ?? null]);
  const predtym = (await web()).cislo;
  over('ceny v zlotých sa bez potvrdenia nezverejnia', [await pustit(), await pustit([]), await pustit(['suhlas']), await pustit('x'), await pustit({}), await pustit(null)].every((v) => v === 'potvrdit') && (await web()).cislo === predtym && K in (await web()).navrh, (await web()).navrh);
  over('rozpracovaný súbor pri tom nikto nevidí', !(await vidi(null)).some((m) => m.includes(uuid(6))));
  over('po potvrdení áno', (await pustit(['zlote'])) === 'ok' && (await vidi(null)).some((m) => m === `${cestaK(6)}.pdf`));
  await uloz([K, { ...zlote, rok: '2027' }, zlote]);
  over('čo už na webe je, sa znova nepotvrdzuje', (await pustit()) === 'ok');
  await uloz([INV, oboje]);
  over('keď treba oboje, jedno potvrdenie nestačí', (await pustit(['zlote'])) === 'potvrdit' && (await pustit(['suhlas'])) === 'potvrdit' && (await pustit(['zlote', 'suhlas'])) === 'ok');
  await uloz(['letak:l2', letakZ]);
  over('platí to aj pre leták', (await pustit()) === 'potvrdit' && (await pustit(['zlote'])) === 'ok');
  await uloz([INV, { ...oboje, skryty: true }, oboje]);
  over('skryť sa dá bez potvrdenia', (await pustit()) === 'ok');
  const kam = (await web()).cislo;
  const vrat = async (c, potvrdene) => (await sprava('web_vrat', { kam: c, cislo: (await web()).cislo, ...(potvrdene && { potvrdene }) })).vysledok;
  over('pri návrate sa potvrdzuje tiež', (await vrat(kam - 1)) === 'potvrdit' && (await web()).cislo === kam && (await vrat(kam - 1, ['zlote', 'suhlas'])) === 'ok' && (await vrat(0)) === 'ok' && (await web()).cislo === kam + 2, [(await web()).cislo, kam]);

  const VL = 'katalog:vlastny';
  const vlastny = { novy: { skupina: 'interierove', dvere: true }, nazov: 'Vlastný', subor: pdf(6) };
  await uloz([VL, vlastny]);
  await pustit();
  await uloz([VL, null, vlastny]);
  over('zmazanie pridaného katalógu čaká na zverejnenie', VL in (await web()).navrh && (await web()).navrh[VL] === null && (await vidi(null)).some((m) => m.includes(uuid(6))), (await web()).navrh);
  over('po zverejnení už na webe nie je a návštevník jeho súbor nevidí', (await pustit()) === 'ok' && !(VL in (await zverejnene()).upravy) && !(await vidi(null)).some((m) => m.includes(uuid(6))));
  over('dá sa vrátiť, kým je súbor uložený', (await vrat((await web()).cislo - 1)) === 'ok' && VL in (await zverejnene()).upravy);

  // -------------------------------------------------------------------------
  cast('Mazanie údajov');
  await vycisti();
  await db.pool.query(`insert into public.rezervacie (zaciatok, dlzka_min, meno, zdroj) values ('2025-12-09 10:00+01', 45, 'Starý', 'rucne'), ('2025-12-11 10:00+01', 45, 'Ešte nie', 'rucne');
    insert into public.dopyty (druh, meno, vytvorene) values ('volanie', 'Starý', '2024-12-09'), ('volanie', 'Ešte nie', '2024-12-11');
    insert into interne.pokusy (druh, odtlacok, kedy) values ('x', 'x', '2026-12-07'), ('x', 'x', '2026-12-10')`);
  await db.pool.query('update public.nastavenia set posledna_kontrola = null');
  await db.rpc('denna_kontrola', undefined, { teraz: '2026-12-10 12:00+01' });
  over('rezervácie staršie ako 12 mesiacov zmizli, mladšie ostali', (await db.pool.query('select meno from public.rezervacie')).rows.map((r) => r.meno).join() === 'Ešte nie');
  over('dopyty staršie ako 24 mesiacov zmizli, mladšie ostali', (await db.pool.query('select meno from public.dopyty')).rows.map((r) => r.meno).join() === 'Ešte nie');
  over('odtlačky po 48 hodinách zmizli', (await pocet('interne.pokusy')) === 1);
  over('v správe vidno dátum poslednej kontroly', (await sprava('nacitaj')).nastavenia.posledna_kontrola !== null);
} catch (chyba) {
  chyby.push(`skúška spadla: ${chyba.message}`);
  console.error(chyba);
} finally {
  await db.zastav();
}

console.log(chyby.length === 0 ? `\nVŠETKO V PORIADKU – ${dobre} kontrol.` : `\n${chyby.length} CHÝB, ${dobre} kontrol v poriadku:\n- ${chyby.join('\n- ')}`);
process.exit(chyby.length === 0 ? 0 : 1);
