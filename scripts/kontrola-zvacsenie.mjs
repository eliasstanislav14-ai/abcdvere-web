/**
 * KONTROLA ZVÄČŠENIA DVERÍ A VEĽKEJ VZORKY DEKORU (ZADANIE.md, kapitola 6.7)
 *
 *  1. Okno so zväčšením vo vyhľadávači (/skladom/) na 1440, 768, 390 a 360 px:
 *     lupa je vidno, otvorí sa klikom na krídlo aj klávesom Enter na lupe, krídlo nie
 *     je väčšie ako skutočný obrázok, šípky prepínajú modely (aj dokola), dekor zvolený
 *     v okne ostane na karte, Esc / krížik / klik mimo okno zavrie a fokus sa vráti na
 *     lupu, „Mám záujem“ otvorí dopyt s modelom. V okne sa nič neprekrýva.
 *  2. Poradie v okne rešpektuje filtre (napr. len biele dvere).
 *  3. Hlavná stránka: okno pre najpredávanejšie modely (1 / 8), dekor aj na karte.
 *  4. Veľká vzorka: má názov dekoru, nezakrýva cenovku, štítok ani lupu, nevytŕča
 *     z karty – všetky karty, typy a dekory na štyroch šírkach (po dávkach).
 *  5. Obmedziť pohyb (prefers-reduced-motion): okno sa otvorí bez animácie.
 *  6. Jadro Safari (WebKit): okno sa otvorí a zavrie, nič sa v ňom neprekrýva.
 *  Všade: žiadna chyba v konzole.
 *
 * Spustenie:  npm run kontrola-zvacsenie
 * Výstup:     snímky `zvacsenie-*.png` a `sprava-zvacsenie.txt` v test-vystupy/snimky/
 */
import { chromium, webkit } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { kontrolaRozlozenia } from './lib/rozlozenie.mjs';
import { zostavBezZazemia } from './lib/bez-zazemia.mjs';
import { spustServer } from './lib/server-dist.mjs';

const KOREN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = zostavBezZazemia();
const CIEL = path.join(KOREN, 'test-vystupy', 'snimky');
const ZAKLAD = '/abcdvere-web/';

const OBRAZOVKY = [
  { nazov: '1440', viewport: { width: 1440, height: 900 } },
  { nazov: '768', viewport: { width: 768, height: 1024 }, isMobile: true, hasTouch: true },
  { nazov: '390', viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  { nazov: '360', viewport: { width: 360, height: 640 }, isMobile: true, hasTouch: true },
];

const cakaj = (ms) => new Promise((hotovo) => setTimeout(hotovo, ms));
const problemy = [];
const hotove = [];
function over(podmienka, popis, podrobnosti = '') {
  if (podmienka) {
    hotove.push(popis);
    console.log(`  ✓ ${popis}`);
  } else {
    const text = `${popis}${podrobnosti ? ` – ${podrobnosti}` : ''}`;
    problemy.push(text);
    console.log(`  ! ${text}`);
  }
}

await mkdir(CIEL, { recursive: true });
const { server, adresa: ADRESA } = await spustServer(DIST, ZAKLAD);

/** Počká, kým skript stránky ukáže lupy (inak by kontrola merala príliš skoro). */
const pripravena = (s) => s.waitForFunction(() => !document.querySelector('[data-zvacsit]') || !!document.querySelector('.da-sa-zvacsit'));

async function stranka(prehliadac, obrazovka, cesta, extra = {}) {
  const { nazov, ...nastavenie } = obrazovka;
  const kontext = await prehliadac.newContext({ ...nastavenie, locale: 'sk-SK', ...extra });
  const s = await kontext.newPage();
  const chyby = [];
  s.on('console', (sprava) => sprava.type() === 'error' && chyby.push(sprava.text()));
  s.on('pageerror', (chyba) => chyby.push(chyba.message));
  await s.goto(ADRESA + cesta, { waitUntil: 'networkidle' });
  await pripravena(s);
  return { s, kontext, chyby };
}

/** Stav okna so zväčšením. */
const stavOkna = (s) =>
  s.evaluate(() => {
    const d = document.querySelector('[data-zvacsenie]');
    const obrazok = d.querySelector('[data-zv-kridlo] img:last-child');
    const r = d.querySelector('[data-zv-dvere]').getBoundingClientRect();
    const fokus = document.activeElement;
    return {
      otvorene: d.open,
      nazov: d.querySelector('[data-zv-nazov]').textContent,
      poradie: d.querySelector('[data-zv-poradie]').textContent,
      sirka: Math.round(r.width),
      vyska: Math.round(r.height),
      // Skutočná šírka obrázka = najväčšia šírka v zozname veľkostí.
      skutocna: obrazok ? Math.max(...obrazok.srcset.split(',').map((c) => parseInt(c.trim().split(/\s+/)[1], 10))) : 0,
      vzorka: d.querySelector('[data-zv-vzorka]').hidden ? null : d.querySelector('[data-zv-vzorka-nazov]').textContent,
      dekor: d.querySelector('[data-zv-riadky] dd')?.textContent ?? '',
      fokus: fokus?.getAttribute('aria-label') || fokus?.textContent?.trim().slice(0, 40) || '',
    };
  });

const pockajNaOkno = async (s) => {
  await s.waitForFunction(() => document.querySelector('[data-zvacsenie]')?.open);
  await s.waitForFunction(() => !document.querySelector('.zv__letiaci') && document.getAnimations().every((a) => a.playState !== 'running'));
};
const pockajNaZatvorenie = (s) => s.waitForFunction(() => !document.querySelector('[data-zvacsenie]')?.open);

// =====================================================================================
// 1. Vyhľadávač
// =====================================================================================
async function vyhladavac(prehliadac) {
  for (const obrazovka of OBRAZOVKY) {
    const n = obrazovka.nazov;
    console.log(`\nVyhľadávač, ${n} px`);
    const { s, kontext, chyby } = await stranka(prehliadac, obrazovka, 'skladom/');
    const prva = s.locator('[data-karta]').first();
    over(await prva.locator('[data-zvacsit]').isVisible(), `${n}: na karte je lupa`);

    await prva.locator('[data-kridlo]').click();
    await pockajNaOkno(s);
    const st = await stavOkna(s);
    over(st.otvorene && st.poradie.startsWith('1 /'), `${n}: klik na krídlo otvorí okno (${st.nazov}, ${st.poradie})`);
    over(st.skutocna > 0 && st.sirka <= st.skutocna + 1, `${n}: krídlo ${st.sirka}×${st.vyska} px nie je širšie ako obrázok (${st.skutocna} px)`);
    over(st.fokus === 'Zavrieť', `${n}: fokus je v okne na „Zavrieť“`, st.fokus);
    const rozlozenie = await s.evaluate(kontrolaRozlozenia, { koren: 'dialog[open]', najviac: 8 });
    over(rozlozenie.length === 0, `${n}: v okne sa nič neprekrýva ani nepretŕča`, rozlozenie.join(' | '));
    await s.screenshot({ path: path.join(CIEL, `zvacsenie-hladac-${n}.png`) });

    await s.keyboard.press('ArrowRight');
    await cakaj(350);
    const st2 = await stavOkna(s);
    over(st2.nazov !== st.nazov && st2.poradie.startsWith('2 /'), `${n}: šípka → ďalší model (${st2.nazov})`);
    await s.keyboard.press('ArrowLeft');
    await s.keyboard.press('ArrowLeft');
    await cakaj(350);
    const [poradie, pocet] = (await stavOkna(s)).poradie.split(' / ');
    over(poradie === pocet, `${n}: šípka ← z prvého modelu ide na posledný (${poradie} / ${pocet})`);
    await s.keyboard.press('ArrowRight');
    await cakaj(350);

    const dekory = s.locator('[data-zvacsenie] [data-zv-dekor]');
    await dekory.nth((await dekory.count()) - 1).click();
    await cakaj(500);
    const naKarte = await prva.locator('[data-pole="dekor"]').textContent();
    over((await stavOkna(s)).dekor === naKarte, `${n}: dekor zvolený v okne je aj na karte (${naKarte})`);

    await s.keyboard.press('Escape');
    await pockajNaZatvorenie(s);
    over((await stavOkna(s)).fokus.startsWith('Zväčšiť obrázok'), `${n}: Esc zavrie okno, fokus je späť na lupe`);
    await s.keyboard.press('Enter');
    await pockajNaOkno(s);
    over((await stavOkna(s)).otvorene, `${n}: Enter na lupe otvorí okno`);
    if (obrazovka.viewport.width >= 1024) {
      await s.mouse.click(30, obrazovka.viewport.height / 2);
      await pockajNaZatvorenie(s);
      over(true, `${n}: klik mimo okna ho zavrie`);
    } else {
      await s.locator('[data-zvacsenie] [data-zv-zavriet]').click();
      await pockajNaZatvorenie(s);
      over(true, `${n}: krížik zavrie okno`);
    }

    await s.locator('[data-karta] [data-zvacsit]').nth(1).click();
    await pockajNaOkno(s);
    const model = (await stavOkna(s)).nazov;
    await s.locator('[data-zvacsenie] [data-zv-pridat]:visible').click();
    await cakaj(300);
    const dopyt = await s.evaluate(() => ({
      otvorene: document.querySelector('[data-dopyt-okno]')?.open,
      model: document.querySelector('[data-dopyt-okno] .vec h3')?.textContent,
      zv: document.querySelector('[data-zvacsenie]').open,
    }));
    over(dopyt.otvorene && !dopyt.zv && dopyt.model === model, `${n}: „Pridať do dopytu“ v okne otvorí dopyt s modelom ${model}`, JSON.stringify(dopyt));
    over(chyby.length === 0, `${n}: žiadna chyba v konzole`, chyby.join(' | '));
    await kontext.close();
  }

  console.log('\nVyhľadávač s filtrom');
  const { s, kontext } = await stranka(prehliadac, OBRAZOVKY[0], 'skladom/?farba=biela');
  const pocet = await s.locator('[data-vysledky] > li:not([hidden])').count();
  await s.locator('[data-vysledky] > li:not([hidden]) [data-zvacsit]').first().click();
  await pockajNaOkno(s);
  over((await stavOkna(s)).poradie === `1 / ${pocet}`, `poradie v okne rešpektuje filter (1 / ${pocet})`);
  await kontext.close();
}

// =====================================================================================
// 3. Hlavná stránka
// =====================================================================================
async function hlavna(prehliadac) {
  for (const obrazovka of [OBRAZOVKY[0], OBRAZOVKY[2]]) {
    const n = obrazovka.nazov;
    console.log(`\nHlavná stránka, ${n} px`);
    const { s, kontext, chyby } = await stranka(prehliadac, obrazovka, '');
    const karta = s.locator('.model').first();
    await karta.scrollIntoViewIfNeeded();
    over(await karta.locator('[data-zvacsit]').isVisible(), `${n}: na karte je lupa`);
    const stretNovinka = await s.evaluate(() =>
      [...document.querySelectorAll('.model')].filter((m) => {
        const l = m.querySelector('[data-zvacsit]').getBoundingClientRect();
        const nov = m.querySelector('[data-pole="novinka"]');
        if (!nov || nov.hidden) return false;
        const r = nov.getBoundingClientRect();
        return l.left < r.right && r.left < l.right && l.top < r.bottom && r.top < l.bottom;
      }).length,
    );
    over(stretNovinka === 0, `${n}: lupa nezakrýva štítok „Novinka“ na žiadnej karte`, String(stretNovinka));
    await karta.locator('[data-zvacsit]').click();
    await pockajNaOkno(s);
    const st = await stavOkna(s);
    over(st.poradie === '1 / 8', `${n}: okno pre ${st.nazov} (${st.poradie})`);
    over(st.sirka <= st.skutocna + 1, `${n}: krídlo ${st.sirka}×${st.vyska} px nie je širšie ako obrázok (${st.skutocna} px)`);
    const rozlozenie = await s.evaluate(kontrolaRozlozenia, { koren: 'dialog[open]', najviac: 8 });
    over(rozlozenie.length === 0, `${n}: v okne sa nič neprekrýva`, rozlozenie.join(' | '));
    await s.screenshot({ path: path.join(CIEL, `zvacsenie-hlavna-${n}.png`) });
    await s.locator('[data-zvacsenie] [data-zv-dekor]').nth(1).click();
    await cakaj(500);
    const naKarte = await karta.locator('[data-pole="nazov"]').first().textContent();
    over((await stavOkna(s)).dekor === naKarte, `${n}: dekor z okna je aj na karte (${naKarte})`);
    over(chyby.length === 0, `${n}: žiadna chyba v konzole`, chyby.join(' | '));
    await kontext.close();
  }
}

// =====================================================================================
// 4. Veľká vzorka: všetky karty, všetky dekory
// =====================================================================================
async function velkaVzorka(prehliadac) {
  console.log('\nVeľká vzorka dekoru');
  {
    const { s, kontext } = await stranka(prehliadac, OBRAZOVKY[3], 'skladom/');
    const karta = s.locator('[data-karta][data-model="Iza pokoj"]');
    await karta.scrollIntoViewIfNeeded();
    await karta.locator('[data-vzorka]').nth(1).click();
    await cakaj(500);
    const vzorka = await karta.evaluate((k) => {
      const v = k.querySelector('[data-velka-vzorka]');
      const obrys = getComputedStyle(v.querySelector('[data-velka-vzorka-obrazok]'), '::after').borderTopWidth;
      return { ukazana: v.dataset.ukazana !== undefined, nazov: v.querySelector('[data-velka-vzorka-nazov]').textContent, obrys };
    });
    over(vzorka.ukazana && vzorka.nazov === 'biela' && vzorka.obrys === '1px', `360: vzorka „biela“ má názov a tenký obrys`, JSON.stringify(vzorka));
    await karta.screenshot({ path: path.join(CIEL, 'zvacsenie-vzorka-karta-360.png') });
    await karta.locator('[data-zvacsit]').click();
    await pockajNaOkno(s);
    over((await stavOkna(s)).vzorka === 'biela', '360: tá istá vzorka je aj v okne so zväčšením');
    await kontext.close();
  }

  const DAVKA = 5;
  for (const obrazovka of OBRAZOVKY) {
    const kontext = await prehliadac.newContext({ viewport: obrazovka.viewport, reducedMotion: 'reduce' });
    let ukazanych = 0;
    let pocetKariet = Infinity;
    let typov = 0;
    const zoznam = [];
    for (let od = 0; od < pocetKariet; od += DAVKA) {
      const s = await kontext.newPage();
      await s.goto(ADRESA + 'skladom/', { waitUntil: 'networkidle' });
      await pripravena(s);
      const vysledok = await s.evaluate(
        async ({ od, po }) => {
          const snimka = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
          const prekryv = (a, b) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
          const chyby = [];
          let ukazanych = 0;
          const karty = [...document.querySelectorAll('[data-karta]')];
          // Každý typ na karte má iný obrázok aj ponuku dekorov.
          const typy = karty.slice(od, po).flatMap((karta) => {
            const rad = [...karta.querySelectorAll('[data-prepni-typ]')];
            return rad.length > 0 ? rad.map((typ) => [karta, typ]) : [[karta, null]];
          });
          for (const [karta, typ] of typy) {
            karta.scrollIntoView({ block: 'center', behavior: 'instant' });
            typ?.click();
            await snimka();
            const lupa = karta.querySelector('[data-zvacsit]');
            const cenovka = () => karta.querySelector('.karta__cenovka').getBoundingClientRect();
            if (lupa) {
              const l = lupa.getBoundingClientRect();
              if (lupa.hidden || l.width === 0) chyby.push(`${karta.dataset.model}: lupa nie je vidno`);
              if (prekryv(l, cenovka())) chyby.push(`${karta.dataset.model}: lupa zakrýva cenovku`);
              const st = karta.querySelector('[data-pole="stitok"]');
              if (st && !st.hidden && prekryv(l, st.getBoundingClientRect())) chyby.push(`${karta.dataset.model}: lupa zakrýva štítok`);
            }
            [...karta.querySelectorAll('[data-dalsie]')].find((t) => t.offsetParent !== null)?.click();
            await snimka();
            for (const tlacidlo of karta.querySelectorAll('[data-vzorka]')) {
              if (tlacidlo.offsetParent === null) continue;
              tlacidlo.click();
              await snimka();
              const vzorka = karta.querySelector('[data-velka-vzorka]');
              if (!vzorka || vzorka.dataset.ukazana === undefined) continue;
              ukazanych += 1;
              const nazov = vzorka.querySelector('[data-velka-vzorka-nazov]').textContent;
              const r = vzorka.getBoundingClientRect();
              const stitok = karta.querySelector('[data-pole="stitok"]');
              const k = karta.getBoundingClientRect();
              const chyba = [];
              if (!nazov) chyba.push('chýba názov');
              if (prekryv(r, cenovka())) chyba.push('zakrýva cenovku');
              if (stitok && !stitok.hidden && prekryv(r, stitok.getBoundingClientRect())) chyba.push('zakrýva štítok');
              if (lupa && prekryv(r, lupa.getBoundingClientRect())) chyba.push('zakrýva lupu');
              if (r.right > k.right + 0.5 || r.left < k.left - 0.5) chyba.push('vytŕča z karty');
              if (chyba.length) chyby.push(`${karta.dataset.model} / ${nazov}: ${chyba.join(', ')}`);
            }
          }
          return { pocet: karty.length, typov: typy.length, ukazanych, chyby };
        },
        { od, po: od + DAVKA },
      );
      pocetKariet = vysledok.pocet;
      ukazanych += vysledok.ukazanych;
      typov += vysledok.typov;
      zoznam.push(...vysledok.chyby);
      await s.close();
    }
    over(
      zoznam.length === 0 && ukazanych > 0,
      `${obrazovka.nazov} px: veľká vzorka (${ukazanych}× pri ${typov} typoch na ${pocetKariet} kartách) ani lupa nič nezakrývajú`,
      [...new Set(zoznam)].slice(0, 6).join(' | '),
    );
    await kontext.close();
  }
}

// =====================================================================================
// 5. Obmedziť pohyb
// =====================================================================================
async function bezPohybu(prehliadac) {
  console.log('\nObmedziť pohyb');
  const { s, kontext } = await stranka(prehliadac, OBRAZOVKY[0], 'skladom/', { reducedMotion: 'reduce' });
  await s.locator('[data-karta] [data-zvacsit]').first().click();
  const animacie = await s.evaluate(() => document.getAnimations().filter((a) => a.effect.getComputedTiming().duration > 1).length + document.querySelectorAll('.zv__letiaci').length);
  over(animacie === 0, 'pri „obmedziť pohyb“ sa okno otvorí bez animácie', `${animacie} animácií`);
  await kontext.close();
}

// =====================================================================================
// 6. Jadro Safari
// =====================================================================================
async function safari() {
  console.log('\nJadro Safari (WebKit)');
  const prehliadac = await webkit.launch();
  try {
    for (const [obrazovka, cesta, karta] of [
      [{ ...OBRAZOVKY[2], deviceScaleFactor: 2 }, 'skladom/', '[data-karta]'],
      [OBRAZOVKY[0], '', '.model'],
    ]) {
      const n = `Safari ${obrazovka.nazov}${cesta ? ' vyhľadávač' : ' hlavná'}`;
      const { s, kontext, chyby } = await stranka(prehliadac, obrazovka, cesta);
      const lupa = s.locator(`${karta} [data-zvacsit]`).first();
      await lupa.scrollIntoViewIfNeeded();
      await lupa.click();
      await pockajNaOkno(s);
      const st = await stavOkna(s);
      over(st.otvorene && st.sirka > 50, `${n}: okno sa otvorí (${st.nazov}, krídlo ${st.sirka}×${st.vyska})`);
      const rozlozenie = await s.evaluate(kontrolaRozlozenia, { koren: 'dialog[open]', najviac: 8 });
      over(rozlozenie.length === 0, `${n}: v okne sa nič neprekrýva`, rozlozenie.join(' | '));
      await s.screenshot({ path: path.join(CIEL, `zvacsenie-safari-${obrazovka.nazov}.png`) });
      await s.keyboard.press('Escape');
      await pockajNaZatvorenie(s);
      over(true, `${n}: Esc okno zavrie`);
      over(chyby.length === 0, `${n}: žiadna chyba v konzole`, chyby.join(' | '));
      await kontext.close();
    }
  } finally {
    await prehliadac.close();
  }
}

const chrome = await chromium.launch({ channel: 'chrome' });
try {
  await vyhladavac(chrome);
  await hlavna(chrome);
  await velkaVzorka(chrome);
  await bezPohybu(chrome);
  await safari();
} catch (chyba) {
  over(false, 'kontrola spadla', chyba?.message?.split('\n')[0] ?? String(chyba));
} finally {
  await chrome.close();
  server.close();
}

const sprava = [`Kontrola zväčšenia dverí – ${new Date().toLocaleString('sk-SK')}`, '', `V poriadku: ${hotove.length}`, `Problémy: ${problemy.length}`, ...problemy.map((p) => `  ! ${p}`)].join('\n');
await writeFile(path.join(CIEL, 'sprava-zvacsenie.txt'), sprava);
console.log(`\nV poriadku: ${hotove.length}, problémy: ${problemy.length}`);
process.exit(problemy.length === 0 ? 0 : 1);
