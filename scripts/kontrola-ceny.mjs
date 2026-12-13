/**
 * KONTROLA CIEN V SPRÁVE WEBU – záložka Web od zmeny ceny až po nový web.
 *
 * Všetko beží v tomto počítači: skúšobná databáza, skúšobná správa aj zostavenie webu. GitHub sa
 * nevolá, jeho odpovede sú napodobené. Časť „Celý kruh“ naozaj zostaví web z cien, ktoré sa
 * v skúške zverejnia, a pozrie sa naň očami zákazníka.
 *
 * Beží v Chrome (počítač) aj v jadre Safari (telefón).
 *
 * Spustenie:  npm run kontrola-ceny               (všetko, asi 6 minút)
 *             npm run kontrola-ceny -- formular   (len vybrané časti, názvy sú dole v súbore)
 * Výstup:     snímky `ceny-*.png` v test-vystupy/snimky/
 */
import { chromium, webkit } from 'playwright';
import { spawn } from 'node:child_process';
import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { kontrolaFokusu, kontrolaRozlozenia } from './lib/rozlozenie.mjs';
import { spustServer } from './lib/server-dist.mjs';
import { SPRAVCA } from './zazemie/databaza.mjs';
import { spustZazemie, UCET, VEREJNY_KLUC } from './zazemie/server.mjs';
import { DIST, KOREN, zostavSoZazemim, zostavZDatabazy } from './zazemie/zostav.mjs';

const CIEL = path.join(KOREN, 'test-vystupy', 'snimky');
const NOVY_WEB = path.join(KOREN, 'test-vystupy', 'dist-nove-ceny');
const POCITAC = { nazov: '1440', viewport: { width: 1440, height: 900 } };
const TELEFON = { nazov: '390', viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const KLEOPATRA = 'riadok:l2-kleopatra-dub-wotan';

await mkdir(CIEL, { recursive: true });
console.log('Zostavujem skúšobnú verziu webu…');
zostavSoZazemim();

const problemy = [];
let vPoriadku = 0;
let kde = '';
function over(podmienka, popis, podrobnosti = '') {
  if (podmienka) {
    vPoriadku++;
    console.log(`  ✓ ${popis}`);
  } else {
    const detail = typeof podrobnosti === 'string' ? podrobnosti : JSON.stringify(podrobnosti);
    problemy.push(`${kde}: ${popis}${detail ? ` – ${detail}` : ''}`);
    console.log(`  ! ${popis}${detail ? ` – ${detail}` : ''}`);
  }
}
function cast(nazov) {
  kde = nazov;
  console.log(`\n${nazov}`);
}

const z = await spustZazemie();
const { server: webServer, adresa: WEB } = await spustServer(DIST, '/abcdvere-web/');
const SPRAVA = `${WEB}sprava/`;
const db = async (sql, ...hodnoty) => (await z.db.pool.query(sql, hodnoty)).rows;
const sprava = (f, p) => z.db.rpc(`sprava_web${f}`, p, { kto: SPRAVCA });
const navrh = async () => (await sprava('')).navrh;
/** Odpoveď GitHubu na posledné volanie. */
const github = (kod) => db('insert into net._http_response (id, status_code, timed_out) select max(id), $1, false from net.volania', kod);
/** Čo hovorí súbor verzia.json na „internete“. */
const naInternete = (cislo) => writeFileSync(path.join(DIST, 'sprava', 'verzia.json'), JSON.stringify({ cislo, kedy: null, upravy: {} }));

async function vycisti({ kluc = true } = {}) {
  await db('delete from interne.web_navrh');
  await db('delete from interne.web_verzie');
  await db('delete from net._http_response');
  await db('delete from net.volania');
  await db('delete from vault.decrypted_secrets');
  await db("update interne.web_zostavenie set kedy = null, poziadavka = null, bez_kluca = false");
  await db("update public.spravcovia set meno = 'majiteľ'");
  if (kluc) await db("insert into vault.decrypted_secrets values ('github_zostavenie', 'vymysleny-kluc')");
  Object.assign(z.stav, { vypadok: false, meskanie: 0, teraz: '', platnostS: 3600 });
  naInternete(0);
}

/** Prihlásená správa; zbiera chyby z konzoly. */
async function otvor(prehliadac, obrazovka, hash = '#web', moznosti = {}) {
  const { nazov, ...nastavenie } = obrazovka;
  const kontext = await prehliadac.newContext({ ...nastavenie, locale: 'sk-SK', timezoneId: 'Europe/Bratislava', ...moznosti });
  const s = await kontext.newPage();
  const chyby = [];
  s.on('console', (m) => m.type() === 'error' && chyby.push(m.text()));
  s.on('pageerror', (e) => chyby.push(e.message));
  await s.goto(SPRAVA + hash, { waitUntil: 'networkidle' });
  await s.fill('[name=email]', UCET.email);
  await s.fill('[name=heslo]', UCET.heslo);
  await s.click('.formular button');
  await s.waitForSelector('.app__nav');
  await s.waitForFunction(() => !document.querySelector('.app__obsah')?.textContent.includes('Načítavam…'));
  return { s, kontext, chyby };
}
async function na(s, hash) {
  await s.evaluate((h) => (window.location.hash = h), hash);
  await s.waitForTimeout(250);
}
const snimka = (s, nazov) => s.screenshot({ path: path.join(CIEL, `ceny-${nazov}.png`), fullPage: true });
const nadpis = (s) => s.locator('h1').textContent();
const tlacidlo = (s, text) => s.locator(`button:visible, a.tlacidlo:visible`, { hasText: text }).first();
const cakaj = (s, text, cas = 6000) => s.getByText(text).first().waitFor({ timeout: cas }).then(() => true, () => false);
const cisty = (text) => (text ?? '').replace(/[ \s]+/g, ' ').replaceAll('⁠', '').trim();
const textObsahu = async (s) => cisty(await s.locator('.app__obsah').innerText());
const pretecenie = (s) => s.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const bezSietovych = (chyby) => chyby.filter((c) => !/Failed to load resource|access control checks|due to access control|Load failed|net::ERR/.test(c));
/** Uloží návrh a počká, kým sa formulár prekreslí podľa uloženého. */
async function ulozNavrh(s) {
  const stary = await s.$('.app__obsah form');
  await tlacidlo(s, 'Uložiť návrh').click();
  await s.waitForFunction((f) => !f.isConnected, stary, { timeout: 6000 });
}
const cenaVPoli = (s, i = 0) => s.locator('.cena-pole input').nth(i);

// =====================================================================================
// 1. Zoznam dverí
// =====================================================================================
async function zoznam(prehliadac, obrazovka, meno) {
  cast(`Zoznam dverí – ${meno}, ${obrazovka.nazov} px`);
  await vycisti();
  const { s, kontext, chyby } = await otvor(prehliadac, obrazovka);
  over((await nadpis(s)) === 'Ceny na webe' && (await textObsahu(s)).includes('23 modelov skladom, spolu 165'), 'úvod záložky s počtom modelov', await textObsahu(s));
  await s.click('a.riadok[href="#ceny"]');
  await s.waitForSelector('.riadok--obr');
  over((await s.locator('.riadok--obr').count()) === 23, 'ukáže sa 23 modelov skladom');
  over((await s.locator('.cakaju').count()) === 0, 'bez zmien nie je čierny pás');
  await s.click('[data-filter="objednavka"]');
  await s.waitForTimeout(200);
  over((await s.locator('.riadok--obr').count()) === 154, 'na objednávku 154 modelov', await s.locator('.riadok--obr').count());
  const bezObrazka = await s.$$eval('.riadok--obr', (r) => r.filter((e) => !e.querySelector('img')).map((e) => e.querySelector('strong').textContent));
  over(bezObrazka.length === 0, 'každý model má obrázok', bezObrazka);

  await s.fill('#hladat', 'frézia 1');
  over((await s.locator('.riadok--obr').count()) >= 1 && (await s.locator('.riadok--obr strong').first().textContent()) === 'Frézia 1', 'hľadanie s diakritikou');
  await s.fill('#hladat', 'KLEO');
  over((await s.locator('.riadok--obr').count()) === 1, 'hľadanie začiatku slova, vo všetkých dverách');
  over(cisty(await s.locator('.riadok--obr').innerText()) === 'Kleopatra 6 dekorov od 175 €', 'riadok modelu', cisty(await s.locator('.riadok--obr').innerText()));
  await s.fill('#hladat', 'porta');
  over((await s.locator('h2.skupina').allTextContents()).join() === 'Porta', 'hľadanie podľa výrobcu');
  await s.fill('#hladat', 'qqq');
  over(await cakaj(s, 'Také dvere tu nie sú'), 'keď sa nič nenájde, povie to');
  await s.fill('#hladat', 'kleopatra');
  await s.click('.riadok--obr');
  await s.waitForSelector('.ponuka');
  over((await nadpis(s)) === 'Kleopatra', 'ťuknutím sa otvorí úprava');
  await s.click('.app__hore a.spat');
  await s.waitForSelector('#hladat');
  over((await s.inputValue('#hladat')) === 'kleopatra', 'po návrate ostane, čo sa hľadalo');
  over(chyby.length === 0, 'bez chýb v konzole', chyby.slice(0, 2));
  await kontext.close();
}

// =====================================================================================
// 2. Úprava ceny, kontrola preklepov, uloženie návrhu
// =====================================================================================
async function formular(prehliadac, obrazovka, meno) {
  cast(`Úprava ceny – ${meno}, ${obrazovka.nazov} px`);
  await vycisti();
  const { s, kontext, chyby } = await otvor(prehliadac, obrazovka, '#cena/kleopatra');
  over((await s.locator('.ponuka').count()) === 3, 'Kleopatra má tri ponuky');
  over(cisty(await s.locator('.podtitul').textContent()) === 'Defendoor, plné dvere. Sú aj na hlavnej stránke.', 'podtitul');
  over(cisty(await s.locator('.wk').innerText()).replace(/ /g, '').toLowerCase().includes('175,-'), 'karta zákazníka s dnešnou cenou');

  await tlacidlo(s, 'Uložiť návrh').click();
  over(await cakaj(s, 'Nič sa nezmenilo'), 'bez zmeny sa nič neukladá');
  over(Object.keys(await navrh()).length === 0, 'a v databáze nič nepribudlo');

  // Náhľad sa mení hneď pri písaní.
  await cenaVPoli(s).fill('179');
  over((await s.locator('.wk__cena strong').textContent()) === '179,-', 'náhľad sa mení hneď pri písaní');
  over(cisty(await s.locator('.cena-riadok .male').first().textContent()) === 'teraz na webe 175 €', 'pri políčku vidno dnešnú cenu');

  // Preklepy.
  await cenaVPoli(s, 0).fill('1790');
  await cenaVPoli(s, 1).fill('18o');
  await cenaVPoli(s, 3).fill('215');
  await tlacidlo(s, 'Uložiť návrh').click();
  over(await cakaj(s, 'Ešte to nie je uložené'), 'preklepy sa neuložia');
  over((await textObsahu(s)).includes('1 cenu opravte a 2 ceny potvrďte.'), 'povie, čo treba spraviť', (await textObsahu(s)).slice(0, 200));
  over((await textObsahu(s)).includes('1 790 € je asi desaťkrát viac než dnešných 175 €'), 'desaťnásobok');
  over((await textObsahu(s)).includes('Napíšte len číslo bez písmen'), 'písmeno v cene');
  over((await textObsahu(s)).includes('Samotné krídlo (215 €) je drahšie než celý set (205 €)'), 'krídlo drahšie než set');
  over(Object.keys(await navrh()).length === 0, 'v databáze nič nie je');
  await s.waitForTimeout(300);
  const fokus = await s.evaluate(kontrolaFokusu);
  over(fokus === '', 'kurzor skočí na prvú zlú cenu a nič ju nezakrýva', fokus);
  over(await s.evaluate(() => document.activeElement === document.querySelector('.cena-pole input')), 'a je to naozaj prvá');
  await snimka(s, `preklepy-${obrazovka.nazov}`);

  await cenaVPoli(s, 0).fill('179');
  over(!(await textObsahu(s)).includes('desaťkrát'), 'po oprave otázka hneď zmizne');
  await cenaVPoli(s, 1).fill('180');
  over((await textObsahu(s)).includes('1 cenu potvrďte.'), 'ostala jedna otázka');
  await tlacidlo(s, 'Áno, 215 € je správne').click();
  over(await cakaj(s, 'Uložené do návrhu'), 'po poslednom potvrdení sa to samo uloží');
  const ulozene = await navrh();
  over(JSON.stringify(ulozene[KLEOPATRA]) === '{"ceny":{"ceny.0":[175,179]}}' && Object.keys(ulozene).length === 2, 'v návrhu sú presne dve ponuky', ulozene);
  over((await s.locator('.cakaju').textContent()).includes('2 zmeny ešte nie sú na webe'), 'čierny pás pripomína zverejnenie');
  over((await s.locator('.nav__pocet').last().textContent()).startsWith('2'), 'číslo v menu');

  // Návrat na pôvodnú cenu zmenu zruší.
  await cenaVPoli(s, 3).fill('75');
  await tlacidlo(s, 'Uložiť návrh').click();
  await s.waitForFunction(() => document.querySelector('.cakaju')?.textContent.includes('1 zmena ešte nie je'));
  over(Object.keys(await navrh()).length === 1, 'návrat na pôvodnú cenu zmenu zruší');

  // Štítok, dostupnosť, dekory, skrytie – všetko klávesnicou.
  await s.locator('.viac summary').first().focus();
  await s.keyboard.press('Enter');
  await s.keyboard.press('Tab');
  await s.keyboard.press('Space');
  await s.locator('.ponuka').first().locator('select').selectOption('objednavka');
  over((await s.locator('.wk').count()) === 1, 'náhľad pri zmene dostupnosti žije');
  await s.locator('.ponuka').first().locator('fieldset input').first().uncheck();
  await s.locator('#ukazat').focus();
  await s.keyboard.press('Space');
  over(await cakaj(s, 'Tieto dvere na webe nebudú.'), 'vypnutie modelu sa ukáže v náhľade');
  await s.keyboard.press('Space');
  await ulozNavrh(s);
  const vsetko = (await navrh())[KLEOPATRA];
  over(vsetko?.stitok === true && vsetko.dostupnost === 'objednavka' && vsetko.skryte?.join() === 'dub-wotan' && vsetko.ceny['ceny.0'][1] === 179, 'štítok, dostupnosť aj dekor sú v návrhu', vsetko);

  // Odchod s neuloženou cenou.
  await cenaVPoli(s).fill('182');
  await s.click('.app__hore a.spat');
  over(await cakaj(s, 'Zmeny ešte nie sú uložené'), 'odchod s neuloženou cenou sa opýta');
  await tlacidlo(s, 'Vrátiť sa k úprave').click();
  await s.waitForFunction(() => !document.querySelector('dialog') && window.location.hash === '#cena/kleopatra', null, { timeout: 3000 }).catch(() => {});
  over((await cenaVPoli(s).inputValue()) === '182' && s.url().endsWith('#cena/kleopatra'), 'po návrate cena ostala vyplnená');
  await s.click('.app__hore a.spat');
  await tlacidlo(s, 'Odísť bez uloženia').click();
  await s.waitForFunction(() => document.querySelector('h1')?.textContent === 'Ceny dverí', null, { timeout: 3000 }).catch(() => {});
  over((await nadpis(s)) === 'Ceny dverí', 'odísť sa dá aj bez uloženia');
  await s.click('[data-filter="zmenene"]');
  await s.waitForTimeout(200);
  over((await s.locator('.riadok--obr').count()) === 1, 'filter „Zmenené“ ukáže len Kleopatru');

  // Výpadok pri ukladaní.
  await na(s, '#cena/kleopatra');
  await cenaVPoli(s).fill('183');
  z.stav.vypadok = true;
  await tlacidlo(s, 'Uložiť návrh').click();
  over(await cakaj(s, 'dajte vedieť Stanislavovi'), 'keď zázemie odmietne, správa neposiela kontrolovať internet');
  over((await cenaVPoli(s).inputValue()) === '183', 'a cena ostane vyplnená');
  z.stav.vypadok = false;
  await kontext.setOffline(true);
  await tlacidlo(s, 'Uložiť návrh').click();
  over(await cakaj(s, 'Nepodarilo sa uložiť. Skontrolujte internet'), 'bez internetu povie, že treba skontrolovať internet');
  await kontext.setOffline(false);
  over(await s.evaluate(() => document.activeElement?.textContent === 'Uložiť návrh' && !document.querySelector('form').inert), 'ukladanie sa dá hneď zopakovať');
  // Pomalý internet: kým sa ukladá, nedá sa prepísať cena, ktorá by sa potom stratila.
  z.stav.meskanie = 700;
  const ukladanie = ulozNavrh(s);
  await s.waitForTimeout(250);
  over(await s.evaluate(() => document.querySelector('.app__obsah form').inert), 'kým sa ukladá, do cien sa nedá písať');
  await ukladanie;
  z.stav.meskanie = 0;
  over((await navrh())[KLEOPATRA].ceny['ceny.0'][1] === 183, 'druhý pokus ju uloží');

  // Spoločná cena pre viac modelov.
  await na(s, '#cena/laurencia-3');
  over((await textObsahu(s)).includes('Spoločná cena pre 6 modelov: Laurencia 1 až 6.'), 'pri spoločnej cene povie, ktorých modelov sa týka');
  await na(s, '#cena/taky-model-nie-je');
  over((await nadpis(s)) === 'Ceny dverí', 'neznámy model ukáže zoznam');
  over(bezSietovych(chyby).length === 0, 'bez chýb v konzole', bezSietovych(chyby).slice(0, 2));
  await kontext.close();
}

// =====================================================================================
// 3. Dvaja správcovia naraz
// =====================================================================================
async function dvaja(prehliadac) {
  cast('Dvaja správcovia naraz');
  await vycisti();
  const { s, kontext, chyby } = await otvor(prehliadac, POCITAC, '#cena/kleopatra');
  await cenaVPoli(s).fill('179');
  // Druhý správca medzitým uloží inú cenu a správa si ju na pozadí načíta.
  await sprava('_uloz', { zmeny: [{ kluc: KLEOPATRA, hodnota: { ceny: { 'ceny.0': [175, 190] } }, predtym: null }] });
  await s.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await s.waitForTimeout(800);
  over((await cenaVPoli(s).inputValue()) === '179', 'rozpísaná cena sa obnovením nestratí');
  await tlacidlo(s, 'Uložiť návrh').click();
  over(await cakaj(s, 'Medzitým tu niečo zmenil iný správca'), 'cudzia zmena sa neprepíše potichu');
  over((await navrh())[KLEOPATRA].ceny['ceny.0'][1] === 190 && (await cenaVPoli(s).inputValue()) === '190', 'ukáže sa cena druhého správcu');

  await na(s, '#zverejnit');
  await sprava('_uloz', { zmeny: [{ kluc: 'model:binito-20', hodnota: { skryty: true }, predtym: null }] });
  await tlacidlo(s, 'Zverejniť 1 zmenu').click();
  over(await s.waitForFunction(() => document.querySelectorAll('.zmena').length === 2, null, { timeout: 5000 }).then(() => true, () => false), 'zverejniť sa dá len to, čo bolo na obrazovke');
  over(await cakaj(s, 'Medzitým tu niečo zmenil iný správca'), 'a povie, že to medzitým niekto zmenil');
  over((await sprava('')).cislo === 0 && (await s.locator('.zmena').count()) === 2, 'nič sa nezverejnilo a vidno obe zmeny');
  over(bezSietovych(chyby).length === 0, 'bez chýb v konzole', chyby.slice(0, 2));
  await kontext.close();
}

// =====================================================================================
// 4. Zverejnenie, priebeh, história – GitHub je napodobený
// =====================================================================================
async function zverejnenie(prehliadac, obrazovka, meno) {
  cast(`Zverejnenie – ${meno}, ${obrazovka.nazov} px`);
  await vycisti();
  await sprava('_uloz', { zmeny: [{ kluc: KLEOPATRA, hodnota: { ceny: { 'ceny.0': [175, 179] } }, predtym: null }, { kluc: 'model:binito-20', hodnota: { skryty: true }, predtym: null }] });
  const { s, kontext, chyby } = await otvor(prehliadac, obrazovka, '#dnes');
  over(await s.locator('.nav__pocet', { hasText: '2' }).waitFor({ timeout: 5000 }).then(() => true, () => false), 'počet zmien vidno v menu hneď po prihlásení');
  await s.click('a.nav[href="#web"]');
  over(await cakaj(s, '2 zmeny ešte nie sú na webe'), 'úvod záložky na ne upozorní');
  await tlacidlo(s, 'Pozrieť a zverejniť').click();
  await s.waitForSelector('.zmena');
  const obsah = await textObsahu(s);
  over(obsah.includes('175 €') && obsah.includes('179 €') && obsah.includes('Skryje sa z webu'), 'zoznam zmien');
  over(obsah.includes('Na letáku ostane stará cena') && obsah.includes('Leták Nová akcia 2: Kleopatra za 175 €, na webe bude 179 €'), 'upozorní na starú cenu na letáku', obsah);
  over((await s.locator('.wk').count()) === 1, 'náhľad karty');
  await snimka(s, `zverejnit-${obrazovka.nazov}`);

  // Zahodenie jednej zmeny.
  await s.locator('.zmena', { hasText: 'Binito 20' }).locator('button').click();
  await tlacidlo(s, 'Nechať tak').click();
  over((await s.locator('.zmena').count()) === 2, 'zahodenie sa dá rozmyslieť');
  await s.locator('.zmena', { hasText: 'Binito 20' }).locator('button').click();
  await tlacidlo(s, 'Áno, zahodiť').click();
  over(await cakaj(s, 'Zmena je zahodená'), 'zmena sa dá zahodiť');
  over(Object.keys(await navrh()).join() === KLEOPATRA, 'ostala len druhá');

  await tlacidlo(s, 'Zverejniť 1 zmenu na web').click();
  over(await cakaj(s, 'Pripravuje sa nový web'), 'po zverejnení sa ukáže priebeh');
  const [volanie] = await db('select * from net.volania order by id desc limit 1');
  over(volanie?.url.endsWith('/nasadenie.yml/dispatches') && volanie.headers.Authorization === 'Bearer vymysleny-kluc', 'GitHub dostal požiadavku');
  over((await s.locator('.nav__pocet').count()) === 0, 'číslo v menu zmizlo');
  await github(204);
  await na(s, '#historia');
  over((await textObsahu(s)).toLowerCase().includes('ešte nie je na webe'), 'história nehovorí „teraz“, kým to na webe nie je');
  await na(s, '#zverejnenie');
  naInternete(1);
  over(await cakaj(s, 'Je to na webe', 12_000), 'keď je nový web vonku, obrazovka sa sama zmení');
  over((await textObsahu(s)).includes('Zákazníci vidia 1 zmenu') && (await textObsahu(s)).includes('Kleopatra: 179 €'), 'a zhrnie, čo zákazníci vidia', await textObsahu(s));
  await snimka(s, `hotovo-${obrazovka.nazov}`);

  // Vrátenie späť.
  await tlacidlo(s, 'Vrátiť späť').click();
  over(cisty(await s.locator('dialog').innerText()).includes('Kleopatra: 179 € → 175 €'), 'pred vrátením ukáže, čo sa zmení', cisty(await s.locator('dialog').innerText()));
  await tlacidlo(s, 'Áno, vrátiť a zverejniť').click();
  over(await cakaj(s, 'Pripravuje sa nový web'), 'vrátenie sa hneď zverejňuje');
  over((await z.db.rpc('verejne_ceny')).cislo === 2 && JSON.stringify((await z.db.rpc('verejne_ceny')).upravy) === '{}', 'databáza má opäť pôvodné ceny');

  // GitHub neodpovedá správne.
  await github(500);
  over(await cakaj(s, 'Nepodarilo sa zverejniť', 12_000), 'zlyhanie služby sa povie');
  over((await textObsahu(s)).includes('Web ostal taký, ako bol'), 'aj to, že web ostal, ako bol');
  await snimka(s, `nevyslo-${obrazovka.nazov}`);
  await tlacidlo(s, 'Skúsiť znova').click();
  over(await cakaj(s, 'Pripravuje sa nový web'), '„Skúsiť znova“ požiada znova');
  over(Number((await db('select count(*) from net.volania'))[0].count) === 3, 'GitHub dostal tretiu požiadavku');
  await github(401);
  over(await cakaj(s, 'Zverejnenie teraz nejde', 12_000), 'neplatný kľúč: povie, že to teraz nejde');
  const oKluci = await textObsahu(s);
  over(oKluci.includes('Dajte vedieť Stanislavovi') && oKluci.includes('dostanú samy, zvyčajne do druhého dňa'), 'komu to povedať a že zmeny prídu samy', oKluci);
  over(!/GitHub|40[134]|error|token/i.test(oKluci), 'bez technických slov', oKluci);
  await snimka(s, `kluc-${obrazovka.nazov}`);
  await na(s, '#web');
  over((await textObsahu(s)).includes('Zverejnenie teraz nejde'), 'pripomenie to aj úvod záložky');

  // Zostavenie sa spustilo, ale nikdy neskončilo.
  await db('delete from net._http_response');
  await github(204);
  await db("update interne.web_zostavenie set kedy = now() - interval '13 minutes'");
  await s.reload({ waitUntil: 'networkidle' });
  await na(s, '#zverejnenie');
  over(await cakaj(s, 'Nepodarilo sa zverejniť'), 'po 12 minútach bez nového webu prestane čakať');
  naInternete(2);
  await s.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  over(await cakaj(s, 'Je to na webe'), 'ak to predsa príde, povie to');

  // História.
  await na(s, '#historia');
  over((await s.locator('.app__obsah li.riadok').count()) === 3 && cisty(await s.locator('.app__obsah li.riadok').first().innerText()).includes(', majiteľ'), 'história: dve zverejnenia a pôvodné ceny');
  over((await tlacidlo(s, 'Vrátiť').count()) === 1 && (await s.locator('.riadok__akcie button').count()) === 1, 'vrátiť sa dá len na iný stav, než je teraz');
  over(bezSietovych(chyby).length === 0, 'bez chýb v konzole', chyby.slice(0, 2));
  await kontext.close();
}

// =====================================================================================
// 5. Celý kruh: ceny z databázy → skutočné zostavenie → web očami zákazníka
// =====================================================================================
const ZIP = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/[ \s]+/g, ' ');
const stranka = (kam, nazov) => readFileSync(path.join(kam, nazov), 'utf8');

async function kruh(prehliadac) {
  cast('Celý kruh – skutočné zostavenie webu z databázy');
  await vycisti();
  const { s, kontext, chyby } = await otvor(prehliadac, TELEFON, '#cena/kleopatra');
  await cenaVPoli(s).fill('179');
  await ulozNavrh(s);
  await na(s, '#cena/binito-20');
  await s.click('#ukazat');
  await tlacidlo(s, 'Uložiť návrh').click();
  await s.waitForFunction(() => document.querySelector('.cakaju')?.textContent.includes('2 zmeny'));
  await s.click('.cakaju a');
  await tlacidlo(s, 'Zverejniť 2 zmeny').click();
  await cakaj(s, 'Pripravuje sa nový web');
  await github(204);

  const zostavene = await zostavZDatabazy(NOVY_WEB);
  over(zostavene.ok, 'web sa z cien v databáze zostaví', zostavene.vystup.slice(-500));
  const sklad = stranka(NOVY_WEB, 'skladom/index.html');
  const kleopatra = /<article[^>]*data-model="Kleopatra"[\s\S]*?<\/article>/.exec(sklad)?.[0] ?? '';
  over(kleopatra.includes('179,-') && !kleopatra.includes('175,-'), 'na /skladom/ stojí Kleopatra 179,-');
  over(!sklad.includes('data-model="Binito 20"') && sklad.includes('data-model="Negra pokoj"'), 'Binito 20 tam už nie je, ostatné áno');
  over(ZIP(stranka(NOVY_WEB, 'index.html')).includes('179 €'), 'nová cena je aj na hlavnej stránke');
  const dnes = new Intl.DateTimeFormat('sk', { timeZone: 'Europe/Bratislava' }).format(new Date()).replace(/\s/g, ' ');
  over(ZIP(sklad).includes(`aktualizované ${dnes}`), 'dátum aktualizácie je dnešný', ZIP(sklad).match(/aktualizované [\d. ]+/)?.[0]);
  over(ZIP(stranka(NOVY_WEB, 'katalogy/index.html')) === ZIP(stranka(DIST, 'katalogy/index.html')), 'stránka s letákmi ostala, ako bola');
  const verzia = stranka(NOVY_WEB, 'sprava/verzia.json');
  over(JSON.parse(verzia).cislo === 1 && !/kto|majiteľ|@|popis/.test(verzia), 'verzia.json má číslo zverejnenia a žiadne mená', verzia);

  // „Nasadenie“: nový web nahradí starý.
  cpSync(NOVY_WEB, DIST, { recursive: true });
  over(await cakaj(s, 'Je to na webe', 12_000), 'správa zistí, že nový web je vonku');
  const zakaznik = await kontext.newPage();
  await zakaznik.goto(`${WEB}skladom/`, { waitUntil: 'networkidle' });
  over((await zakaznik.locator('[data-model="Kleopatra"] [data-pole="cena"]').textContent()) === '179,-', 'zákazník vidí novú cenu');
  over(Number(await zakaznik.locator('[data-karta]').count()) === 164, 'a o jeden model menej');
  over(chyby.length === 0, 'bez chýb v konzole', chyby.slice(0, 2));
  await kontext.close();

  // Hraničné prípady, pri ktorých sa zostavenie nesmie pokaziť.
  await vycisti();
  const uloz = async (zmeny) => {
    await sprava('_uloz', { zmeny: Object.entries(zmeny).map(([kluc, hodnota]) => ({ kluc, hodnota, predtym: null })) });
    const w = await sprava('');
    await sprava('_zverejni', { navrh: w.navrh, cislo: w.cislo });
  };
  const data = JSON.parse(readFileSync(path.join(KOREN, 'src/data/dvere.json'), 'utf8'));
  const id = (nazov) => nazov.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  const hlavna = data.hlavnaStranka.map((p) => id(p.model));
  await uloz({
    ...Object.fromEntries(hlavna.slice(2).map((m) => [`model:${m}`, { skryty: true }])),
    'riadok:ak-11-laurencia-1-premium-st-cpl-neznamy': { dostupnost: 'objednavka' },
    'riadok:stara-ponuka': { ceny: { 'ceny.0': [100, 120] } },
  });
  const chudobny = await zostavZDatabazy(NOVY_WEB);
  over(chudobny.ok, 'skryté modely z hlavnej stránky ani neznáme úpravy zostavenie nepokazia', chudobny.vystup.slice(-500));
  over(/riadok:stara-ponuka/.test(chudobny.vystup), 'o nepoužitej úprave je záznam');
  const uvod = stranka(NOVY_WEB, 'index.html');
  over(uvod.includes('Negra pokoj') && !uvod.includes('skladom__male"') && !/data-model="Kleopatra"/.test(uvod), 'na hlavnej stránke ostali dva modely a prázdny zoznam zmizol');

  // Databáza neodpovedá: zostavenie sa musí zastaviť, starý web ostáva.
  z.stav.vypadok = true;
  rmSync(NOVY_WEB, { recursive: true, force: true });
  const bezDatabazy = await zostavZDatabazy(NOVY_WEB);
  over(!bezDatabazy.ok && bezDatabazy.vystup.includes('Zverejnené ceny sa nepodarilo načítať') && !existsSync(path.join(NOVY_WEB, 'index.html')), 'bez databázy sa web nezostaví (staré ceny sa nevrátia potichu)', bezDatabazy.vystup.slice(-300));
  z.stav.vypadok = false;
}

// =====================================================================================
// 6. Nočná kontrola
// =====================================================================================
async function noc() {
  cast('Nočná kontrola');
  await vycisti();
  const spusti = (web = WEB) =>
    new Promise((hotovo) => {
      const vystupy = path.join(KOREN, 'test-vystupy', 'github-output.txt');
      writeFileSync(vystupy, '');
      const beh = spawn(process.execPath, ['scripts/denna-kontrola.mjs'], {
        cwd: KOREN,
        env: { ...process.env, ABC_ZAZEMIE: JSON.stringify({ adresa: z.adresa, verejnyKluc: VEREJNY_KLUC }), ABC_WEB: web, ABC_PAUZA_MS: '50', GITHUB_OUTPUT: vystupy },
      });
      let text = '';
      beh.stdout.on('data', (d) => (text += d));
      beh.stderr.on('data', (d) => (text += d));
      beh.on('close', (kod) => hotovo({ kod, text, vystup: readFileSync(vystupy, 'utf8').trim() }));
    });
  const rovnake = await spusti();
  over(rovnake.kod === 0 && rovnake.vystup === '', 'keď je web aktuálny, nič nespúšťa', rovnake);
  await sprava('_uloz', { zmeny: [{ kluc: 'model:binito-20', hodnota: { skryty: true }, predtym: null }] });
  await sprava('_zverejni', { navrh: await navrh(), cislo: 0 });
  const stary = await spusti();
  over(stary.kod === 0 && stary.vystup === 'zostavit=ano', 'keď na webe chýba posledné zverejnenie, spustí zostavenie', stary);
  const nefunkcny = await spusti(`${WEB}taka-adresa-nie-je/`);
  over(nefunkcny.kod === 1 && nefunkcny.vystup === '', 'keď web neodpovie, GitHub pošle e-mail', nefunkcny);
  z.stav.vypadok = true;
  over((await spusti()).kod === 1, 'keď neodpovie databáza, tiež');
  z.stav.vypadok = false;
}

// =====================================================================================
// 7. Vzhľad na všetkých šírkach
// =====================================================================================
async function vzhlad(prehliadac, meno) {
  cast(`Vzhľad – ${meno}`);
  for (const sirka of [360, 390, 768, 1440]) {
    await vycisti();
    const { s, kontext, chyby } = await otvor(prehliadac, { nazov: String(sirka), viewport: { width: sirka, height: 900 }, deviceScaleFactor: 2 });
    const skontroluj = async (nazov) => {
      const r = await s.evaluate(kontrolaRozlozenia, { koren: '.app__obsah' });
      over((await pretecenie(s)) <= 0 && r.length === 0, `${sirka}: ${nazov}`, r.slice(0, 3));
      const nizke = await s.$$eval('.app__obsah :is(a, button, summary, input:not([type=checkbox], [type=radio]), select, label.volba)', (p) =>
        p.filter((e) => e.offsetParent && !e.closest('p') && e.getBoundingClientRect().height < 43.5).map((e) => e.textContent.trim() || e.type));
      over(nizke.length === 0, `${sirka}: ${nazov}: všetko je dosť veľké na prst`, nizke.slice(0, 4));
      await s.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      const schovane = await s.evaluate(() => {
        const lista = [...document.querySelectorAll('.app__nav, .cakaju')].filter((e) => getComputedStyle(e).position === 'fixed').map((e) => e.getBoundingClientRect().top);
        return document.querySelector('.app__obsah').lastElementChild.getBoundingClientRect().bottom > Math.min(...lista, Infinity);
      });
      over(!schovane, `${sirka}: ${nazov}: spodok nie je schovaný pod menu ani pásom`);
      await s.evaluate(() => window.scrollTo(0, 0));
    };
    await skontroluj('úvod bez zmien');
    await sprava('_uloz', {
      zmeny: [
        { kluc: KLEOPATRA, hodnota: { ceny: { 'ceny.0': [175, 1790] }, stitok: true, dostupnost: 'objednavka', skryte: ['dub-wotan', 'biela'] }, predtym: null },
        ...['decorato-10', 'nemezia-14', 'binito-20', 'porta-decor-p'].map((m) => ({ kluc: `model:${m}`, hodnota: { skryty: true }, predtym: null })),
      ],
    });
    await s.reload({ waitUntil: 'networkidle' });
    await s.waitForSelector('.karta--nova');
    await skontroluj('úvod so zmenami');
    for (const hash of ['ceny/skladom', 'ceny/zmenene', 'cena/kleopatra', 'cena/laurencia-1', 'cena/norma-decor-1', 'cena/decorato-10', 'cena/extreme-rc3', 'zverejnit']) {
      await na(s, `#${hash}`);
      await s.evaluate(() => document.querySelectorAll('details').forEach((d) => (d.open = true)));
      await skontroluj(hash);
    }
    await snimka(s, `zverejnit-vela-${sirka}`);
    await na(s, '#cena/norma-decor-1');
    for (let i = 0; i < (await s.locator('.cena-pole input').count()); i++) await cenaVPoli(s, i).fill(i % 2 ? 'abc' : '9999');
    await tlacidlo(s, 'Uložiť návrh').click();
    await skontroluj('všetky ceny s chybou');
    const w = await sprava('');
    await sprava('_zverejni', { navrh: w.navrh, cislo: 0, popis: 'Dlhý popis zmeny, ktorý sa musí zmestiť aj na úzky telefón bez pretekania, '.repeat(4) });
    await s.reload({ waitUntil: 'networkidle' });
    await na(s, '#zverejnenie');
    await s.waitForSelector('.kroky');
    await skontroluj('priebeh');
    await na(s, '#historia');
    await skontroluj('história');
    over(chyby.length === 0, `${sirka}: bez chýb v konzole`, chyby.slice(0, 2));
    await kontext.close();
  }
  {
    await vycisti();
    const { s, kontext } = await otvor(prehliadac, TELEFON, '#web', { reducedMotion: 'reduce' });
    await sprava('_uloz', { zmeny: [{ kluc: 'model:binito-20', hodnota: { skryty: true }, predtym: null }] });
    await sprava('_zverejni', { navrh: await navrh(), cislo: 0 });
    await s.reload({ waitUntil: 'networkidle' });
    await na(s, '#zverejnenie');
    await s.waitForSelector('.kroky');
    over((await s.evaluate(() => document.getAnimations().filter((a) => a.effect.getComputedTiming().duration > 50).length)) === 0, 'pri vypnutých animáciách sa nič netočí');
    await kontext.close();
  }
}

/** Keď sa údaje nedajú načítať. */
async function vypadok(prehliadac) {
  cast('Výpadok pri otvorení');
  await vycisti();
  const { s, kontext } = await otvor(prehliadac, TELEFON, '#dnes');
  z.stav.vypadok = true;
  await s.evaluate(() => caches?.keys?.().catch(() => null));
  await na(s, '#web');
  const povie = await cakaj(s, 'Ceny sa nepodarilo načítať');
  over(povie, 'povie, že sa ceny nenačítali', await textObsahu(s));
  z.stav.vypadok = false;
  await tlacidlo(s, 'Skúsiť znova').click();
  over(await cakaj(s, '23 modelov skladom'), '„Skúsiť znova“ ich načíta');
  await kontext.close();
}

// =====================================================================================

const chrome = await chromium.launch({ channel: 'chrome' });
const safari = await webkit.launch();
const CASTI = {
  zoznam: () => zoznam(chrome, POCITAC, 'Chrome'),
  'zoznam-safari': () => zoznam(safari, TELEFON, 'Safari'),
  formular: () => formular(chrome, POCITAC, 'Chrome'),
  'formular-safari': () => formular(safari, TELEFON, 'Safari'),
  dvaja: () => dvaja(chrome),
  vypadok: () => vypadok(chrome),
  zverejnenie: () => zverejnenie(chrome, POCITAC, 'Chrome'),
  'zverejnenie-safari': () => zverejnenie(safari, TELEFON, 'Safari'),
  vzhlad: () => vzhlad(chrome, 'Chrome'),
  'vzhlad-safari': () => vzhlad(safari, 'Safari'),
  noc,
  kruh: () => kruh(chrome),
};
const vybrane = process.argv.slice(2);
try {
  for (const [nazov, spusti] of Object.entries(CASTI)) {
    if (vybrane.length > 0 && !vybrane.includes(nazov)) continue;
    try {
      await spusti();
    } catch (chyba) {
      over(false, 'skúška dobehla do konca', String(chyba.stack).slice(0, 600));
    }
  }
} finally {
  await chrome.close();
  await safari.close();
  webServer.close();
  await z.zastav();
}
console.log(problemy.length === 0 ? `\nVŠETKO V PORIADKU – ${vPoriadku} kontrol.` : `\n${problemy.length} PROBLÉMOV, ${vPoriadku} v poriadku:\n- ${problemy.join('\n- ')}`);
process.exit(problemy.length === 0 ? 0 : 1);
