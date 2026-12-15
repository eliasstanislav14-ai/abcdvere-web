/**
 * KONTROLA KATALÓGOV A LETÁKOV V SPRÁVE WEBU – od výberu súboru až po nový web.
 *
 * Všetko beží v tomto počítači: skúšobná databáza, skúšobné úložisko súborov, správa aj zostavenie
 * webu. Nahrávajú sa skutočné katalógy z public/katalogy/. Pôvodný, nezmenšený Akciový katalóg
 * a katalógy, pri ktorých sa žiada potvrdenie (ceny v zlotých, Invado), sú len v priečinku podklady/,
 * ktorý nie je na GitHube; bez neho sa ich skúška preskočí.
 *
 * Beží v Chrome (počítač) aj v jadre Safari (telefón).
 *
 * Spustenie:  npm run kontrola-katalogy               (všetko, asi 10 minút)
 *             npm run kontrola-katalogy -- vymena     (len vybrané časti, názvy sú dole v súbore)
 * Výstup:     snímky `katalogy-*.png` v test-vystupy/snimky/
 */
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { velkostText } from '../src/lib/katalogy-upravy.ts';
import { otvorPdf } from './lib/pdf.mjs';
import { kontrolaFokusu } from './lib/rozlozenie.mjs';
import {
  bezSietovych, cakaj, cast, cisty, db, github, kontrolaVzhladu, na, nadpis, navrh, otvor, over, POCITAC, snimka as odfot, sprava, spustCasti, TELEFON,
  textObsahu, tlacidlo, ulozNavrh, vycisti, WEB, z,
} from './lib/skuska-webu.mjs';
import { DIST, KOREN, zostavZDatabazy } from './zazemie/zostav.mjs';

const snimka = (s, nazov) => odfot(s, `katalogy-${nazov}`);
const NOVY_WEB = path.join(KOREN, 'test-vystupy', 'dist-nove-katalogy');
const DOCASNE = path.join(KOREN, 'test-vystupy', 'subory-na-skusku');
const pdf = (nazov) => path.join(KOREN, 'public', 'katalogy', nazov);
const podklad = (nazov) => path.join(KOREN, 'podklady', 'katalogy + logo', nazov);
const POVODNY = podklad('Akciovy-katalog-10_26-4.pdf');
const VELKY = existsSync(POVODNY) ? POVODNY : pdf('akciovy-katalog-2026-10.pdf');
// Na skúšky prerušenia treba súbor, ktorý sa nahráva po viacerých 6 MB kusoch.
const NA_PRERUSENIE = existsSync(podklad('Katalog-skladoviek-2026-1.pdf')) ? podklad('Katalog-skladoviek-2026-1.pdf') : pdf('erkado-vnutorne-dvere-2026-2027.pdf');
const velkost = (subor) => velkostText(readFileSync(subor).length);
const MALY = pdf('gealan-letak.pdf');
const GEALAN = existsSync(podklad('Leták_Gealan_SK.pdf')) ? podklad('Leták_Gealan_SK.pdf') : MALY;
const { ulozisko } = z.stav;
const { subory } = ulozisko;

// --- Súbory na skúšku ---
mkdirSync(DOCASNE, { recursive: true });
const docasny = (nazov, obsah) => {
  const kam = path.join(DOCASNE, nazov);
  writeFileSync(kam, obsah);
  return kam;
};
const OBROVSKY = docasny('obrovsky.pdf', Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(52 * 1048576, 32)]));
const POKAZENY = docasny('pokazeny.pdf', Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(5000, 65)]));
const TEXT = docasny('cennik.pdf', 'toto je obyčajný text');
// Kópia, lebo jadro Safari na Windowse občas neprečíta súbor s časom uloženia na celú sekundu.
const kopia = (subor) => {
  const kam = path.join(DOCASNE, path.basename(subor));
  if (existsSync(subor)) {
    cpSync(subor, kam);
    utimesSync(kam, 1.7e9 + 0.4, 1.7e9 + 0.4);
  }
  return kam;
};
const POLSKY = kopia(podklad('Defendoor-2026-PL-NEZVEREJNOVAT.pdf'));
const INVADO = kopia(podklad('invado_czsk_2026_net-19.11.2026.pdf'));
// Fotka z telefónu: otočená a s údajom, kde vznikla.
const FOTKA = docasny(
  'fotka.jpg',
  await sharp({ create: { width: 2600, height: 1800, channels: 3, background: '#2c6e49' } })
    .withMetadata({ orientation: 6 })
    .withExifMerge({ IFD0: { Make: 'Telefon' }, IFD3: { GPSLatitude: '49/1 0/1 0/1', GPSLatitudeRef: 'N' } })
    .jpeg()
    .toBuffer(),
);

/** Vyberie súbor tak, ako to spraví človek cez tlačidlo. */
const vyber = (s, subor) => s.locator('input[type=file]').setInputFiles(subor);
const nahrate = (s, cas = 60_000) => cakaj(s, 'Súbor je nahratý', cas);
const percent = (s, kolko) => s.waitForFunction((k) => Number(document.querySelector('[role=progressbar]')?.getAttribute('aria-valuenow')) > k, kolko, { timeout: 40_000 });
const riadok = (s, text) => s.locator('a.riadok', { hasText: text });
const spinac = (s) => s.locator('#ukazat');
const nadpisJe = (s, text) => s.waitForFunction((t) => document.querySelector('h1')?.textContent === t, text, { timeout: 6000 });
/** Obrázky, ktoré sa neukázali. */
const bezObrazka = (s) => s.$$eval('.app__obsah img', (o) => o.filter((i) => !(i.complete && i.naturalWidth > 0)).length);
const pockajNaObrazky = (s) =>
  s.waitForFunction(() => [...document.querySelectorAll('.app__obsah img')].every((i) => i.complete && i.naturalWidth > 0), null, { timeout: 8000 }).catch(() => null);
const dveObalky = (s) => s.waitForFunction(() => document.querySelectorAll('.vymena img').length === 2, null, { timeout: 15_000 });

// =====================================================================================
// 1. Zoznam katalógov
// =====================================================================================
async function zoznam(prehliadac, obrazovka, meno) {
  cast(`Zoznam katalógov – ${meno}, ${obrazovka.nazov} px`);
  await vycisti();
  const { s, kontext, chyby } = await otvor(prehliadac, obrazovka);
  over((await textObsahu(s)).includes('9 katalógov a 4 letáky'), 'úvod záložky s počtom katalógov', await textObsahu(s));
  await s.click('a.riadok[href="#katalogy"]');
  await s.waitForSelector('.mini--obalka');
  await pockajNaObrazky(s);
  over((await nadpis(s)) === 'Katalógy a letáky', 'otvorí sa zoznam');
  const skupiny = await s.locator('h2.skupina').allTextContents();
  over(skupiny.join() === 'Letáky,Najpredávanejšie,Interiérové dvere,Vchodové dvere a okná', 'skupiny ako na webe', skupiny);
  const text = async (ktory) => cisty(await riadok(s, ktory).innerText());
  over((await text('Akciové letáky')) === 'Akciové letáky Nová akcia 1 až 4', 'riadok letákov', await text('Akciové letáky'));
  over((await text('Akciový katalóg')) === 'Akciový katalóg 2026/10, 48 strán, 14 MB', 'riadok katalógu', await text('Akciový katalóg'));
  over((await text('Invado')).toLowerCase() === 'invado čaká na súhlas výrobcu nie je na webe', 'Invado čaká na súhlas', await text('Invado'));
  over((await s.locator('a.riadok').count()) === 11 && (await bezObrazka(s)) === 0, '11 riadkov, všetky obálky sú vidieť', [await s.locator('a.riadok').count(), await bezObrazka(s)]);
  await snimka(s, `zoznam-${obrazovka.nazov}`);
  await riadok(s, 'Invado').click();
  over((await cakaj(s, 'Treba písomný súhlas výrobcu')) && (await textObsahu(s)).includes('Pred zverejnením potvrdíte, že ho máte.') && (await tlacidlo(s, 'Vybrať PDF').count()) === 1, 'pri Invade povie, čo treba, a dá sa nahrať', await textObsahu(s));
  over((await tlacidlo(s, 'Posunúť').count()) === 0, 'kým na webe nie je, nie je čo posúvať');
  await tlacidlo(s, 'Uložiť návrh').click();
  over((await cakaj(s, 'Vyberte súbor PDF.')) && Object.keys(await navrh()).length === 0, 'bez súboru sa uložiť nedá');
  await na(s, '#katalog/taky-nie-je');
  over((await nadpis(s)) === 'Katalógy a letáky', 'neznámy katalóg ukáže zoznam');
  over(chyby.length === 0, 'bez chýb v konzole', chyby.slice(0, 2));
  await kontext.close();
}

// =====================================================================================
// 2. Výmena katalógu za nové vydanie
// =====================================================================================
async function vymena(prehliadac, obrazovka, meno) {
  cast(`Výmena katalógu – ${meno}, ${obrazovka.nazov} px`);
  await vycisti();
  const { s, kontext, chyby } = await otvor(prehliadac, obrazovka, '#katalog/akciovy-katalog');
  over((await textObsahu(s)).startsWith('Akciový katalóg Na webe je vydanie 2026/10.'), 'povie, čo je na webe', (await textObsahu(s)).slice(0, 80));
  over((await textObsahu(s)).includes('Ceny dverí sa tým nezmenia. Na webe ostanú ceny z vydania 2026/10.'), 'upozorní, že ceny sa tým nezmenia');
  await snimka(s, `detail-${obrazovka.nazov}`);
  await tlacidlo(s, 'Uložiť návrh').click();
  over(await cakaj(s, 'Nič sa nezmenilo'), 'bez zmeny sa nič neukladá');

  // Skutočný katalóg s 35 MB; spomalené, aby bolo vidno priebeh.
  ulozisko.kusMs = 1500;
  await vyber(s, VELKY);
  over(await cakaj(s, 'Nahráva sa', 40_000), 'po kontrole sa začne nahrávať');
  await percent(s, 25);
  over(new RegExp(`Nahráva sa, \\d+(,\\d)? z ${velkost(VELKY)}`).test(cisty(await s.locator('.nahrava').textContent())), 'ukazuje, koľko je hotové', await s.locator('.nahrava').textContent());
  await snimka(s, `nahrava-${obrazovka.nazov}`);
  await tlacidlo(s, 'Uložiť návrh').click();
  over((await cakaj(s, 'Počkajte, kým sa súbor nahrá celý')) && Object.keys(await navrh()).length === 0, 'kým sa nahráva, návrh sa neuloží');
  over(await nahrate(s), 'nahrá sa celý');
  over((await textObsahu(s)).includes('Pri zverejnení sa sám zmenší'), 'povie, že sa zmenší sám');
  ulozisko.kusMs = 0;
  const [ulozenePdf, ulozenaObalka] = ['.pdf', '.jpg'].map((p) => [...subory.keys()].find((k) => k.endsWith(p)));
  over(subory.get(ulozenePdf)?.equals(readFileSync(VELKY)), 'v úložisku je presne ten istý súbor');
  over(ulozisko.kusy.length === Math.ceil(readFileSync(VELKY).length / (6 * 1048576)), 'nahral sa po kusoch', ulozisko.kusy);
  const obalka = await sharp(subory.get(ulozenaObalka)).metadata();
  over(obalka.width === 900 && obalka.format === 'jpeg' && ulozenaObalka.replace('.jpg', '') === ulozenePdf.replace('.pdf', ''), 'k nemu obálka 900 px', obalka);
  over((await textObsahu(s)).includes(`Nový súbor 48 strán, ${velkost(VELKY)}`), 'počet strán a veľkosť prečítal z PDF');

  // Zabudnuté vydanie.
  await tlacidlo(s, 'Uložiť návrh').click();
  over(await cakaj(s, 'Ostáva vydanie 2026/10?'), 'opýta sa na zabudnuté vydanie');
  await tlacidlo(s, 'Opraviť vydanie').click();
  await s.waitForTimeout(100);
  over((await s.evaluate(() => document.activeElement?.value)) === '2026/10', 'a vráti sa do políčka');
  await s.getByLabel('Vydanie alebo rok').fill(' 2027/03 ');
  await ulozNavrh(s);
  const ulozene = (await navrh())['katalog:akciovy-katalog'];
  over(ulozene?.rok === '2027/03' && ulozene.subor.strany === 48 && ulozene.subor.bajty === readFileSync(VELKY).length && !('pozor' in ulozene.subor) && !('nazov' in ulozene) && !('popis' in ulozene), 'v návrhu je len to, čo sa zmenilo', ulozene);
  over((await textObsahu(s)).includes('Na webe je vydanie 2026/10.') && (await s.locator('.cakaju').innerText()).includes('1 zmena ešte nie je na webe'), 'na webe je stále staré vydanie');
  await pockajNaObrazky(s);
  over((await bezObrazka(s)) === 0 && (await s.locator('.vymena img').count()) === 2, 'vedľa seba sú obe obálky');
  await snimka(s, `ulozene-${obrazovka.nazov}`);

  // Po novom otvorení správy sa obálka dotiahne zo zamknutého úložiska.
  await s.reload({ waitUntil: 'networkidle' });
  await na(s, '#katalogy');
  await s.waitForSelector('.mini--obalka');
  await pockajNaObrazky(s);
  const vZozname = cisty(await riadok(s, 'Akciový katalóg').innerText());
  over(vZozname.toLowerCase() === `akciový katalóg 2027/03, 48 strán, ${velkost(VELKY)} nové pdf čaká`.toLowerCase() && (await bezObrazka(s)) === 0, 'v zozname čaká nové PDF aj s obálkou', vZozname);

  // Odchod s nahratým, ale neuloženým súborom.
  await riadok(s, 'Katalóg skladoviek').click();
  await s.waitForSelector('#vybrat-subor');
  await vyber(s, MALY);
  over(await nahrate(s), 'menší katalóg sa nahrá tiež');
  await s.click('.app__hore a.spat');
  over(await cakaj(s, 'Zmeny ešte nie sú uložené'), 'odchod bez uloženia sa najprv opýta');
  await tlacidlo(s, 'Odísť bez uloženia').click();
  await s.waitForSelector('a.riadok');
  over(Object.keys(await navrh()).length === 1, 'neuložený súbor sa do návrhu nedostal');
  over(chyby.length === 0, 'bez chýb v konzole', chyby.slice(0, 2));
  await kontext.close();
}

// =====================================================================================
// 3. Súbory, ktoré na web nemôžu
// =====================================================================================
async function zle(prehliadac, obrazovka, meno) {
  cast(`Zlé súbory – ${meno}, ${obrazovka.nazov} px`);
  await vycisti();
  const { s, kontext, chyby } = await otvor(prehliadac, obrazovka, '#katalog/akciovy-katalog');
  const skus = async (subor, nadpisChyby, ...texty) => {
    if (!existsSync(subor)) return console.log(`  – preskočené: ${path.basename(subor)} nie je v počítači`);
    await vyber(s, subor);
    const ukazalo = await s.locator('.varovanie--cervene h2', { hasText: nadpisChyby }).waitFor({ timeout: 60_000 }).then(() => true, () => false);
    const obsah = await textObsahu(s);
    over(ukazalo && [...texty, 'Na webe ostáva katalóg 2026/10.'].every((t) => obsah.includes(t)), `${path.basename(subor)}: ${nadpisChyby}`, obsah.slice(0, 500));
    over(subory.size === 0, 'nič sa nenahralo', [...subory.keys()]);
  };
  await skus(OBROVSKY, 'Súbor je príliš veľký', 'Má 52 MB, najviac môže mať 50 MB');
  await skus(TEXT, 'Toto nie je PDF', 'Katalóg musí byť súbor PDF');
  await skus(POKAZENY, 'PDF sa nedá otvoriť', 'poškodený alebo zamknutý heslom');
  await skus(FOTKA, 'Toto nie je PDF');
  await snimka(s, `zly-subor-${obrazovka.nazov}`);
  await tlacidlo(s, 'Uložiť návrh').click();
  over((await cakaj(s, 'Nič sa nezmenilo')) && Object.keys(await navrh()).length === 0, 'v návrhu nič nie je');
  const [vybratie] = await Promise.all([s.waitForEvent('filechooser', { timeout: 5000 }), tlacidlo(s, 'Vybrať iný súbor').click()]);
  await vybratie.setFiles(MALY);
  over(await nahrate(s), 'po „Vybrať iný súbor“ sa dobrý súbor nahrá');

  // Leták, ktorý nie je obrázok.
  await na(s, '#letak/l1');
  await tlacidlo(s, 'Odísť bez uloženia').click();
  await nadpisJe(s, 'Nová akcia 1');
  await vyber(s, docasny('letak.doc', 'text'));
  over(await cakaj(s, 'Leták musí byť obrázok (JPG alebo PNG) alebo PDF.'), 'leták z iného súboru odmietne');
  over(bezSietovych(chyby).length === 0, 'bez chýb v konzole', chyby.slice(0, 2));
  await kontext.close();
}

// =====================================================================================
// 3b. Ceny v zlotých a súhlas výrobcu: upozorní, pýta sa, ale nezakáže
// =====================================================================================
const otazka = async (s) => cisty(await s.locator('dialog[open]').innerText({ timeout: 6000 }));
async function potvrdenie(prehliadac, obrazovka, meno) {
  cast(`Potvrdenie pred zverejnením – ${meno}, ${obrazovka.nazov} px`);
  if (!existsSync(POLSKY) || !existsSync(INVADO)) return console.log('  – preskočené: katalógy z priečinka podklady/ nie sú v počítači');
  await vycisti();
  const { s, kontext, chyby } = await otvor(prehliadac, obrazovka, '#novy-katalog');
  const cervene = async () => (await s.locator('.varovanie--cervene h2:visible').allTextContents()).join();
  await vyber(s, POLSKY);
  over(await nahrate(s), 'katalóg s cenami v zlotých sa nahrá');
  over((await cervene()) === 'Tento katalóg má ceny v zlotých' && (await textObsahu(s)).includes('Zákazníci ich uvidia.'), 'a hneď upozorní', await textObsahu(s));
  await snimka(s, `zlote-${obrazovka.nazov}`);
  await vyber(s, MALY);
  await nahrate(s);
  over((await cervene()) === '', 'pri inom súbore upozornenie zmizne');
  await vyber(s, POLSKY);
  await nahrate(s);
  await s.getByLabel('Názov').fill('Defendoor');
  await s.getByLabel('Vydanie alebo rok').fill('2026');
  await ulozNavrh(s);
  await na(s, '#katalog/defendoor');
  over((await cervene()) === 'Tento katalóg má ceny v zlotých', 'upozornenie ostane pri katalógu, aj keď sa k nemu vráti');

  await na(s, '#katalog/invado');
  await vyber(s, INVADO);
  over((await nahrate(s)) && (await cervene()) === 'Treba písomný súhlas výrobcu', 'Invado sa nahrá tiež', await cervene());
  await ulozNavrh(s);
  const n = await navrh();
  over(n['katalog:defendoor'].subor.pozor.join() === 'zlote' && n['katalog:invado'].subor.pozor.join() === 'suhlas' && !('skryty' in n['katalog:invado']), 'v návrhu je, čo treba potvrdiť', n);

  await na(s, '#zverejnit');
  over((await textObsahu(s)).includes('Má ceny v zlotých, zákazníci ich uvidia.') && (await textObsahu(s)).includes('Treba písomný súhlas výrobcu.'), 'pripomenie to aj zoznam zmien', await textObsahu(s));
  const verzia = async () => (await sprava('')).cislo;
  const zverejnit = () => tlacidlo(s, 'Zverejniť 2 zmeny na web').click();
  const otazky = { invado: 'Máte písomný súhlas výrobcu? Invado', zlote: 'Tento katalóg má ceny v zlotých Defendoor 2026 Zákazníci ich uvidia. Naozaj zverejniť?' };
  const odpovedz = async (text) => { await s.locator('dialog[open] button', { hasText: text }).click(); await s.waitForTimeout(150); };
  await zverejnit();
  const prva = await otazka(s);
  const zlotePrve = prva.startsWith(otazky.zlote);
  over(zlotePrve || prva.startsWith(otazky.invado), 'pred zverejnením sa opýta', prva);
  await snimka(s, `otazka-1-${obrazovka.nazov}`);
  await odpovedz(zlotePrve ? 'Nezverejniť' : 'Nemám, nezverejniť');
  over((await s.locator('dialog[open]').count()) === 0 && (await verzia()) === 0, 'na „nie“ sa nezverejní nič');
  await zverejnit();
  await otazka(s);
  await odpovedz(zlotePrve ? 'Áno, zverejniť' : 'Áno, súhlas mám');
  const druha = await otazka(s);
  over(druha.startsWith(zlotePrve ? otazky.invado : otazky.zlote) && (await verzia()) === 0, 'na druhý katalóg sa opýta zvlášť', druha);
  await snimka(s, `otazka-2-${obrazovka.nazov}`);
  await s.keyboard.press('Escape');
  await s.waitForTimeout(150);
  over((await verzia()) === 0 && Object.keys(await navrh()).length === 2, 'aj Esc znamená „nie“ a návrh ostane');
  await zverejnit();
  for (const text of zlotePrve ? ['Áno, zverejniť', 'Áno, súhlas mám'] : ['Áno, súhlas mám', 'Áno, zverejniť']) {
    await otazka(s);
    await odpovedz(text);
  }
  over((await cakaj(s, 'Pripravuje sa nový web')) && (await verzia()) === 1, 'po oboch „áno“ sa zverejní');

  // Na webe už sú: ďalšia zmena sa znova nepýta, návrat na stav s nimi áno.
  await na(s, '#katalog/defendoor');
  await s.getByLabel('Krátky popis').fill('Vchodové dvere').catch(() => null);
  await spinac(s).click();
  await ulozNavrh(s);
  await na(s, '#zverejnit');
  await tlacidlo(s, 'Zverejniť').click();
  await s.waitForTimeout(400);
  over((await s.locator('dialog[open]').count()) === 0 && (await verzia()) === 2, 'skrytie sa už na nič nepýta', await verzia());
  await na(s, '#historia');
  await s.waitForSelector('.app__obsah li.riadok');
  await s.locator('.app__obsah li.riadok', { hasText: 'Defendoor' }).getByRole('button').first().click();
  await odpovedz('Áno, vrátiť a zverejniť');
  over((await otazka(s)).startsWith(otazky.zlote), 'pri návrate na stav s týmto katalógom sa opýta znova', await otazka(s));
  await odpovedz('Áno, zverejniť');
  await s.waitForTimeout(400);
  over((await verzia()) === 3, 'a vráti ho');
  over(chyby.length === 0, 'bez chýb v konzole', chyby.slice(0, 2));
  await kontext.close();
}

// =====================================================================================
// 3c. PDF, ktoré ostalo veľké aj po zmenšení
// =====================================================================================
async function velky(prehliadac, obrazovka, meno) {
  cast(`Veľký súbor – ${meno}, ${obrazovka.nazov} px`);
  await vycisti();
  const cesta = 'katalog/00000000-0000-4000-8000-000000000008';
  for (const meno of [`${cesta}.pdf`, `${cesta}.jpg`]) await db("insert into storage.objects (bucket_id, name) values ('katalogy', $1)", meno);
  subory.set(`${cesta}.jpg`, await sharp(FOTKA).resize({ width: 900 }).jpeg().toBuffer());
  await sprava('_uloz', { zmeny: [{ kluc: 'katalog:gealan-letak', hodnota: { subor: { cesta, strany: 12, bajty: 40 * 1048576 } }, predtym: null }] });
  const w = await sprava('');
  await sprava('_zverejni', { navrh: w.navrh, cislo: w.cislo });
  const { s, kontext, chyby } = await otvor(prehliadac, obrazovka, '#katalog/gealan-letak');
  over(!(await textObsahu(s)).includes('Tento súbor je veľký'), 'kým nový web nie je hotový, veľkosť po zmenšení nepozná a nehlási nič');
  // Nový web je vonku a povie, že súbor má po zmenšení stále 31 MB.
  const subor = path.join(DIST, 'sprava', 'katalogy.json');
  const povodny = readFileSync(subor, 'utf8');
  const data = JSON.parse(povodny);
  data.udaje[cesta] = { strany: 12, bajty: 31 * 1048576 };
  writeFileSync(subor, JSON.stringify(data));
  await s.reload({ waitUntil: 'networkidle' });
  over((await cakaj(s, 'Tento súbor je veľký (31 MB)')) && (await textObsahu(s)).includes('Vypýtajte si od dodávateľa menšiu verziu na web'), 'povie, že je veľký a čo s tým', await textObsahu(s));
  await snimka(s, `velky-${obrazovka.nazov}`);
  await na(s, '#katalogy');
  over(cisty(await riadok(s, 'Gealan – leták').innerText()).toLowerCase().includes('31 mb veľký súbor'), 'vidno to aj v zozname', cisty(await riadok(s, 'Gealan – leták').innerText()));
  writeFileSync(subor, povodny);
  over(chyby.length === 0, 'bez chýb v konzole', chyby.slice(0, 2));
  await kontext.close();
}

// =====================================================================================
// 4. Výpadky počas nahrávania
// =====================================================================================
async function vypadky(prehliadac, obrazovka, meno) {
  cast(`Výpadky pri nahrávaní – ${meno}, ${obrazovka.nazov} px`);
  await vycisti();
  const { s, kontext, chyby } = await otvor(prehliadac, obrazovka, '#katalog/katalog-skladoviek');
  const SUBOR = NA_PRERUSENIE;
  const obsah = readFileSync(SUBOR);
  const cele = () => [...subory.entries()].some(([k, v]) => k.endsWith('.pdf') && v.equals(obsah));
  const poslane = () => ulozisko.kusy.reduce((a, b) => a + b, 0);

  // Krátky výpadok: pokračuje sám.
  ulozisko.kusMs = 250;
  await vyber(s, SUBOR);
  await percent(s, 20);
  ulozisko.prerus = 2;
  over((await nahrate(s)) && cele(), 'krátky výpadok prekoná sám');
  over(poslane() === obsah.length, 'nič sa neposielalo dvakrát', ulozisko.kusy);

  // Dlhý výpadok: zastaví sa a po ťuknutí pokračuje tam, kde skončil.
  subory.clear();
  ulozisko.kusy.length = 0;
  await vyber(s, SUBOR);
  await percent(s, 30);
  ulozisko.prerus = 1000;
  over(await cakaj(s, 'Nahrávanie sa prerušilo', 40_000), 'dlhý výpadok povie');
  over((await textObsahu(s)).includes('Nič sa nestratilo') && (await textObsahu(s)).includes('Na webe ostáva katalóg 2026.'), 'a upokojí', await textObsahu(s));
  await snimka(s, `prerusene-${obrazovka.nazov}`);
  ulozisko.prerus = 0;
  await tlacidlo(s, 'Pokračovať').click();
  over((await nahrate(s)) && cele(), '„Pokračovať“ ho dokončí');
  over(poslane() === obsah.length, 'pokračovalo sa tam, kde sa skončilo', ulozisko.kusy);

  // Internet sa vráti sám.
  subory.clear();
  await vyber(s, SUBOR);
  await percent(s, 30);
  ulozisko.prerus = 1000;
  await cakaj(s, 'Nahrávanie sa prerušilo', 40_000);
  ulozisko.prerus = 0;
  await s.evaluate(() => window.dispatchEvent(new Event('online')));
  over((await nahrate(s)) && cele(), 'keď sa internet vráti, pokračuje samo');

  // Odchod uprostred nahrávania.
  subory.clear();
  ulozisko.kusMs = 1500;
  await vyber(s, SUBOR);
  await percent(s, 5);
  await na(s, '#katalogy');
  over(await cakaj(s, 'Zmeny ešte nie sú uložené'), 'odchod uprostred nahrávania sa opýta');
  await tlacidlo(s, 'Odísť bez uloženia').click();
  await s.waitForTimeout(7000);
  over(![...subory.keys()].some((k) => k.endsWith('.pdf')), 'a nahrávanie sa naozaj zastaví', [...subory.keys()]);
  over(bezSietovych(chyby).length === 0, 'bez chýb v konzole', bezSietovych(chyby).slice(0, 2));
  await kontext.close();

  // Prihlásenie vyprší uprostred nahrávania (tu po 3 sekundách, naozaj po hodine).
  await vycisti();
  z.stav.platnostS = 3;
  const { s: s2, kontext: kontext2 } = await otvor(prehliadac, obrazovka, '#katalog/katalog-skladoviek');
  ulozisko.kusMs = 1500;
  await vyber(s2, SUBOR);
  await percent(s2, 1);
  z.stav.volania.length = 0;
  over((await nahrate(s2)) && cele(), 'nahrávanie prežije aj vypršané prihlásenie');
  over(z.stav.volania.includes('/auth/v1/token'), 'prihlásenie sa pri tom naozaj obnovilo', z.stav.volania);
  await kontext2.close();
}

// =====================================================================================
// 5. Skrytie, poradie, nový katalóg
// =====================================================================================
async function upravy(prehliadac, obrazovka, meno) {
  cast(`Skrytie, poradie a nový katalóg – ${meno}, ${obrazovka.nazov} px`);
  await vycisti();
  const { s, kontext, chyby } = await otvor(prehliadac, obrazovka, '#katalog/gealan-letak');
  over((await textObsahu(s)).includes('2. miesto z 6 v skupine Vchodové dvere a okná'), 'vidno, koľký je v skupine', await textObsahu(s));
  await tlacidlo(s, 'Posunúť vyššie').click();
  over((await textObsahu(s)).includes('1. miesto z 6') && (await tlacidlo(s, 'Posunúť vyššie').count()) === 0, 'posunie sa na prvé miesto');
  await spinac(s).click();
  await s.getByLabel('Názov').fill('');
  await tlacidlo(s, 'Uložiť návrh').click();
  over((await cakaj(s, 'Napíšte názov katalógu.')) && (await s.evaluate(kontrolaFokusu)) === '', 'prázdny názov neprejde');
  await s.getByLabel('Názov').fill('Gealan   leták');
  await ulozNavrh(s);
  const n = await navrh();
  over(n['katalog:gealan-letak']?.nazov === 'Gealan leták' && n['katalog:gealan-letak'].skryty === true, 'skrytie a názov sú v návrhu', n);
  over(Object.entries(n).some(([k, v]) => k.startsWith('poradie:') && v.ids[0] === 'gealan-letak'), 'aj nové poradie', n);
  // Všetko späť – v návrhu nesmie nič ostať.
  await s.getByLabel('Názov').fill('Gealan – leták');
  await spinac(s).click();
  await tlacidlo(s, 'Posunúť nižšie').click();
  await ulozNavrh(s);
  over(Object.keys(await navrh()).length === 0 && (await s.locator('.cakaju').count()) === 0, 'keď sa všetko vráti späť, nie je čo zverejniť', await navrh());

  // Nový katalóg.
  await na(s, '#katalogy');
  await tlacidlo(s, 'Pridať katalóg').click();
  await nadpisJe(s, 'Pridať katalóg');
  await tlacidlo(s, 'Uložiť návrh').click();
  over(await cakaj(s, 'Vyberte súbor PDF.'), 'bez súboru sa pridať nedá');
  await vyber(s, MALY);
  over(await nahrate(s), 'súbor nového katalógu sa nahrá');
  await tlacidlo(s, 'Uložiť návrh').click();
  over(await cakaj(s, 'Napíšte názov katalógu.'), 'bez názvu tiež nie');
  await s.getByLabel('Názov').fill('Gealan – leták');
  await s.getByLabel('Vydanie alebo rok').fill('2027');
  await s.selectOption('select', { label: 'Interiérové dvere' });
  await s.getByLabel('Sú v ňom dvere').uncheck();
  await snimka(s, `novy-${obrazovka.nazov}`);
  await ulozNavrh(s);
  await nadpisJe(s, 'Katalógy a letáky');
  const novy = (await navrh())['katalog:gealan-letak-2'];
  over(novy?.novy.dvere === false && novy.rok === '2027' && novy.subor.strany === 12, 'rovnaký názov dostane vlastné označenie', await navrh());
  const blok = s.locator('section', { has: s.locator('h2', { hasText: 'Interiérové dvere' }) });
  over((await blok.innerText()).toLowerCase().includes('nový katalóg čaká'), 'v zozname je vo svojej skupine', await blok.innerText());
  over(chyby.length === 0, 'bez chýb v konzole', chyby.slice(0, 2));
  await kontext.close();
}

// =====================================================================================
// 6. Letáky
// =====================================================================================
async function letaky(prehliadac, obrazovka, meno) {
  cast(`Letáky – ${meno}, ${obrazovka.nazov} px`);
  await vycisti();
  const { s, kontext, chyby } = await otvor(prehliadac, obrazovka, '#letaky');
  await pockajNaObrazky(s);
  const letak = (text) => s.locator('.letaky > li', { hasText: text });
  over((await s.locator('.letaky > li').count()) === 4 && (await bezObrazka(s)) === 0, 'štyri letáky');
  over(cisty(await letak('Nová akcia 1').innerText()).startsWith('Nová akcia 1 Negra pokoj 245 €, Iza pokoj 215 €'), 'pri letáku je, čo na ňom stojí', cisty(await letak('Nová akcia 1').innerText()));
  await snimka(s, `letaky-${obrazovka.nazov}`);
  await letak('Nová akcia 4').getByRole('button', { name: 'Skryť' }).click();
  await letak('Nová akcia 4').getByText('skrytý', { exact: true }).waitFor({ timeout: 5000 });
  over(JSON.stringify(await navrh()) === '{"letak:l4":{"skryty":true}}', 'skryť sa dá jedným ťuknutím', await navrh());
  await letak('Nová akcia 4').getByRole('button', { name: 'Ukázať' }).click();
  await s.waitForFunction(() => !document.querySelector('.cakaju'));
  over(Object.keys(await navrh()).length === 0, 'a vrátiť tiež');

  // Výmena za fotku z telefónu.
  await letak('Nová akcia 2').getByRole('link', { name: 'Vymeniť' }).click();
  await nadpisJe(s, 'Nová akcia 2');
  await vyber(s, FOTKA);
  await dveObalky(s);
  await ulozNavrh(s);
  await s.waitForSelector('.letaky');
  const [nazov, data] = [...subory.entries()][0] ?? [];
  const udaje = await sharp(data).metadata();
  over(/^letak\/.+\.jpg$/.test(nazov) && udaje.width === 1385 && udaje.height === 2000 && !udaje.orientation, 'fotka sa otočí a zmenší', { ...udaje, exif: undefined });
  over(!udaje.exif && !data.includes('Telefon') && !data.includes('GPS'), 'a nie je v nej, kde a čím bola odfotená');
  await pockajNaObrazky(s);
  over(cisty(await letak('Nová akcia 2').innerText()).toLowerCase().startsWith('nová akcia 2 nový obrázok čaká') && (await bezObrazka(s)) === 0, 'pri novom letáku už nie sú staré ceny', cisty(await letak('Nová akcia 2').innerText()));

  // Nový leták z viacstranového PDF.
  await tlacidlo(s, 'Pridať leták').click();
  await nadpisJe(s, 'Pridať leták');
  await tlacidlo(s, 'Uložiť návrh').click();
  over(await cakaj(s, 'Vyberte obrázok letáku.'), 'bez obrázka sa leták pridať nedá');
  await vyber(s, pdf('akciove-letaky-abc-dvere.pdf'));
  over(await cakaj(s, 'Ktorá strana PDF je leták?', 20_000), 'pri PDF s viac stranami sa opýta, ktorá to je');
  await s.selectOption('select', '3');
  over(await cakaj(s, 'strana 3 z 4', 15_000), 'a ukáže vybranú stranu');
  await s.getByLabel('Názov').fill('Zimná akcia');
  await snimka(s, `novy-letak-${obrazovka.nazov}`);
  await ulozNavrh(s);
  await s.waitForSelector('.letaky');
  over((await s.locator('.letaky > li').count()) === 5 && cisty(await s.locator('.letaky > li').last().innerText()).startsWith('Zimná akcia'), 'nový leták je posledný');
  await pockajNaObrazky(s);
  await snimka(s, `letaky-zmenene-${obrazovka.nazov}`);
  over(chyby.length === 0, 'bez chýb v konzole', chyby.slice(0, 2));
  await kontext.close();
}

// =====================================================================================
// Zmazanie toho, čo majiteľ sám pridal
// =====================================================================================
const NOVY_KATALOG = 'katalog:skusobny';
/** Vlastný katalóg a leták rovno v návrhu, so súbormi v úložisku. */
async function pridajVlastne() {
  const cestaK = 'katalog/00000000-0000-4000-8000-0000000000a1';
  const cestaL = 'letak/00000000-0000-4000-8000-0000000000a2';
  const obrazok = await sharp(FOTKA).resize({ width: 900 }).jpeg().toBuffer();
  const data = readFileSync(MALY);
  for (const [meno, obsah] of [[`${cestaK}.pdf`, data], [`${cestaK}.jpg`, obrazok], [`${cestaL}.jpg`, obrazok]]) {
    await db("insert into storage.objects (bucket_id, name) values ('katalogy', $1)", meno);
    subory.set(meno, obsah);
  }
  return sprava('_uloz', {
    zmeny: [
      { kluc: NOVY_KATALOG, hodnota: { novy: { skupina: 'interierove', dvere: true }, nazov: 'Skúšobný katalóg', rok: '2027', subor: { cesta: cestaK, strany: 12, bajty: data.length } }, predtym: null },
      { kluc: 'letak:n-skuska', hodnota: { novy: true, nazov: 'Skúšobná akcia', subor: { cesta: cestaL } }, predtym: null },
    ],
  });
}
async function zverejniNavrh(popis) {
  const w = await sprava('');
  return sprava('_zverejni', { navrh: w.navrh, cislo: w.cislo, popis });
}
/** Odkazy pod letákmi, ktorých text sa nezmestil do jedného riadku. */
const zlomeneOdkazy = (s) => s.$$eval('.letaky .riadok__akcie > *', (o) => o.filter((p) => { const r = document.createRange(); r.selectNodeContents(p.firstChild); return r.getClientRects().length > 1; }).map((p) => p.textContent));
const letakSkuska = (s) => s.locator('.letaky > li', { hasText: 'Skúšobná akcia' });

async function zmazanie(prehliadac, obrazovka, meno) {
  cast(`Zmazanie vlastného katalógu a letáku – ${meno}, ${obrazovka.nazov} px`);
  await vycisti();
  await pridajVlastne();
  const { s, kontext, chyby } = await otvor(prehliadac, obrazovka, '#katalog/gealan-letak');
  const zmazat = s.locator('#zmazat');
  over((await zmazat.count()) === 0 && (await textObsahu(s)).includes('Pôvodný sa zmazať nedá, dá sa len skryť.'), 'pôvodný katalóg sa zmazať nedá a je pri ňom napísané, čo s tým');
  await na(s, '#novy-katalog');
  over((await zmazat.count()) === 0 && !(await textObsahu(s)).includes('Pôvodný'), 'pri pridávaní sa o mazaní nehovorí');
  await na(s, '#letaky');
  await pockajNaObrazky(s);
  over((await s.getByRole('button', { name: 'Zmazať' }).count()) === 1 && (await letakSkuska(s).getByRole('button', { name: 'Zmazať' }).count()) === 1, 'medzi letákmi sa dá zmazať len pridaný');
  await snimka(s, `zmazat-letaky-${obrazovka.nazov}`);
  over((await zlomeneOdkazy(s)).length === 0, 'odkazy pod letákmi sa nelámu v slove', await zlomeneOdkazy(s));

  // Ešte nezverejnené: zmizne hneď a nie je čo zverejniť.
  await letakSkuska(s).getByRole('button', { name: 'Zmazať' }).click();
  over((await otazka(s)).startsWith('Zmazať leták Skúšobná akcia? Na webe ešte nebol, preto sa už nebude dať vrátiť.'), 'najprv sa opýta a povie, že sa to nedá vrátiť', await otazka(s));
  await tlacidlo(s, 'Nechať tak').click();
  over('letak:n-skuska' in (await navrh()), 'bez potvrdenia sa nič nezmaže');
  await letakSkuska(s).getByRole('button', { name: 'Zmazať' }).click();
  await tlacidlo(s, 'Áno, zmazať').click();
  over((await cakaj(s, 'Leták je zmazaný')) && (await s.locator('.letaky > li').count()) === 4 && !('letak:n-skuska' in (await navrh())), 'nezverejnený leták zmizne hneď', await navrh());
  over((await s.evaluate(() => document.activeElement?.tagName)) === 'H1', 'kurzor ostane na nadpise', await s.evaluate(() => document.activeElement?.outerHTML.slice(0, 80)));

  await na(s, '#katalog/skusobny');
  await s.getByLabel('Vydanie alebo rok').fill('2028');
  await zmazat.click();
  over((await otazka(s)).startsWith('Zmazať Skúšobný katalóg? Na webe ešte nebol'), 'pri katalógu sa tiež opýta', await otazka(s));
  await tlacidlo(s, 'Áno, zmazať').click();
  await nadpisJe(s, 'Katalógy a letáky');
  over((await cakaj(s, 'Katalóg je zmazaný')) && (await riadok(s, 'Skúšobný katalóg').count()) === 0 && Object.keys(await navrh()).length === 0, 'nezverejnený katalóg zmizne aj s rozpísanou zmenou', await navrh());
  over((await s.locator('.cakaju').count()) === 0, 'a nič nečaká na zverejnenie');

  // Zverejnené: zmazanie je zmena ako každá iná.
  await vycisti();
  await pridajVlastne();
  await sprava('_uloz', { zmeny: [{ kluc: 'poradie:interierove', hodnota: { ids: ['skusobny', 'erkado-vnutorne', 'invado'] }, predtym: null }] });
  const zverejnene = await zverejniNavrh('Skúšobný katalóg: pridané');
  over(zverejnene.vysledok === 'ok', 'skúšobný katalóg je zverejnený', zverejnene);
  await s.reload({ waitUntil: 'networkidle' });
  await na(s, '#katalog/skusobny');
  await pockajNaObrazky(s);
  await snimka(s, `zmazat-katalog-${obrazovka.nazov}`);
  await zmazat.click();
  over((await otazka(s)).startsWith('Zmazať Skúšobný katalóg? Zmaže sa, až keď zmenu zverejníte.'), 'pri zverejnenom povie, kedy sa zmaže', await otazka(s));
  await s.screenshot({ path: path.join(KOREN, 'test-vystupy', 'snimky', `katalogy-zmazat-otazka-${obrazovka.nazov}.png`) });
  z.stav.vypadok = true;
  await tlacidlo(s, 'Áno, zmazať').click();
  over((await cakaj(s, 'Nepodarilo sa uložiť.')) && (await zmazat.isEnabled()), 'pri výpadku sa nič nezmaže a dá sa to skúsiť znova');
  z.stav.vypadok = false;
  await zmazat.click();
  await tlacidlo(s, 'Áno, zmazať').click();
  await nadpisJe(s, 'Katalógy a letáky');
  over((await cakaj(s, 'Uložené do návrhu, zmaže sa po zverejnení')) && JSON.stringify(await navrh()) === `{"${NOVY_KATALOG}":null}`, 'v návrhu je len zmazanie', await navrh());
  await na(s, '#letaky');
  await letakSkuska(s).getByRole('button', { name: 'Zmazať' }).click();
  await tlacidlo(s, 'Áno, zmazať').click();
  await s.waitForFunction(() => document.querySelectorAll('.letaky > li').length === 4);
  await na(s, '#zverejnit');
  await pockajNaObrazky(s);
  const zmeny = await textObsahu(s);
  over((await s.locator('.zmena').count()) === 2 && zmeny.includes('Leták Skúšobná akcia Zmizne z webu') && zmeny.includes('Skúšobný katalóg Interiérové dvere') && zmeny.split('Zmizne z webu').length === 3, 'pred zverejnením vidno, čo z webu zmizne', zmeny);
  over((await s.locator('.zmena .mini img').count()) === 2 && (await bezObrazka(s)) === 0, 'aj s obrázkami');
  await snimka(s, `zmazat-zverejnit-${obrazovka.nazov}`);

  // Rozmyslí si to ešte pred zverejnením.
  await s.locator('.zmena', { hasText: 'Skúšobný katalóg' }).getByRole('button', { name: 'Zahodiť túto zmenu' }).click();
  await tlacidlo(s, 'Áno, zahodiť').click();
  await s.waitForFunction(() => document.querySelectorAll('.zmena').length === 1);
  await na(s, '#katalogy');
  over((await riadok(s, 'Skúšobný katalóg').count()) === 1, 'po zahodení zmeny je katalóg späť');
  // Iný katalóg v tej istej skupine: zmazaný v uloženom poradí nesmie vyzerať ako zmena.
  await sprava('_uloz', { zmeny: [{ kluc: NOVY_KATALOG, hodnota: null, predtym: (await sprava('')).upravy[NOVY_KATALOG] }] });
  await s.reload({ waitUntil: 'networkidle' });
  await na(s, '#katalog/erkado-vnutorne');
  await tlacidlo(s, 'Uložiť návrh').click();
  over(await cakaj(s, 'Nič sa nezmenilo, netreba ukladať.'), 'po zmazaní nečaká falošná zmena poradia', await navrh());
  over(bezSietovych(chyby).length === 0, 'bez chýb v konzole', chyby.slice(0, 2));
  await kontext.close();
}

/** Zmazaný katalóg zmizne zo skutočne zostaveného webu a z histórie sa dá vrátiť. */
async function zmazanieNaWebe(prehliadac) {
  cast('Zmazaný katalóg na skutočne zostavenom webe');
  await vycisti();
  zmaz(path.join(KOREN, '.zo-spravy'));
  await pridajVlastne();
  await zverejniNavrh('Skúšobný katalóg: pridané');
  const zostav = async () => {
    zmaz(NOVY_WEB);
    const v = await zostavZDatabazy(NOVY_WEB);
    return v.ok ? pdfNaWebe() : v.vystup.slice(-600);
  };
  const dopyt = () => /Skúšobný katalóg/.test(stranka('index.html'));
  const letakov = async () => (await otvorPdf(path.join(NOVY_WEB, 'katalogy/akciove-letaky-abc-dvere.pdf'))).numPages;
  const PDF = 'skusobny-2027.pdf';
  const pred = await zostav();
  over(pred.includes(PDF) && dopyt() && (await letakov()) === 5, 'pridaný katalóg a leták na webe sú', pred);
  await github(204);

  const { s, kontext, chyby } = await otvor(prehliadac, POCITAC, '#katalog/skusobny');
  await s.locator('#zmazat').click();
  await tlacidlo(s, 'Áno, zmazať').click();
  await nadpisJe(s, 'Katalógy a letáky');
  await na(s, '#letaky');
  await letakSkuska(s).getByRole('button', { name: 'Zmazať' }).click();
  await tlacidlo(s, 'Áno, zmazať').click();
  await s.waitForFunction(() => document.querySelectorAll('.letaky > li').length === 4);
  await na(s, '#zverejnit');
  await tlacidlo(s, 'Zverejniť 2 zmeny na web').click();
  over(await cakaj(s, 'Pripravuje sa nový web'), 'zmazanie sa zverejní');
  const po = await zostav();
  over(Array.isArray(po) && !po.includes(PDF) && !existsSync(path.join(NOVY_WEB, 'katalogy', PDF)) && !dopyt() && (await letakov()) === 4, 'z webu zmizne stránka, PDF, voľba v dopyte aj leták', po);

  // Po dvoch dňoch sa upratujú staré súbory; zmazaný katalóg sa musí dať vrátiť aj potom.
  await db("update storage.objects set created_at = now() - interval '3 days' where true");
  await s.reload({ waitUntil: 'networkidle' });
  await na(s, '#historia');
  await s.waitForSelector('.app__obsah li.riadok');
  over(cisty(await s.locator('.app__obsah li.riadok').first().innerText()).includes('Skúšobný katalóg: odobraté'), 'v histórii je napísané, čo sa zmazalo', cisty(await s.locator('.app__obsah li.riadok').first().innerText()));
  await s.locator('.app__obsah li.riadok').nth(1).getByRole('button').click();
  over((await otazka(s)).includes('Skúšobný katalóg'), 'návrat povie, že sa katalóg vráti', await otazka(s));
  await tlacidlo(s, 'Áno, vrátiť a zverejniť').click();
  await cakaj(s, 'Pripravuje sa nový web');
  const spat = await zostav();
  over(Array.isArray(spat) && spat.includes(PDF) && (await letakov()) === 5, 'po návrate je zmazaný katalóg aj leták znova na webe', spat);
  over(bezSietovych(chyby).length === 0, 'bez chýb v konzole', chyby.slice(0, 2));
  await kontext.close();
}

// =====================================================================================
// 7. Klávesnica, dvaja správcovia
// =====================================================================================
async function klavesnica(prehliadac) {
  cast('Ovládanie klávesnicou');
  await vycisti();
  const { s, kontext, chyby } = await otvor(prehliadac, POCITAC, '#katalog/gealan-letak');
  const aktivny = () => s.evaluate(() => document.activeElement?.textContent || document.activeElement?.id || document.activeElement?.tagName);
  await s.evaluate(() => document.querySelector('h1').focus());
  const prejdene = [];
  for (let i = 0; i < 14; i++) {
    await s.keyboard.press('Tab');
    prejdene.push(await aktivny());
    const zakryte = await s.evaluate(kontrolaFokusu);
    if (zakryte) prejdene.push(`ZAKRYTÉ: ${zakryte}`);
  }
  over(['Vybrať nové PDF', 'ukazat', 'Posunúť vyššie', 'Posunúť nižšie', 'Uložiť návrh'].every((p) => prejdene.includes(p)) && !prejdene.some((p) => p.startsWith('ZAKRYTÉ')), 'Tab prejde všetky ovládače', prejdene);
  await s.locator('button', { hasText: 'Posunúť nižšie' }).focus();
  await s.keyboard.press('Enter');
  await s.keyboard.press('Enter');
  over((await textObsahu(s)).includes('4. miesto z 6') && (await aktivny()) === 'Posunúť nižšie', 'posúvanie drží kurzor na tlačidle', await aktivny());
  await s.locator('#ukazat').focus();
  await s.keyboard.press('Space');
  over((await s.getAttribute('#ukazat', 'aria-checked')) === 'false', 'medzerník prepne „Ukázať na webe“');
  await s.locator('#ulozit').focus();
  const stary = await s.$('.app__obsah form');
  await s.keyboard.press('Enter');
  await s.waitForFunction((f) => !f.isConnected, stary, { timeout: 6000 });
  over((await aktivny()) === 'Uložiť návrh', 'po uložení kurzor neutečie', await aktivny());
  await na(s, '#letaky');
  await s.locator('#prepnut-l1').focus();
  await s.keyboard.press('Enter');
  await s.locator('.letaky .znacka', { hasText: 'skrytý' }).waitFor({ timeout: 5000 });
  over((await s.evaluate(() => document.activeElement?.id)) === 'prepnut-l1', 'skrytie letáku drží kurzor');
  over(chyby.length === 0, 'bez chýb v konzole', chyby.slice(0, 2));
  await kontext.close();
}

async function dvaja(prehliadac) {
  cast('Dvaja správcovia naraz');
  await vycisti();
  const { s, kontext } = await otvor(prehliadac, POCITAC, '#katalog/gealan-letak');
  await sprava('_uloz', { zmeny: [{ kluc: 'katalog:gealan-letak', hodnota: { rok: '2028' }, predtym: null }] });
  await s.getByLabel('Vydanie alebo rok').fill('2027');
  await tlacidlo(s, 'Uložiť návrh').click();
  over(await cakaj(s, 'Medzitým tu niečo zmenil iný správca'), 'druhý sa dozvie, že to medzitým zmenil prvý');
  over((await navrh())['katalog:gealan-letak'].rok === '2028' && (await s.getByLabel('Vydanie alebo rok').inputValue()) === '2028', 'a vidí jeho zmenu');
  // Súbor zmizne z úložiska pred zverejnením.
  await na(s, '#katalog/panely-despiro');
  await vyber(s, MALY);
  await nahrate(s);
  await s.getByLabel('Vydanie alebo rok').fill('2027');
  await ulozNavrh(s);
  await db('delete from storage.objects');
  await na(s, '#zverejnit');
  await tlacidlo(s, 'Zverejniť').click();
  over((await cakaj(s, 'Jeden z nahratých súborov už v úložisku nie je')) && (await sprava('')).cislo === 0, 'bez súboru sa nezverejní nič', (await sprava('')).cislo);
  await kontext.close();
}

// =====================================================================================
// 8. Vzhľad na všetkých šírkach
// =====================================================================================
async function vzhlad(prehliadac, meno) {
  cast(`Vzhľad – ${meno}`);
  for (const sirka of [360, 390, 768, 1440]) {
    await vycisti();
    const { s, kontext, chyby } = await otvor(prehliadac, { nazov: String(sirka), viewport: { width: sirka, height: 900 }, deviceScaleFactor: 2 });
    for (const hash of ['web', 'katalogy', 'katalog/akciovy-katalog', 'katalog/salamander-systemy', 'katalog/invado', 'novy-katalog', 'letaky', 'letak/l3', 'novy-letak']) {
      await na(s, `#${hash}`);
      await pockajNaObrazky(s);
      await kontrolaVzhladu(s, `${sirka}: ${hash}`);
    }
    await na(s, '#katalog/akciovy-katalog');
    await vyber(s, POKAZENY);
    await cakaj(s, 'PDF sa nedá otvoriť', 20_000);
    await kontrolaVzhladu(s, `${sirka}: chyba súboru`);
    await vyber(s, MALY);
    await nahrate(s);
    await s.getByLabel('Názov').fill('Akciový katalóg dverí, zárubní, kľučiek a všetkého, čo k nim patrí, 2027');
    await s.getByLabel('Vydanie alebo rok').fill('2027/03 druhé vyd.');
    await kontrolaVzhladu(s, `${sirka}: nahratý katalóg`);
    await ulozNavrh(s);
    await na(s, '#novy-letak');
    await vyber(s, FOTKA);
    await s.waitForSelector('.vymena img');
    await s.getByLabel('Názov').fill('Vianočná akcia na všetky interiérové dvere');
    await ulozNavrh(s);
    const zlote = { novy: { skupina: 'vchodove-a-okna', dvere: true }, nazov: 'Defendoor', subor: { cesta: 'katalog/00000000-0000-4000-8000-000000000009', strany: 9, bajty: 2e7, pozor: ['zlote', 'suhlas'] } };
    const obalka = `${zlote.subor.cesta}.jpg`;
    await db("insert into storage.objects (bucket_id, name) values ('katalogy', $1)", obalka);
    subory.set(obalka, await sharp(FOTKA).resize({ width: 900 }).jpeg().toBuffer());
    const ulozene = await sprava('_uloz', { zmeny: [{ kluc: 'katalog:defendoor', hodnota: zlote, predtym: null }] });
    over(ulozene.vysledok === 'ok', 'skúšobný katalóg na potvrdenie je v návrhu', ulozene);
    await sprava('_uloz', { zmeny: [{ kluc: 'letak:l1', hodnota: { skryty: true }, predtym: null }, { kluc: 'katalog:panely-despiro', hodnota: { skryty: true }, predtym: null }] });
    await s.reload({ waitUntil: 'networkidle' });
    for (const hash of ['web', 'katalogy', 'katalog/akciovy-katalog', 'katalog/defendoor', 'letaky', 'letak/l1', 'zverejnit']) {
      await na(s, `#${hash}`);
      await pockajNaObrazky(s);
      await kontrolaVzhladu(s, `${sirka}: ${hash} so zmenami`);
      if (hash === 'letaky') over((await s.getByRole('button', { name: 'Zmazať' }).count()) === 1 && (await zlomeneOdkazy(s)).length === 0, `${sirka}: odkazy pod letákmi sa nelámu v slove`, await zlomeneOdkazy(s));
    }
    await snimka(s, `zverejnit-${sirka}`);
    await tlacidlo(s, 'Zverejniť').click();
    over((await otazka(s)).includes('ceny v zlotých'), `${sirka}: otázka pred zverejnením`);
    await kontrolaVzhladu(s, `${sirka}: otázka pred zverejnením`);
    await s.keyboard.press('Escape');
    over(chyby.length === 0, `${sirka}: bez chýb v konzole`, chyby.slice(0, 2));
    await kontext.close();
  }
}

// =====================================================================================
// 9. Celý kruh: zmeny → zverejnenie → skutočné zostavenie → web očami zákazníka → návrat
// =====================================================================================
const stranka = (nazov) => readFileSync(path.join(NOVY_WEB, nazov), 'utf8');
const pdfNaWebe = () => [...new Set([...stranka('katalogy/index.html').matchAll(/katalogy\/([\w-]+\.pdf)/g)].map((m) => m[1]))];
const zmaz = (kam) => rmSync(kam, { recursive: true, force: true });

async function kruh(prehliadac) {
  cast('Celý kruh – skutočné zostavenie webu s novými súbormi');
  await vycisti();
  const { s, kontext, chyby } = await otvor(prehliadac, POCITAC, '#katalog/katalog-skladoviek');
  await vyber(s, GEALAN);
  await nahrate(s);
  await s.getByLabel('Vydanie alebo rok').fill('2027');
  await ulozNavrh(s);
  await na(s, '#katalog/panely-despiro');
  await spinac(s).click();
  await ulozNavrh(s);
  await na(s, '#letak/l2');
  await vyber(s, FOTKA);
  await dveObalky(s);
  await ulozNavrh(s);
  await na(s, '#cena/iza-pokoj');
  await s.locator('.cena-pole input').first().fill('219');
  await ulozNavrh(s);

  await s.click('.cakaju a');
  await s.waitForSelector('.zmena');
  await pockajNaObrazky(s);
  const zmeny = await textObsahu(s);
  over((await s.locator('.zmena').count()) === 4 && ['Katalóg skladoviek', 'Nové PDF', 'Leták Nová akcia 2', 'Skryje sa z webu'].every((t) => zmeny.includes(t)), 'zoznam zmien: cena, leták, dva katalógy', zmeny);
  over(zmeny.includes('Na letáku ostane stará cena') && (await s.locator('.varovanie a[href="#letaky"]').count()) === 1, 'pri starej cene na letáku ponúkne leták vymeniť', zmeny);
  over((await s.locator('.wk').count()) === 3 && (await bezObrazka(s)) === 0, 'ukážka dverí, letáku aj katalógu', await s.locator('.wk').count());
  await snimka(s, 'zverejnit-vsetko-1440');
  await tlacidlo(s, 'Zverejniť 4 zmeny na web').click();
  over(await cakaj(s, 'Pripravuje sa nový web'), 'zverejní sa všetko naraz');
  await github(204);

  zmaz(NOVY_WEB);
  const zostavene = await zostavZDatabazy(NOVY_WEB);
  over(zostavene.ok, 'web sa s novými súbormi zostaví', zostavene.vystup.slice(-600));
  const naWebe = pdfNaWebe();
  over(naWebe.includes('katalog-skladoviek-2027.pdf') && !naWebe.includes('katalog-skladoviek-2026.pdf') && !naWebe.includes('panely-despiro.pdf'), 'stránka odkazuje na nové PDF, skryté tam nie je', naWebe);
  const ulozene = readdirSync(path.join(NOVY_WEB, 'katalogy')).filter((f) => f.endsWith('.pdf'));
  over(ulozene.length === naWebe.length && ulozene.every((f) => naWebe.includes(f)), 'na webe ležia presne tie PDF, na ktoré stránka odkazuje', [ulozene, naWebe]);
  // Nahráva sa pôvodný, nezmenšený leták Gealan – na webe musí byť ten istý, len menší.
  const naWeb = readFileSync(path.join(NOVY_WEB, 'katalogy/katalog-skladoviek-2027.pdf'));
  const nahrane = readFileSync(GEALAN);
  over(GEALAN === pdf('gealan-letak.pdf') ? naWeb.equals(nahrane) : naWeb.length < nahrane.length * 0.85, 'nové PDF sa samo zmenšilo', [nahrane.length, naWeb.length]);
  over(naWeb.equals(readFileSync(pdf('gealan-letak.pdf'))), 'rovnako ako ostatné katalógy na webe');
  const udajeWebu = JSON.parse(stranka('sprava/katalogy.json')).udaje;
  over(Object.entries(udajeWebu).some(([k, v]) => k.startsWith('katalog/') && v.bajty === naWeb.length) && stranka('katalogy/index.html').replaceAll('\u00a0', ' ').replaceAll('&nbsp;', ' ').includes(velkostText(naWeb.length)), 'web aj správa poznajú jeho skutočnú veľkosť');
  const spolu = await otvorPdf(path.join(NOVY_WEB, 'katalogy/akciove-letaky-abc-dvere.pdf'));
  over(spolu.numPages === 4, 'letáky sú spojené v novom PDF');
  over(!stranka('katalogy/index.html').includes('Enzo pokoj'), 'popis vymeneného letáku už nehovorí staré ceny');

  cpSync(NOVY_WEB, DIST, { recursive: true });
  over(await cakaj(s, 'Je to na webe', 12_000), 'správa zistí, že nový web je vonku');
  await na(s, '#katalogy');
  over(cisty(await riadok(s, 'Katalóg skladoviek').innerText()).includes(`2027, 12 strán, ${velkostText(naWeb.length)}`), 'a v zozname ukáže zmenšenú veľkosť', cisty(await riadok(s, 'Katalóg skladoviek').innerText()));
  const zakaznik = await kontext.newPage();
  await zakaznik.goto(`${WEB}katalogy/`, { waitUntil: 'networkidle' });
  over(cisty(await zakaznik.locator('body').innerText()).includes('Katalóg skladoviek'), 'zákazník vidí nový katalóg');
  await odfot(zakaznik, 'katalogy-web-1440');
  await zakaznik.close();

  // Druhé a tretie vydanie: prvé súbory sa uložia bokom a po dvoch dňoch sa dajú upratať.
  for (const rok of ['2028', '2029']) {
    await na(s, '#katalog/katalog-skladoviek');
    await vyber(s, pdf('panely-despiro.pdf'));
    await nahrate(s);
    await s.getByLabel('Vydanie alebo rok').fill(rok);
    await ulozNavrh(s);
    const w = await sprava('');
    await sprava('_zverejni', { navrh: w.navrh, cislo: w.cislo, popis: `Katalóg skladoviek: nové PDF ${rok}` });
    await s.reload({ waitUntil: 'networkidle' });
  }
  const pred = subory.size;
  await db("update storage.objects set created_at = now() - interval '3 days' where true");
  await s.reload({ waitUntil: 'networkidle' });
  await s.waitForTimeout(600);
  over(pred === 7 && subory.size === 5, 'správa sama zmaže vydanie, ktoré už netreba (PDF aj obálku)', [pred, subory.size]);
  await s.reload({ waitUntil: 'networkidle' });
  await na(s, '#historia');
  await s.waitForSelector('.app__obsah li.riadok');
  over((await textObsahu(s)).includes('Vrátiť sa nedá, vtedajšie PDF už nie je uložené.'), 'história povie, kam sa už vrátiť nedá', await textObsahu(s));
  over((await s.locator('.app__obsah li.riadok').count()) === 4 && (await s.locator('.riadok__akcie button').count()) === 2, 'na ostatné stavy sa vrátiť dá', await s.locator('.riadok__akcie button').count());
  await snimka(s, 'historia-1440');
  await s.locator('.app__obsah li.riadok').last().getByRole('button').click();
  over(cisty(await s.locator('dialog').innerText()).includes('Katalóg skladoviek'), 'pred návratom ukáže, čo sa zmení', cisty(await s.locator('dialog').innerText()));
  await tlacidlo(s, 'Áno, vrátiť a zverejniť').click();
  await cakaj(s, 'Pripravuje sa nový web');
  zmaz(NOVY_WEB);
  const spat = await zostavZDatabazy(NOVY_WEB);
  over(spat.ok && pdfNaWebe().includes('katalog-skladoviek-2026.pdf') && pdfNaWebe().includes('panely-despiro.pdf'), 'po návrate je web taký ako na začiatku', spat.ok ? pdfNaWebe() : spat.vystup.slice(-600));
  over(bezSietovych(chyby).length === 0, 'bez chýb v konzole', chyby.slice(0, 2));
  await kontext.close();

  // Súbor, ktorý sa do úložiska dostal inak než cez správu, zastaví zostavenie.
  const cesta = 'katalog/00000000-0000-4000-8000-000000000001';
  const obalka = await sharp({ create: { width: 900, height: 1273, channels: 3, background: '#999' } }).jpeg().toBuffer();
  async function nasilu(data, pozor, strany = 5) {
    await vycisti();
    for (const [meno, obsah] of [[`${cesta}.pdf`, data], [`${cesta}.jpg`, obalka]]) {
      await db("insert into storage.objects (bucket_id, name) values ('katalogy', $1)", meno);
      subory.set(meno, obsah);
    }
    await sprava('_uloz', { zmeny: [{ kluc: 'katalog:akciovy-katalog', hodnota: { subor: { cesta, strany, bajty: data.length, ...(pozor && { pozor }) } }, predtym: null }] });
    const w = await sprava('');
    await sprava('_zverejni', { navrh: w.navrh, cislo: w.cislo, potvrdene: pozor ?? [] });
    zmaz(NOVY_WEB);
    zmaz(path.join(KOREN, '.zo-spravy'));
    return zostavZDatabazy(NOVY_WEB);
  }
  if (existsSync(POLSKY)) {
    const data = readFileSync(POLSKY);
    const nepotvrdeny = await nasilu(data);
    over(!nepotvrdeny.ok && !existsSync(path.join(NOVY_WEB, 'index.html')) && /zlot/i.test(nepotvrdeny.vystup), 'ceny v zlotých, o ktorých majiteľ nevedel, zostavenie zastavia', nepotvrdeny.vystup.slice(-400));
    const potvrdeny = await nasilu(data, ['zlote'], (await otvorPdf(POLSKY)).numPages);
    over(potvrdeny.ok && pdfNaWebe().includes('akciovy-katalog-2026-10.pdf'), 'potvrdený katalóg s cenami v zlotých na web prejde', potvrdeny.vystup.slice(-400));
  }
  await nasilu(readFileSync(MALY));
  subory.clear();
  zmaz(NOVY_WEB);
  zmaz(path.join(KOREN, '.zo-spravy'));
  const bezSuboru = await zostavZDatabazy(NOVY_WEB);
  over(!bezSuboru.ok && !existsSync(path.join(NOVY_WEB, 'index.html')), 'keď úložisko súbor nevydá, web ostáva doterajší', bezSuboru.vystup.slice(-400));
}

await spustCasti({
  zoznam: ({ chrome }) => zoznam(chrome, POCITAC, 'Chrome'),
  'zoznam-safari': ({ safari }) => zoznam(safari, TELEFON, 'Safari'),
  vymena: ({ chrome }) => vymena(chrome, POCITAC, 'Chrome'),
  'vymena-safari': ({ safari }) => vymena(safari, TELEFON, 'Safari'),
  zle: ({ chrome }) => zle(chrome, POCITAC, 'Chrome'),
  'zle-safari': ({ safari }) => zle(safari, TELEFON, 'Safari'),
  potvrdenie: ({ chrome }) => potvrdenie(chrome, POCITAC, 'Chrome'),
  'potvrdenie-safari': ({ safari }) => potvrdenie(safari, TELEFON, 'Safari'),
  velky: ({ chrome }) => velky(chrome, POCITAC, 'Chrome'),
  'velky-safari': ({ safari }) => velky(safari, TELEFON, 'Safari'),
  vypadky: ({ chrome }) => vypadky(chrome, POCITAC, 'Chrome'),
  'vypadky-safari': ({ safari }) => vypadky(safari, TELEFON, 'Safari'),
  upravy: ({ chrome }) => upravy(chrome, POCITAC, 'Chrome'),
  'upravy-safari': ({ safari }) => upravy(safari, TELEFON, 'Safari'),
  letaky: ({ chrome }) => letaky(chrome, POCITAC, 'Chrome'),
  'letaky-safari': ({ safari }) => letaky(safari, TELEFON, 'Safari'),
  zmazanie: ({ chrome }) => zmazanie(chrome, POCITAC, 'Chrome'),
  'zmazanie-safari': ({ safari }) => zmazanie(safari, TELEFON, 'Safari'),
  'zmazanie-web': ({ chrome }) => zmazanieNaWebe(chrome),
  klavesnica: ({ chrome }) => klavesnica(chrome),
  dvaja: ({ chrome }) => dvaja(chrome),
  vzhlad: ({ chrome }) => vzhlad(chrome, 'Chrome'),
  'vzhlad-safari': ({ safari }) => vzhlad(safari, 'Safari'),
  kruh: ({ chrome }) => kruh(chrome),
});
