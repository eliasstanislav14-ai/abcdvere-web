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
  await db.pool.query(`truncate public.rezervacie, public.dopyty, public.vynimky, public.blokovania, public.mimoriadne, interne.pokusy;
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
      p.prosecdef as definer, coalesce(array_to_string(p.proconfig, ','), '') as nastavenie
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public', 'interne')`)).rows;
  const preVsetkych = funkcie.filter((f) => f.anon).map((f) => f.nazov).sort();
  over('neprihlásený má presne sedem funkcií', JSON.stringify(preVsetkych) === JSON.stringify(['public.denna_kontrola', 'public.moj_termin', 'public.posli_dopyt', 'public.rezervuj', 'public.verejne_hodiny', 'public.volne_terminy', 'public.zrus_moj_termin']), preVsetkych);
  over('každá funkcia má pevne dané, kde hľadá tabuľky', funkcie.filter((f) => f.nazov !== 'interne.teraz').every((f) => f.nastavenie.includes('search_path')), funkcie.filter((f) => !f.nastavenie.includes('search_path')));
  for (const f of funkcie.filter((x) => x.nazov.startsWith('public.sprava_'))) {
    const nazov = f.nazov.slice('public.'.length);
    const p = nazov === 'sprava_nacitaj' ? undefined : {};
    over(`${nazov}: neprihlásený nie`, (await kodChyby(() => db.rpc(nazov, p))) === '42501');
    over(`${nazov}: cudzí prihlásený nie`, (await kodChyby(() => db.rpc(nazov, p, { kto: CUDZI }))) === '42501');
    over(`${nazov}: beží s právami prihláseného, nie databázy`, !f.definer);
  }
  const verejne = JSON.stringify([await terminy(), await db.rpc('verejne_hodiny', undefined, { teraz: TERAZ })]);
  over('verejné odpovede neobsahujú nič osobné', !/Tajn|0911|tajny/i.test(verejne));
  over('správca vidí rezerváciu aj dopyt', await (async () => { const s = await sprava('nacitaj'); return s.rezervacie.length === 1 && s.dopyty.length === 1; })());
  const sol = await kodChyby(() => db.ako(SPRAVCA, (k) => k.query('select * from interne.sol')));
  over('vnútorné tabuľky nečíta nikto z webu', sol === '42501', sol);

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
