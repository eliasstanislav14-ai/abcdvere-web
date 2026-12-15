/**
 * KONTROLA BLOKU A STRÁNKY SOFIA – rozloženie na 360, 390, 768 a 1440 px v Chrome aj v jadre
 * Safari, ceny podľa src/data/sofia.json, výber farby, klávesnica, dopyt a vypnuté animácie.
 * Beží na webe zostavenom bez databázy, nič sa neodosiela.
 *
 * Spustenie:  npm run kontrola-sofia
 * Výstup:     snímky `sofia-*.png` v test-vystupy/snimky/
 */
import { chromium, webkit } from 'playwright';
import { readFileSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { kontrolaRozlozenia } from './lib/rozlozenie.mjs';
import { zostavBezZazemia } from './lib/bez-zazemia.mjs';
import { spustServer } from './lib/server-dist.mjs';

const KOREN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CIEL = path.join(KOREN, 'test-vystupy', 'snimky');
const STRANKA = 'bezpecnostne-dvere-sofia/';
const SOFIA = JSON.parse(readFileSync(path.join(KOREN, 'src/data/sofia.json'), 'utf8'));
const cisty = (text) => (text ?? '').replace(/[\s ⁠]+/g, ' ').trim();

let vPoriadku = 0;
const problemy = [];
function over(podmienka, popis, podrobnosti = '') {
  const detail = typeof podrobnosti === 'string' ? podrobnosti : JSON.stringify(podrobnosti);
  if (podmienka) vPoriadku++;
  else problemy.push(`${popis}${detail ? ` – ${detail}` : ''}`);
  console.log(`  ${podmienka ? '✓' : '!'} ${popis}${!podmienka && detail ? ` – ${detail}` : ''}`);
}

await mkdir(CIEL, { recursive: true });
const { server, adresa } = await spustServer(zostavBezZazemia(), '/abcdvere-web/');

async function otvor(prehliadac, sirka, cesta, moznosti = {}) {
  const telefon = sirka < 700;
  const kontext = await prehliadac.newContext({
    viewport: { width: sirka, height: telefon ? 844 : 900 }, deviceScaleFactor: telefon ? 2 : 1, isMobile: telefon, hasTouch: telefon, locale: 'sk-SK', timezoneId: 'Europe/Bratislava', ...moznosti,
  });
  const s = await kontext.newPage();
  const chyby = [];
  s.on('console', (m) => m.type() === 'error' && chyby.push(m.text()));
  s.on('pageerror', (e) => chyby.push(e.message));
  s.on('response', (o) => o.status() >= 400 && chyby.push(`${o.status()} ${o.url()}`));
  await s.goto(adresa + cesta, { waitUntil: 'networkidle' });
  return { s, kontext, chyby };
}

/** Prejde celú stránku, aby sa načítali obrázky a dobehli animácie. */
async function prejdi(s) {
  const vyska = await s.evaluate(() => document.body.scrollHeight);
  for (let y = 0; y < vyska; y += 500) {
    await s.evaluate((kam) => window.scrollTo({ top: kam, behavior: 'instant' }), y);
    await s.waitForTimeout(80);
  }
  await s.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await s.waitForTimeout(900);
}

async function vzhlad(prehliadac, meno) {
  console.log(`\nVzhľad – ${meno}`);
  for (const sirka of [360, 390, 768, 1440]) {
    for (const [cesta, nazov, koren] of [['', 'blok', '#sofia'], [STRANKA, 'stranka', 'main']]) {
      const { s, kontext, chyby } = await otvor(prehliadac, sirka, cesta);
      await prejdi(s);
      const r = await s.evaluate(kontrolaRozlozenia, { koren });
      const sirsia = await s.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      over(r.length === 0 && sirsia <= 0, `${sirka} ${nazov}: nič sa neprekrýva ani nepretŕča`, r.slice(0, 4));
      // Čiarky pri striedaní sú užšie (ako pri recenziách), presnejšie sa trafia šípky vedľa nich.
      const male = await s.$$eval(`${koren} :is(a, button)`, (p) =>
        p.filter((e) => e.offsetParent && !e.closest('p') && (e.getBoundingClientRect().height < 43.5 || e.getBoundingClientRect().width < (e.hasAttribute('data-ciarka') ? 24 : 43.5))).map((e) => `${e.textContent.trim().slice(0, 30)} ${Math.round(e.getBoundingClientRect().width)}×${Math.round(e.getBoundingClientRect().height)}`));
      over(male.length === 0, `${sirka} ${nazov}: tlačidlá a vzorky sú dosť veľké na prst`, male.slice(0, 4));
      const bezObrazka = await s.$$eval(`${koren} img`, (o) => o.filter((i) => i.offsetParent && !(i.complete && i.naturalWidth > 0)).map((i) => i.src));
      over(bezObrazka.length === 0, `${sirka} ${nazov}: obrázky sú načítané`, bezObrazka.slice(0, 3));
      over(chyby.length === 0, `${sirka} ${nazov}: bez chýb v konzole`, chyby.slice(0, 3));
      if (meno === 'Chrome') await (koren === 'main' ? s.screenshot({ path: path.join(CIEL, `sofia-stranka-${sirka}.png`), fullPage: true }) : s.locator('#sofia').screenshot({ path: path.join(CIEL, `sofia-blok-${sirka}.png`) }));
      await kontext.close();
    }
  }
}

async function obsah(prehliadac) {
  console.log('\nCeny a texty');
  const { s: uvod, kontext: k1 } = await otvor(prehliadac, 1440, '');
  const blok = cisty(await uvod.locator('#sofia').innerText());
  over(blok.includes(`od ${SOFIA.cenaOd} € s DPH`), 'na hlavnej stránke je cena „od“ s DPH', blok);
  over((await uvod.locator('#sofia a', { hasText: 'Typy a ceny' }).getAttribute('href')).endsWith(`/${STRANKA}`), 'a odkaz na stránku s typmi');
  await k1.close();

  const { s, kontext } = await otvor(prehliadac, 1440, STRANKA);
  const tabulky = await s.$$eval('[data-typ-sofia]', (typy) =>
    typy.map((t) => ({
      id: t.id,
      zarubne: [...t.querySelectorAll('thead th')].slice(1).map((e) => e.textContent.replace(/\s/g, ' ').trim()),
      ceny: [...t.querySelectorAll('tbody tr')].map((r) => [...r.querySelectorAll('td')].map((e) => parseInt(e.textContent.replace(/\s/g, ''), 10))),
      farby: [...t.querySelectorAll('[data-farba]')].map((e) => [e.dataset.farba, Number(e.dataset.riadok)]),
    })));
  over(JSON.stringify(tabulky) === JSON.stringify(SOFIA.typy.map((t) => ({
    id: t.id, zarubne: t.riadky[0].ceny.map((c) => c[0]), ceny: t.riadky.map((r) => r.ceny.map((c) => c[1])), farby: t.riadky.flatMap((r, i) => r.farby.map((f) => [f, i])),
  }))), 'tabuľky cien a farby sú presne podľa cenníka', tabulky);
  const text = cisty(await s.locator('main').innerText());
  over(text.includes(`${SOFIA.montaz.cenaBezDph} € bez DPH`), 'pri montáži je výslovne „bez DPH“');
  over(text.includes('s 23 % DPH'), 'pri cenách dverí je „s DPH“');
  over(!/635|301|\b724\b|priemern/i.test(text), 'priemerná cena ani súčet s montážou na webe nie sú', text.match(/.{20}(635|301|724|priemern).{20}/i)?.[0]);
  over(text.includes('Biele dvere a všetky dvere typu Plus dodávame do 14 pracovných dní od objednania, dvere v ostatných farbách do 7 dní.') && !/povieme pri objednávke/i.test(text), 'dodacie lehoty sú podľa majiteľa', text.match(/Kedy dvere dostanete.{160}/i)?.[0]);
  const lehoty = await s.$$eval('[data-typ-sofia]', (typy) => typy.map((t) => `${t.id}: ${t.querySelector('.typ__ceny .typ__poznamka')?.textContent.replace(/[\s⁠]+/g, ' ').trim()}`));
  const DREVO = 'Dekor dreva do 7 dní. Biela do 14 pracovných dní od objednania.';
  over(JSON.stringify(lehoty) === JSON.stringify(['gray: Dodanie do 7 dní.', `modern: ${DREVO}`, `style: ${DREVO}`, 'prestige: Dodanie do 7 dní.', 'plus: Dodanie do 14 pracovných dní od objednania.']), 'lehota je aj pri každom type', lehoty);
  over((await s.locator('.uvod__rad li').count()) === SOFIA.typy.length && text.includes(`v ${SOFIA.typy.length} typoch`), 'v úvode sú všetky typy');
  const odkazy = await s.$$eval('main a', (a) => a.map((e) => e.href).filter((h) => /sofia\.sk/.test(h)));
  over(odkazy.length === 0 && !/DOPLNIŤ/.test(text), 'žiadny odkaz na výrobcu ani zástupný text', odkazy);
  await kontext.close();
}

async function ovladanie(prehliadac, meno) {
  console.log(`\nOvládanie – ${meno}`);
  const { s, kontext, chyby } = await otvor(prehliadac, 1440, STRANKA);
  const modern = s.locator('#modern');
  const plati = () => modern.locator('[data-cenovy-riadok][data-plati]').innerText().then(cisty);
  over((await plati()).startsWith('Dekor dreva 495 €'), 'na začiatku platí cena prvej farby', await plati());
  // Klávesnicou: zo vzorky na vzorku a medzerníkom zvoliť bielu.
  await modern.locator('[data-farba="Dub tmavý"]').focus();
  const pred = await modern.locator('[data-kridlo] img').last().getAttribute('src');
  // Safari na Macu má Tab pri tlačidlách vypnutý v nastaveniach, v skúške sa preto posúva kurzor priamo.
  if (meno === 'Chrome') await s.keyboard.press('Tab');
  else await modern.locator('[data-farba="Biela"]').focus();
  over((await s.evaluate(() => document.activeElement.dataset.farba)) === 'Biela', 'na ďalšiu farbu sa dá prejsť klávesnicou');
  const ram = await s.evaluate(() => getComputedStyle(document.activeElement).outlineStyle);
  over(meno !== 'Chrome' || ram !== 'none', 'zvolené miesto má viditeľný rámček', ram);
  await s.keyboard.press('Space');
  await s.waitForTimeout(700);
  over((await plati()).startsWith('Biela 566 € 617 €'), 'po výbere bielej platí jej cena', await plati());
  over(cisty(await modern.locator('[data-nazov-farby]').textContent()) === 'Biela' && (await modern.locator('[data-kridlo] img').last().getAttribute('src')) !== pred, 'vymení sa názov aj obrázok');
  over((await modern.locator('[data-farba][aria-pressed="true"]').count()) === 1, 'zvolená je práve jedna farba');
  await modern.locator('[data-pridat]').click();
  await s.waitForTimeout(700);
  const dopyt = cisty(await s.locator('dialog[open]').innerText().catch(() => ''));
  over(/SOFIA Modern/.test(dopyt) && /biela/i.test(dopyt), 'do dopytu ide presný typ a farba', dopyt.slice(0, 200));
  over(chyby.length === 0, 'bez chýb v konzole', chyby.slice(0, 2));
  await kontext.close();

  for (const cesta of ['', STRANKA]) {
    const { s: pokoj, kontext: k } = await otvor(prehliadac, 390, cesta, { reducedMotion: 'reduce' });
    await pokoj.evaluate(() => (document.querySelector('#sofia') ?? document.querySelector('main')).scrollIntoView({ behavior: 'instant' }));
    await pokoj.waitForTimeout(150);
    if (cesta) await pokoj.locator('#style [data-farba="Biela"]').click();
    const bezi = await pokoj.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && a.effect.getComputedTiming().duration > 50).length);
    over(bezi === 0, `${cesta || 'hlavná stránka'}: pri vypnutých animáciách sa nič nehýbe`, String(bezi));
    if (!cesta) {
      const vidno = await pokoj.$$eval('#sofia *', (p) => p.filter((e) => e.children.length === 0 && e.textContent.trim() && !e.closest('[data-snimok]:not([data-aktivny]), .len-pre-citacky') && Number(getComputedStyle(e).opacity) < 0.9).map((e) => e.textContent.trim()));
      over(vidno.length === 0, 'a všetko je hneď vidno', vidno);
    }
    await k.close();
  }
}

const chrome = await chromium.launch({ channel: 'chrome' });
const safari = await webkit.launch();
try {
  await obsah(chrome);
  await ovladanie(chrome, 'Chrome');
  await ovladanie(safari, 'Safari');
  await vzhlad(chrome, 'Chrome');
  await vzhlad(safari, 'Safari');
} finally {
  await chrome.close();
  await safari.close();
  server.close();
}
console.log(problemy.length === 0 ? `\nVŠETKO V PORIADKU – ${vPoriadku} kontrol.` : `\n${problemy.length} PROBLÉMOV, ${vPoriadku} v poriadku:\n- ${problemy.join('\n- ')}`);
process.exit(problemy.length === 0 ? 0 : 1);
