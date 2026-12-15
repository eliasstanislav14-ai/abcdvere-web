/**
 * KONTROLA RODÍN A TYPOV (ZADANIE.md, kapitola 6.7) – Laurencia 1 až 6 je jedna karta.
 *
 *  1. Každý typ na každej karte: názov, cena, dostupnosť, lehota a dekory podľa cenníka.
 *  2. Prepínanie: dekor ostáva, ak ho nový typ má, inak to karta povie; nevyhovujúci typ je
 *     stlmený, ale dá sa zvoliť; adresa stránky, dopyt, okno so zväčšením, klávesnica.
 *  3. Rad typov na 360, 390, 768 a 1440 px v Chrome aj v jadre Safari.
 *  4. Hlavná stránka: typy na karte Laurencia 1 a striedanie dverí SOFIA.
 *  5. Celý web: nikde nie je priemerná cena SOFIA ani typ Retro, ktorý sa už nepredáva.
 *
 * Očakávané hodnoty počíta scripts/lib/typy-webu.mjs priamo z cenníkov.
 * Web je zostavený bez databázy, nič sa neodosiela.
 *
 * Spustenie:  npm run kontrola-rodiny
 * Výstup:     snímky `rodiny-*.png` v test-vystupy/snimky/
 */
import { chromium, webkit } from 'playwright';
import { readFileSync, readdirSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { kontrolaRozlozenia } from './lib/rozlozenie.mjs';
import { zostavBezZazemia } from './lib/bez-zazemia.mjs';
import { spustServer } from './lib/server-dist.mjs';
import { cisty, kartyPriFiltri, SOFIA, TYPY, typPodlaId, typPriFiltri } from './lib/typy-webu.mjs';

const KOREN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CIEL = path.join(KOREN, 'test-vystupy', 'snimky');
const SIRKY = [360, 390, 768, 1440];

let vPoriadku = 0;
const problemy = [];
function over(podmienka, popis, podrobnosti = '') {
  const detail = typeof podrobnosti === 'string' ? podrobnosti : JSON.stringify(podrobnosti);
  if (podmienka) vPoriadku++;
  else problemy.push(`${popis}${detail ? ` – ${detail}` : ''}`);
  console.log(`  ${podmienka ? '✓' : '!'} ${popis}${!podmienka && detail ? ` – ${detail}` : ''}`);
}

await mkdir(CIEL, { recursive: true });
const DIST = zostavBezZazemia();
const { server, adresa } = await spustServer(DIST, '/abcdvere-web/');

async function otvor(prehliadac, sirka, cesta, moznosti = {}) {
  const telefon = sirka < 700;
  const kontext = await prehliadac.newContext({
    viewport: { width: sirka, height: telefon ? 844 : 900 }, deviceScaleFactor: telefon ? 2 : 1, isMobile: sirka < 1000, hasTouch: sirka < 1000, locale: 'sk-SK', timezoneId: 'Europe/Bratislava', ...moznosti,
  });
  const s = await kontext.newPage();
  const chyby = [];
  s.on('console', (m) => m.type() === 'error' && chyby.push(m.text()));
  s.on('pageerror', (e) => chyby.push(e.message));
  s.on('response', (o) => o.status() >= 400 && chyby.push(`${o.status()} ${o.url()}`));
  await s.goto(adresa + cesta, { waitUntil: 'networkidle' });
  return { s, kontext, chyby };
}
const bezChyb = (chyby, kde) => over(chyby.length === 0, `${kde}: bez chýb v konzole`, chyby.slice(0, 3));
const snimka = (s, nazov) => s.screenshot({ path: path.join(CIEL, `rodiny-${nazov}.png`) });
const parametre = (s) => new URL(s.url()).search;

/** Čo je práve na karte. */
const naKarte = (karta) =>
  karta.evaluate((k) => {
    const text = (pole) => k.querySelector(`[data-pole="${pole}"]`)?.textContent.replace(/[\s⁠]+/g, ' ').trim() ?? '';
    const vidno = (pole) => k.querySelector(`[data-pole="${pole}"]`)?.hidden === false;
    return {
      nazov: text('nazov'), cenovka: text('cena'), cena: Number(text('cena-citacky').replace(/\D/g, '')), dekor: text('dekor'),
      skladom: k.querySelector('[data-pole="stav"]').dataset.skladom === '1',
      stav: k.querySelector('[data-pole="stav"]').children[0].textContent.replace(/[\s⁠]+/g, ' ').trim(),
      typ: k.querySelector('[data-prepni-typ][aria-pressed="true"]')?.dataset.prepniTyp ?? '',
      mimo: [...k.querySelectorAll('[data-prepni-typ][data-mimo]')].map((t) => t.dataset.prepniTyp),
      dekorov: new Set([...k.querySelectorAll('[data-vzorka] .len-pre-citacky')].map((e) => e.textContent)).size,
      poznamka: vidno('poznamka-typu') ? text('poznamka-typu') : '',
      dopyt: `${k.dataset.model} | ${k.querySelector('[data-pridat]').dataset.dekor}`,
      obrazok: [...k.querySelectorAll('[data-kridlo] img')].at(-1)?.getAttribute('src') ?? '',
    };
  });

// =====================================================================================
// 1. Každý typ
// =====================================================================================
async function vsetkyTypy(prehliadac) {
  console.log('\nKaždý typ podľa cenníka');
  const { s, kontext, chyby } = await otvor(prehliadac, 1440, 'skladom/', { reducedMotion: 'reduce' });
  const zle = [];
  let typov = 0;
  for (const [rodina, cakana] of kartyPriFiltri()) {
    const karta = s.locator(`[data-karta="${rodina}"]`);
    const predvolena = await naKarte(karta);
    if (!cakana.zvolene.includes(predvolena.nazov)) zle.push(`${rodina}: predvolený ${predvolena.nazov}, čakal som ${cakana.zvolene}`);
    const vRade = await karta.locator('[data-prepni-typ]').evaluateAll((t) => t.map((e) => e.dataset.prepniTyp));
    const cakaneIds = cakana.typy.map((t) => t.id);
    if (cakaneIds.length > 1 && [...vRade].sort().join() !== [...cakaneIds].sort().join()) zle.push(`${rodina}: v rade ${vRade}`);
    if (cakaneIds.length === 1 && vRade.length > 0) zle.push(`${rodina}: rad typov pri jedinom type`);
    const obrazky = new Set();
    for (const id of vRade.length > 0 ? vRade : cakaneIds) {
      if (vRade.length > 0) await karta.locator(`[data-prepni-typ="${id}"]`).click();
      const typ = typPodlaId.get(id);
      const c = typPriFiltri(typ);
      const k = await naKarte(karta);
      typov++;
      obrazky.add(k.obrazok);
      const pasy = c.varianty.filter((v) => v.dekor === k.dekor).map((v) => v.pas[0]);
      if (k.nazov !== typ.nazov) zle.push(`${id}: názov ${k.nazov}`);
      if (k.cena !== c.cena || k.cenovka !== `${c.cena},-`) zle.push(`${id}: cena ${k.cenovka}, v cenníku ${c.cena}`);
      if (k.skladom !== c.skladom || !pasy.includes(k.stav)) zle.push(`${id}: „${k.stav}“ pri dekore ${k.dekor}, v cenníku ${pasy}`);
      if (!k.dopyt.endsWith(`| ${k.dekor}`) || !k.dopyt.includes(typ.nazov)) zle.push(`${id}: do dopytu ${k.dopyt}`);
      if (k.poznamka) zle.push(`${id}: poznámka bez ručne zvoleného dekoru: ${k.poznamka}`);
      if (vRade.length > 0 && k.typ !== id) zle.push(`${id}: označený je ${k.typ}`);
    }
    if (obrazky.size !== Math.max(vRade.length, 1)) zle.push(`${rodina}: ${obrazky.size} obrázkov pre ${vRade.length} typov`);
  }
  over(typov === TYPY.length && zle.length === 0, `všetkých ${TYPY.length} typov má na karte svoj názov, obrázok, cenu, dostupnosť aj lehotu`, zle.slice(0, 8).join('; ') || String(typov));
  bezChyb(chyby, 'prepínanie všetkých typov');
  await kontext.close();
}

// =====================================================================================
// 2. Prepínanie
// =====================================================================================
async function prepinanie(prehliadac, meno) {
  console.log(`\nPrepínanie – ${meno}`);
  const { s, kontext, chyby } = await otvor(prehliadac, 1440, 'skladom/');
  const laurencia = s.locator('[data-karta="erkado-laurencia"]');
  const typ = (karta, id) => karta.locator(`[data-prepni-typ="${id}"]`);
  const vzorka = (karta, nazov) => karta.locator('[data-vzorka]', { has: s.locator(`xpath=.//span[text()="${nazov}"]`) });

  over((await naKarte(laurencia)).nazov === 'Laurencia 1', 'predvolená je Laurencia 1, ktorá je skladom (aj keď na objednávku sú lacnejšie)');
  await typ(laurencia, 'laurencia-3').click();
  let k = await naKarte(laurencia);
  over(k.nazov === 'Laurencia 3' && k.cena === 330 && !k.skladom && k.stav.startsWith('Na objednávku'), 'Laurencia 3: 330 €, na objednávku', k);
  over(parametre(s) === '?dvere=laurencia-3', 'typ je v adrese stránky', parametre(s));

  // Dekor, ktorý si človek vybral, ostáva; keď ho typ nemá, karta to povie.
  await laurencia.locator('[data-dalsie]:visible').click().catch(() => {});
  await vzorka(laurencia, 'biela st').click();
  await typ(laurencia, 'laurencia-5').click();
  k = await naKarte(laurencia);
  over(k.nazov === 'Laurencia 5' && k.dekor === 'biela st' && !k.poznamka, 'zvolený dekor ostane aj pri inom type', k);

  const sofia = s.locator('[data-karta="sofia"]');
  await typ(sofia, 'sofia-modern').click();
  await sofia.locator('[data-dalsie]:visible').click({ timeout: 1000 }).catch(() => {});
  const modernFarba = SOFIA.typy.find((t) => t.id === 'modern').riadky[0].farby.at(-1);
  await vzorka(sofia, modernFarba).click();
  await typ(sofia, 'sofia-gray').click();
  k = await naKarte(sofia);
  over(k.dekor === 'Šedá (RAL 7031)' && k.poznamka === `Vo farbe ${modernFarba} tento typ nie je, ukazujeme Šedá (RAL 7031).`, 'keď typ zvolenú farbu nemá, karta to povie', k);
  over((await sofia.locator('[data-prepni-typ][aria-pressed="true"]').count()) === 1, 'označený je práve jeden typ');

  // Dopyt: presný typ a dekor.
  await typ(sofia, 'sofia-plus').click();
  const { dopyt } = await naKarte(sofia);
  await sofia.locator('[data-pridat]').click();
  await s.locator('[data-dopyt-okno][open]').waitFor();
  const vDopyte = cisty(await s.locator('[data-dopyt-okno] .vec').first().innerText());
  over(vDopyte.includes('Bezpečnostné dvere SOFIA Plus') && vDopyte.includes(dopyt.split(' | ')[1]), 'do dopytu ide presný typ a farba', vDopyte.slice(0, 160));
  await s.keyboard.press('Escape');
  await s.locator('[data-dopyt-okno]').waitFor({ state: 'hidden' });
  over((await sofia.locator('[data-pridat-text]').textContent()) === 'V dopyte', 'na karte je „V dopyte“');
  await typ(sofia, 'sofia-style').click();
  over((await sofia.locator('[data-pridat-text]').textContent()) === 'Pridať do dopytu', 'iný typ sa dá pridať zvlášť');

  // Filter: nevyhovujúce typy sú stlmené, dajú sa však zvoliť.
  await s.goto(`${adresa}skladom/?dostupnost=skladom`, { waitUntil: 'networkidle' });
  k = await naKarte(laurencia);
  over(k.nazov === 'Laurencia 1' && k.mimo.join() === [2, 3, 4, 5, 6].map((i) => `laurencia-${i}`).join(), 'filter Skladom: typy na objednávku sú stlmené', k.mimo);
  const ostre = await typ(laurencia, 'laurencia-2').evaluate((t) => Number(getComputedStyle(t.querySelector('img') ?? t).opacity) * Number(getComputedStyle(t).opacity));
  over(ostre < 0.7, 'stlmenie je vidno', String(ostre));
  await typ(laurencia, 'laurencia-2').click();
  k = await naKarte(laurencia);
  over(k.nazov === 'Laurencia 2' && !k.skladom && k.cena === 330, 'stlmený typ sa dá pozrieť, ukáže svoju cenu na objednávku', k);
  over(parametre(s) === '?dostupnost=skladom&dvere=laurencia-2', 'filter aj typ sú v adrese', parametre(s));

  // Odkaz na konkrétne dvere.
  await s.goto(`${adresa}skladom/?dvere=verte-premium-e4`, { waitUntil: 'networkidle' });
  await s.waitForTimeout(600);
  const premium = s.locator('[data-karta="porta-verte-premium-e"]');
  over((await naKarte(premium)).nazov === 'Verte Premium E4', 'odkaz otvorí presný typ');
  const poloha = await premium.evaluate((e) => [Math.round(e.getBoundingClientRect().top), window.innerHeight]);
  over(poloha[0] >= 0 && poloha[0] < poloha[1] * 0.6, 'a karta je hneď na očiach', poloha);
  await s.goto(`${adresa}skladom/?dvere=neexistuje`, { waitUntil: 'networkidle' });
  over((await s.locator('.vysledky__pocet').innerText()).startsWith('43'), 'neznáme dvere v odkaze nič nepokazia');

  // Klávesnica.
  await typ(laurencia, 'laurencia-1').focus();
  if (meno === 'Chrome') await s.keyboard.press('Tab');
  else await typ(laurencia, 'laurencia-2').focus();
  const fokus = await s.evaluate(() => ({ typ: document.activeElement.dataset.prepniTyp, popis: document.activeElement.textContent.trim() || document.activeElement.getAttribute('aria-label'), obrys: getComputedStyle(document.activeElement).outlineStyle }));
  over(fokus.typ === 'laurencia-2' && /Laurencia 2/.test(fokus.popis) && (meno !== 'Chrome' || fokus.obrys !== 'none'), 'na typ sa dá prejsť klávesnicou, má názov aj rámček', fokus);
  await s.keyboard.press('Enter');
  over((await naKarte(laurencia)).nazov === 'Laurencia 2', 'Enter typ prepne');
  over(await s.evaluate(() => document.activeElement.dataset.prepniTyp === 'laurencia-2'), 'kurzor ostane na type');
  over(/Laurencia 2, dekor .+ Na objednávku.+ 330 €/.test(cisty(await s.locator('[data-oznam]').textContent())), 'čítačka povie, čo sa zmenilo', cisty(await s.locator('[data-oznam]').textContent()));

  // Okno so zväčšením.
  await laurencia.locator('[data-zvacsit]').click();
  const okno = s.locator('[data-zvacsenie][open]');
  await okno.waitFor();
  await s.waitForTimeout(700);
  await okno.locator('[data-prepni-typ="laurencia-6"]').click();
  await s.waitForTimeout(500);
  over((await okno.locator('[data-zv-nazov]').first().textContent()) === 'Laurencia 6' && (await naKarte(laurencia)).nazov === 'Laurencia 6', 'typ prepnutý v okne sa zmení aj na karte');
  await s.keyboard.press('ArrowRight');
  await s.waitForTimeout(500);
  over(!(await okno.locator('[data-zv-nazov]').first().textContent()).startsWith('Laurencia'), 'šípka ide na ďalšie dvere, nie na ďalší typ');
  await s.keyboard.press('Escape');
  bezChyb(chyby, 'prepínanie');
  await kontext.close();

  const { s: pokoj, kontext: k2 } = await otvor(prehliadac, 1440, 'skladom/', { reducedMotion: 'reduce' });
  await pokoj.locator('[data-prepni-typ="laurencia-4"]').first().click();
  const bezi = await pokoj.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && a.effect.getComputedTiming().duration > 50).length);
  over(bezi === 0, 'pri vypnutých animáciách sa typ prepne bez pohybu', String(bezi));
  await k2.close();
}

// =====================================================================================
// 3. Rad typov na všetkých šírkach
// =====================================================================================
async function vzhlad(prehliadac, meno) {
  console.log(`\nRad typov – ${meno}`);
  for (const sirka of SIRKY) {
    const { s, kontext, chyby } = await otvor(prehliadac, sirka, 'skladom/', { reducedMotion: 'reduce' });
    const zle = [];
    for (const rad of await s.locator('[data-karta] .typy').all()) {
      const m = await rad.evaluate((e) => {
        e.scrollIntoView({ block: 'center', behavior: 'instant' });
        const tlacidla = [...e.querySelectorAll('[data-prepni-typ]')].map((t) => t.getBoundingClientRect());
        const r = e.getBoundingClientRect();
        const karta = e.closest('[data-karta]').getBoundingClientRect();
        return {
          karta: e.closest('[data-karta]').dataset.karta, riadkov: new Set(tlacidla.map((t) => Math.round(t.top))).size,
          vyska: Math.min(...tlacidla.map((t) => t.height)), sirka: Math.min(...tlacidla.map((t) => t.width)), von: r.left < karta.left - 0.5 || r.right > karta.right + 0.5,
        };
      });
      if (m.riadkov !== 1 || m.von || m.vyska < 43.5 || m.sirka < 24) zle.push(JSON.stringify(m));
      // Posledný typ musí byť dosiahnuteľný a po zvolení celý vidno.
      const posledny = rad.locator('[data-prepni-typ]').last();
      await posledny.click();
      await s.waitForTimeout(60);
      const vidno = await posledny.evaluate((t) => {
        const [a, b] = [t.getBoundingClientRect(), t.closest('.typy__rad').getBoundingClientRect()];
        return a.left >= b.left - 1 && a.right <= b.right + 1;
      });
      if (!vidno) zle.push(`${m.karta}: posledný typ nie je celý vidno`);
    }
    over(zle.length === 0, `${sirka}: typy sú v jednom riadku, dosť veľké a posledný sa dá zvoliť`, zle.slice(0, 4));
    const sirsia = await s.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    const r = await s.evaluate(kontrolaRozlozenia, { koren: 'main' });
    over(sirsia <= 0 && r.length === 0, `${sirka}: po prepnutí všetkých typov sa nič neprekrýva ani nepretŕča`, r.slice(0, 4));
    bezChyb(chyby, String(sirka));
    if (meno === 'Chrome') {
      await s.locator('[data-karta="erkado-laurencia"]').evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
      await s.waitForTimeout(400);
      await snimka(s, `hladac-${sirka}`);
    }
    await kontext.close();
  }
}

// =====================================================================================
// 4. Hlavná stránka
// =====================================================================================
async function hlavna(prehliadac, meno) {
  for (const sirka of SIRKY) {
    console.log(`\nHlavná stránka – ${meno}, ${sirka} px`);
    const { s, kontext, chyby } = await otvor(prehliadac, sirka, '');
    const karty = s.locator('.model:has([data-typy])');
    over((await karty.count()) === 1, 'typy má len Laurencia 1, ostatné najpredávanejšie modely rodinu nemajú', await karty.count());
    const karta = karty.first();
    const pole = async (nazov) => cisty(await karta.locator(`[data-pole="${nazov}"]`).first().textContent());
    await karta.evaluate((e) => e.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' }));
    over((await pole('model')) === 'Laurencia 1' && (await pole('cena')) === '340 €' && !(await karta.locator('[data-pole="objednavka"]').isVisible()), 'začína sa Laurenciou 1 skladom za 340 €');
    for (const id of ['laurencia-2', 'laurencia-3', 'laurencia-4', 'laurencia-5', 'laurencia-6']) {
      await karta.locator(`[data-prepni-typ="${id}"]`).click();
      await s.waitForTimeout(sirka === 1440 ? 700 : 100);
      const typ = typPodlaId.get(id);
      const dobre = (await pole('model')) === typ.nazov && (await pole('cena')) === `${typPriFiltri(typ).cena} €` && (await karta.locator('[data-pole="objednavka"]').isVisible()) && (await pole('doplnok')).includes('5 až 8 týždňov');
      const obrazok = await karta.locator('[data-kridlo] img').last().evaluate((i) => i.complete && i.naturalWidth > 0).catch(() => false);
      const dekorov = await karta.locator('.model__vzorka').count();
      over(dobre && (sirka !== 1440 || obrazok) && dekorov === new Set(typ.varianty.map((v) => v.dekor)).size, `${typ.nazov}: cena, „Na objednávku“, lehota, obrázok a všetkých ${dekorov} dekorov`, [await pole('model'), await pole('cena'), obrazok]);
    }
    await karta.locator('[data-dalsie]').click();
    over((await karta.locator('.model__vzorka:visible').count()) === (await karta.locator('.model__vzorka').count()), '„+13“ ukáže všetky dekory');
    await karta.locator('[data-dekor="cierna-st"]').first().click();
    over((await pole('nazov')) === 'čierna st' && (await pole('na-obrazku')) === 'Na obrázku je dekor wenge dark st.', 'iný dekor: povie, že obrázok je v inom dekore', [await pole('nazov'), await pole('na-obrazku')]);
    await karta.locator('[data-prepni-typ="laurencia-1"]').click();
    over((await pole('poznamka-typu')) === 'V dekore čierna st tento typ nie je, ukazujeme dub st.' && (await pole('cena')) === '340 €', 'Laurencia 1 skladom čiernu nemá a karta to povie', await pole('poznamka-typu'));
    await karta.locator('[data-prepni-typ="laurencia-4"]').click();
    await karta.locator('[data-pridat]').click();
    await s.locator('[data-dopyt-okno][open]').waitFor();
    over(/Laurencia 4.*čierna st/.test(cisty(await s.locator('[data-dopyt-okno] .vec').first().innerText())), 'do dopytu ide Laurencia 4 v zvolenom dekore');
    await s.keyboard.press('Escape');
    const r = await s.evaluate(kontrolaRozlozenia, { koren: '#skladom' });
    const sirsia = await s.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    // Skutočná šírka na telefóne: keby niečo trčalo, prehliadač by stránku zmenšil.
    const zmensena = await s.evaluate(() => window.innerWidth) - sirka;
    over(r.length === 0 && sirsia <= 0 && zmensena <= 0, 'v sekcii sa nič neprekrýva ani nepretŕča', [...r.slice(0, 3), sirsia, zmensena]);
    if (meno === 'Chrome') await snimka(s, `hlavna-${sirka}`);

    // Striedanie dverí SOFIA.
    const blok = s.locator('#sofia');
    const popis = () => blok.locator('[data-snimok][data-aktivny] figcaption').textContent().then(cisty);
    await blok.locator('[data-strieda-javisko]').evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await s.mouse.move(2, 2);
    const prve = await popis();
    await s.waitForTimeout(5700);
    const druhe = await popis();
    over(prve !== druhe, `dvere SOFIA sa samy striedajú (${prve} → ${druhe})`);
    await blok.locator('[data-strieda-pauza]').click();
    const stoji = await popis();
    await s.waitForTimeout(5700);
    over((await popis()) === stoji, 'tlačidlo „Zastaviť“ striedanie zastaví');
    const videne = new Set([stoji]);
    for (let i = 0; i < 4; i++) {
      await blok.locator('[data-strieda-dalej]').click();
      videne.add(await popis());
    }
    const cakane = SOFIA.naHlavnej.length;
    over(videne.size === cakane && [...videne].every((t) => SOFIA.typy.some((typ) => t.includes(typ.nazov) && typ.riadky.some((riadok) => t.endsWith(`${Math.min(...riadok.ceny.map((c) => c[1]))} €`)))), `šípkou sa prejde všetkých ${cakane} dverí, pri každých je typ, farba a cena z cenníka`, [...videne]);
    await s.waitForTimeout(1200);
    const vidno = await blok.locator('[data-snimok]').evaluateAll((f) => f.filter((e) => getComputedStyle(e).visibility === 'visible').length);
    over(vidno === 1, 'po prelnutí ostane vidno len jedny dvere', String(vidno));
    const rs = await s.evaluate(kontrolaRozlozenia, { koren: '#sofia' });
    over(rs.length === 0, 'v bloku SOFIA sa nič neprekrýva', rs.slice(0, 3));
    bezChyb(chyby, 'hlavná stránka');
    await kontext.close();
  }
  const { s, kontext } = await otvor(prehliadac, 1440, '', { reducedMotion: 'reduce' });
  const blok = s.locator('#sofia');
  await blok.locator('[data-strieda-javisko]').scrollIntoViewIfNeeded();
  const pred = await blok.locator('[data-snimok][data-aktivny] figcaption').textContent();
  await s.waitForTimeout(6000);
  over(pred === (await blok.locator('[data-snimok][data-aktivny] figcaption').textContent()) && !(await blok.locator('[data-strieda-pauza]').isVisible()), `${meno}: pri vypnutých animáciách sa dvere samy nestriedajú`);
  await blok.locator('[data-strieda-dalej]').click();
  over(pred !== (await blok.locator('[data-snimok][data-aktivny] figcaption').textContent()), `${meno}: šípkou sa dajú prepnúť aj vtedy`);
  await kontext.close();
}

// =====================================================================================
// 5. Priemerná cena nikde
// =====================================================================================
function priemernaCena() {
  console.log('\nPriemerná cena');
  const subory = readdirSync(DIST, { recursive: true }).filter((f) => /\.(html|js|json|css|xml|txt|webmanifest)$/.test(f));
  const zle = subory.filter((f) => /priemern/i.test(readFileSync(path.join(DIST, f), 'utf8')) || (/\.(html|json)$/.test(f) && /635(\s|&nbsp;| )*€/.test(readFileSync(path.join(DIST, f), 'utf8'))));
  over(subory.length > 10 && zle.length === 0, `priemerná cena nie je v žiadnom z ${subory.length} súborov webu ani správy`, zle);
  const retro = [...subory.filter((f) => /\bretro\b/i.test(readFileSync(path.join(DIST, f), 'utf8'))), ...readdirSync(DIST, { recursive: true }).filter((f) => /retro/i.test(f))];
  over(retro.length === 0, 'typ Retro nie je v žiadnom súbore webu ani správy, ani medzi obrázkami', retro);
}

const chrome = await chromium.launch({ channel: 'chrome' });
const safari = await webkit.launch();
const casti = {
  priemer: () => priemernaCena(),
  typy: () => vsetkyTypy(chrome),
  prepinanie: () => prepinanie(chrome, 'Chrome'),
  'prepinanie-safari': () => prepinanie(safari, 'Safari'),
  vzhlad: () => vzhlad(chrome, 'Chrome'),
  'vzhlad-safari': () => vzhlad(safari, 'Safari'),
  hlavna: () => hlavna(chrome, 'Chrome'),
  'hlavna-safari': () => hlavna(safari, 'Safari'),
};
const vybrane = process.argv.slice(2);
try {
  for (const [nazov, spusti] of Object.entries(casti)) {
    if (vybrane.length && !vybrane.includes(nazov)) continue;
    try {
      await spusti();
    } catch (chyba) {
      over(false, `časť „${nazov}“ sa prerušila`, chyba.message.split('\n').slice(0, 4).join(' '));
    }
  }
} finally {
  await chrome.close();
  await safari.close();
  server.close();
}
console.log(problemy.length === 0 ? `\nVŠETKO V PORIADKU – ${vPoriadku} kontrol.` : `\n${problemy.length} PROBLÉMOV, ${vPoriadku} v poriadku:\n- ${problemy.join('\n- ')}`);
process.exit(problemy.length === 0 ? 0 : 1);
