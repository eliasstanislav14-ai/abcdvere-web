/**
 * KONTROLA A SNÍMKY PODSTRÁNOK (etapa 3)
 *
 * Otvorí zostavený web (priečinok `dist/`) v prehliadači „na pozadí“ a sám
 * prekliká to, čo sa má pred odovzdaním overiť:
 *   /skladom/    filtre, počty, poradie, adresa stránky, tlačidlo späť, panel
 *                filtrov na telefóne, prepínanie dekorov, okno „Mám záujem“,
 *                rovnaká výška kariet, neorezané zvislé názvy dekorov, ceny
 *   formulár     chybové hlásenia, skúšobný režim, úspech, chyba (údaje ostanú),
 *                pasca na roboty – bez toho, aby sa čokoľvek naozaj odoslalo
 *   /katalogy/   odkazy na PDF fungujú, zakázané súbory nie sú zverejnené
 *   /realizacie/ filter skupín, veľký náhľad, ovládanie klávesnicou
 * Na každej stránke a šírke (360, 390, 768, 1440): chyby v konzole, nenačítané
 * súbory, pretŕčanie do strany, chýbajúce obrázky, zástupné texty.
 *
 * Výstup: snímky a `sprava-etapa3.txt` v `test-vystupy/snimky/` (nezverejňuje sa).
 *
 * Spustenie:  npm run build && npm run snimky-podstranky
 *             npm run snimky-podstranky -- https://…/abcdvere-web/   (nasadený web)
 */
import sharp from 'sharp';
import http from 'node:http';
import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spustPrehliadac } from './lib/prehliadac.mjs';
import { rozbal, slug } from '../src/lib/dvere-rozbal.ts';

const KOREN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(KOREN, 'dist');
const CIEL = path.join(KOREN, 'test-vystupy', 'snimky');
const ZAKLAD = '/abcdvere-web/';
const VZDIALENA = process.argv[2];

const OBRAZOVKY = [
  { nazov: '360', width: 360, height: 640, deviceScaleFactor: 2, isMobile: true },
  { nazov: '390', width: 390, height: 844, deviceScaleFactor: 2, isMobile: true },
  { nazov: '768', width: 768, height: 1024, deviceScaleFactor: 1, isMobile: true },
  { nazov: '1440', width: 1440, height: 900, deviceScaleFactor: 1, isMobile: false },
];
const POCITAC = OBRAZOVKY[3];
const TELEFON = OBRAZOVKY[1];

const cakaj = (ms) => new Promise((hotovo) => setTimeout(hotovo, ms));
const problemy = [];
const hotove = [];
const zaznam = (text) => {
  problemy.push(text);
  console.log(`  ! ${text}`);
};
const ok = (text) => {
  hotove.push(text);
  console.log(`  ✓ ${text}`);
};
/** Porovnanie s hlásením: pri zhode ✓, inak problém. */
function over(podmienka, popis, podrobnosti = '') {
  if (podmienka) ok(popis);
  else zaznam(`${popis}${podrobnosti ? ` – ${podrobnosti}` : ''}`);
  return Boolean(podmienka);
}

// ---------------------------------------------------------------------------
// Malý server pre priečinok dist/ (aby skript nezávisel od bežiaceho náhľadu)
// ---------------------------------------------------------------------------

const TYPY = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.pdf': 'application/pdf',
};

async function spustServer() {
  const server = http.createServer(async (poziadavka, odpoved) => {
    try {
      const cesta = decodeURIComponent(new URL(poziadavka.url, 'http://x').pathname);
      if (!cesta.startsWith(ZAKLAD)) {
        odpoved.writeHead(404).end('mimo webu');
        return;
      }
      let subor = path.join(DIST, cesta.slice(ZAKLAD.length));
      if (!subor.startsWith(DIST)) {
        odpoved.writeHead(403).end();
        return;
      }
      if (existsSync(subor) && (await stat(subor)).isDirectory()) subor = path.join(subor, 'index.html');
      if (!existsSync(subor)) {
        odpoved.writeHead(404).end('nenájdené');
        return;
      }
      const hlavicky = { 'content-type': TYPY[path.extname(subor).toLowerCase()] ?? 'application/octet-stream' };
      if (poziadavka.method === 'HEAD') {
        odpoved.writeHead(200, { ...hlavicky, 'content-length': (await stat(subor)).size }).end();
        return;
      }
      odpoved.writeHead(200, hlavicky).end(await readFile(subor));
    } catch (chyba) {
      odpoved.writeHead(500).end(String(chyba));
    }
  });
  await new Promise((hotovo) => server.listen(0, '127.0.0.1', hotovo));
  return { server, adresa: `http://127.0.0.1:${server.address().port}${ZAKLAD}` };
}

// ---------------------------------------------------------------------------
// Pomôcky
// ---------------------------------------------------------------------------

let prehliadac;
let ADRESA;

async function novaStranka(obrazovka, { bezPohybu = false, cesta = '', sledovat = true } = {}) {
  const stranka = await prehliadac.newPage();
  stranka.setDefaultTimeout(20_000);
  stranka.setDefaultNavigationTimeout(60_000);
  await stranka.setViewport({ ...obrazovka, hasTouch: obrazovka.isMobile });
  if (bezPohybu) await stranka.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  const kde = `${cesta || '/'} ${obrazovka.nazov}`;
  if (sledovat) {
    stranka.on('console', (sprava) => {
      if (sprava.type() === 'error') zaznam(`konzola (${kde}): ${sprava.text()}`);
    });
    stranka.on('pageerror', (chyba) => zaznam(`chyba skriptu (${kde}): ${chyba.message}`));
    stranka.on('requestfailed', (poziadavka) => {
      // Prerušené sťahovanie PDF pri kontrole odkazov nie je chyba stránky. Rovnako obrázok, ktorý prehliadač
      // prestal sťahovať, lebo ho stránka medzitým vymenila za iný (rýchle listovanie v náhľade galérie).
      if (poziadavka.failure()?.errorText === 'net::ERR_ABORTED') return;
      if (!poziadavka.url().endsWith('.pdf')) zaznam(`nenačítané (${kde}): ${poziadavka.url()}`);
    });
    stranka.on('response', (odpoved) => {
      if (odpoved.status() >= 400) zaznam(`odpoveď ${odpoved.status()} (${kde}): ${odpoved.url()}`);
    });
  }
  await stranka.goto(ADRESA + cesta, { waitUntil: 'networkidle0' });
  return stranka;
}

const snimka = async (stranka, nazov, moznosti = {}) => {
  await stranka.screenshot({ path: path.join(CIEL, `etapa3-${nazov}.png`), ...moznosti });
};

/** Prejde stránku odhora dole, aby sa načítali aj obrázky „až pri posúvaní“. */
async function prejdiStranku(stranka) {
  await stranka.evaluate(async () => {
    const pockaj = (ms) => new Promise((hotovo) => setTimeout(hotovo, ms));
    const krok = window.innerHeight * 0.9;
    for (let y = 0; y < document.documentElement.scrollHeight; y += krok) {
      // Stránka má plynulé posúvanie – tu treba skočiť hneď, inak by skript nedošiel až na koniec.
      window.scrollTo({ top: y, behavior: 'instant' });
      await pockaj(120);
      // Obrázky, ktoré sú práve na obrazovke, sa musia načítať (najviac 4 s na jeden krok).
      for (let pokus = 0; pokus < 40; pokus += 1) {
        const cakaju = [...document.querySelectorAll('img')].some((img) => {
          const r = img.getBoundingClientRect();
          return r.width > 0 && r.bottom > 0 && r.top < window.innerHeight && !(img.complete && img.naturalWidth > 0);
        });
        if (!cakaju) break;
        await pockaj(100);
      }
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
  });
  // Obrázky v pásoch, ktoré sa posúvajú do strany, sa načítajú až pri posunutí – posunieme ich sami.
  await stranka.evaluate(async () => {
    const pockaj = (ms) => new Promise((hotovo) => setTimeout(hotovo, ms));
    for (const img of document.querySelectorAll('img')) {
      if ((img.complete && img.naturalWidth > 0) || img.closest('dialog:not([open]), [hidden]') || img.offsetParent === null) continue;
      img.scrollIntoView({ behavior: 'instant', block: 'center', inline: 'center' });
      for (let pokus = 0; pokus < 30 && !(img.complete && img.naturalWidth > 0); pokus += 1) await pockaj(100);
    }
    for (const pas of document.querySelectorAll('*')) if (pas.scrollLeft > 0) pas.scrollTo({ left: 0, behavior: 'instant' });
    window.scrollTo({ top: 0, behavior: 'instant' });
  });
  await stranka.waitForNetworkIdle({ idleTime: 400, timeout: 30_000 }).catch(() => {});
}

/** Spoločná kontrola každej stránky: pretŕčanie, obrázky, zástupné texty. */
async function spolocnaKontrola(stranka, kde) {
  await prejdiStranku(stranka);
  const stav = await stranka.evaluate(() => {
    const sirka = window.innerWidth;
    const pretrcaju = [];
    if (document.documentElement.scrollWidth > sirka + 1) {
      for (const prvok of document.querySelectorAll('body *')) {
        const r = prvok.getBoundingClientRect();
        if (r.width > 0 && r.right > sirka + 1 && !prvok.closest('[data-posuvne], .skladom__male, dialog:not([open])')) {
          pretrcaju.push(`${prvok.tagName.toLowerCase()}.${String(prvok.className).split(' ')[0]} (+${Math.round(r.right - sirka)} px)`);
          if (pretrcaju.length >= 4) break;
        }
      }
    }
    const obrazky = [...document.querySelectorAll('img')].filter((img) => {
      if (img.closest('dialog:not([open])') || img.closest('[hidden]')) return false;
      // Obrázok, ktorý sa na tejto šírke vôbec nezobrazuje (napr. vzorky navyše na telefóne), sa načítať nemá.
      if (img.getClientRects().length === 0) return false;
      return !(img.complete && img.naturalWidth > 0);
    });
    return {
      scrollWidth: document.documentElement.scrollWidth,
      sirka,
      pretrcaju,
      zleObrazky: obrazky.slice(0, 5).map((img) => img.currentSrc || img.src || '(bez adresy)'),
      pocetZlych: obrazky.length,
      zastupne: (document.body.innerText.match(/\[DOPLNIŤ[^\]]*\]/g) ?? []).slice(0, 5),
      bezObrazka: document.querySelectorAll('[data-bez-obrazka]').length,
      bezVzorky: document.querySelectorAll('.vzorka__bez').length,
      h1: document.querySelectorAll('h1').length,
    };
  });
  over(stav.scrollWidth <= stav.sirka + 1, `${kde}: nič nepretŕča do strany`, `šírka obsahu ${stav.scrollWidth} px na obrazovke ${stav.sirka} px: ${stav.pretrcaju.join(', ')}`);
  over(stav.pocetZlych === 0, `${kde}: všetky obrázky sa načítali`, `${stav.pocetZlych} nenačítaných, napr. ${stav.zleObrazky.join(', ')}`);
  over(stav.zastupne.length === 0, `${kde}: žiadny zástupný text`, stav.zastupne.join(' '));
  over(stav.bezObrazka === 0, `${kde}: každý model má obrázok krídla`, `${stav.bezObrazka} kariet bez obrázka`);
  over(stav.bezVzorky === 0, `${kde}: každý dekor má vzorku`, `${stav.bezVzorky} vzoriek bez obrázka`);
  over(stav.h1 === 1, `${kde}: jeden hlavný nadpis`, `nadpisov h1: ${stav.h1}`);
}

/** Čo je práve vidno vo vyhľadávači. */
const stavHladaca = (stranka) =>
  stranka.evaluate(() => {
    const viditelna = (prvok) => prvok.offsetParent !== null;
    const karty = [...document.querySelectorAll('[data-karta]')].filter((karta) => !karta.closest('li').hidden);
    return {
      pocet: Number(document.querySelector('#vysledky [data-pocet]')?.textContent ?? NaN),
      adresa: window.location.search,
      nic: !document.querySelector('[data-nic]')?.hidden,
      zvolene: [...document.querySelectorAll('[data-zvolene] li')].map((li) => li.textContent.trim()),
      zrusitVidno: [...document.querySelectorAll('#vysledky [data-zrusit]')].some(viditelna),
      zrusitVypnute: document.querySelector('#vysledky [data-zrusit]')?.disabled ?? null,
      karty: karty.map((karta) => ({
        model: karta.dataset.model,
        znacka: karta.dataset.znacka,
        typ: karta.dataset.typ,
        skladom: karta.querySelector('[data-pole="stav"]').dataset.skladom === '1',
        stav: [...karta.querySelectorAll('[data-pole="stav"] span')].filter(viditelna).map((s) => s.textContent.replace(/ /g, ' ').trim()).join('|'),
        cena: Number(karta.querySelector('[data-pole="cena-citacky"]').textContent.replace(/\D/g, '')),
        cenovka: karta.querySelector('[data-pole="cena"]').textContent.trim(),
        dekor: karta.querySelector('[data-pole="dekor"]').textContent.trim(),
        popisok: karta.querySelector('.popisok').textContent.trim(),
      })),
    };
  });

// ---------------------------------------------------------------------------
// Dáta na nezávislé porovnanie (priamo z dvere.json, nie zo stránky)
// ---------------------------------------------------------------------------

const subor = JSON.parse(await readFile(path.join(KOREN, 'src', 'data', 'dvere.json'), 'utf8'));
const modely = rozbal(subor);
const podlaNazvu = new Map(modely.map((model) => [model.nazov, model]));
const maSkupinu = (model, skupina) => model.ponuky.some((p) => p.dekory.some((d) => d.skupiny.includes(skupina)));
const typModelu = (model) => (model.druh === 'vstupné' ? 'vchodove' : model.typ === 'plné' ? 'plne' : model.typ === 'presklené' ? 'presklene' : '');
const PASMA = { 'do-200': [0, 200], '200-300': [200, 300], '300-400': [300, 400], 'nad-400': [400.01, Infinity] };

// ---------------------------------------------------------------------------
// 1. Vyhľadávač dverí
// ---------------------------------------------------------------------------

async function kontrolaHladaca() {
  console.log('\n— /skladom/: filtre a karty (počítač) —');
  const stranka = await novaStranka(POCITAC, { cesta: 'skladom/' });
  let stav = await stavHladaca(stranka);

  over(stav.pocet === modely.length && stav.karty.length === modely.length, `bez filtra je vidno všetkých ${modely.length} modelov`, `počet ${stav.pocet}, kariet ${stav.karty.length}`);
  over(stav.zrusitVidno && stav.zrusitVypnute === true, 'tlačidlo „Zrušiť filtre“ je vidno aj bez filtra (nedá sa stlačiť)');

  // Poradie: najprv skladom, potom na objednávku, vchodové dvere až na konci.
  const pocetSkladom = modely.filter((m) => m.cenaOdSkladom !== undefined && m.druh !== 'vstupné').length;
  const prveNaObjednavku = stav.karty.findIndex((k) => !k.skladom && k.typ !== 'vchodove');
  const interierove = stav.karty.filter((k) => k.typ !== 'vchodove');
  over(
    interierove.slice(0, pocetSkladom).every((k) => k.skladom) && interierove.slice(pocetSkladom).every((k) => !k.skladom),
    `bez filtra sú najprv dvere skladom (${pocetSkladom}), potom na objednávku`,
    `prvá karta na objednávku je na mieste ${prveNaObjednavku + 1}`,
  );
  const vchodove = stav.karty.map((k, i) => (k.typ === 'vchodove' ? i : -1)).filter((i) => i >= 0);
  over(
    vchodove.length > 0 && vchodove.every((i) => i >= stav.karty.length - vchodove.length),
    `vchodové dvere (${vchodove.length}) sú až na konci`,
    `miesta ${vchodove.map((i) => i + 1).join(', ')} z ${stav.karty.length}`,
  );
  over(
    stav.karty.filter((k) => k.typ === 'vchodove').every((k) => k.popisok.includes('vchodové dvere do bytu')),
    'vchodové dvere sú označené „vchodové dvere do bytu“',
  );
  const poradieHlavnej = subor.hlavnaStranka.map((z) => podlaNazvu.get(z.model)?.nazov ?? z.model);
  const prve = stav.karty.slice(0, poradieHlavnej.length).map((k) => k.model);
  over(JSON.stringify(prve) === JSON.stringify(poradieHlavnej) || prve.every((m, i) => slug(m) === slug(poradieHlavnej[i])), 'prvé karty sú najpredávanejšie modely v poradí z hlavnej stránky', `${prve.join(', ')} ≠ ${poradieHlavnej.join(', ')}`);

  // Texty pásov.
  const pasy = new Set(stav.karty.map((k) => k.stav));
  over(pasy.has(`Skladom, ${subor.lehoty.skladom}`) && pasy.has(`Na objednávku, ${subor.lehoty.objednavka}`) && pasy.size === 2, 'pás karty: „Skladom, do 7 pracovných dní“ / „Na objednávku, 5 až 8 týždňov“', [...pasy].join(' · '));

  // Ceny: každá karta ukazuje cenu, ktorá v dátach pri modeli naozaj je, a je to najnižšia cena kompletu.
  const zleCeny = [];
  for (const karta of stav.karty) {
    const model = podlaNazvu.get(karta.model);
    if (!model) {
      zleCeny.push(`${karta.model}: model nie je v dátach`);
      continue;
    }
    const ocakavana = karta.skladom ? model.cenaOdSkladom : model.cenaOd;
    if (karta.cena !== ocakavana || karta.cenovka !== `${ocakavana},-`) zleCeny.push(`${karta.model}: na karte ${karta.cenovka}, v dátach ${ocakavana}`);
  }
  over(zleCeny.length === 0, `ceny na všetkých ${stav.karty.length} kartách sedia s dátami (najnižšia cena kompletu)`, zleCeny.slice(0, 6).join('; '));

  // Jednotlivé filtre – počty porovnané s dátami.
  const klik = async (filter, hodnota) => {
    await stranka.click(`[data-miesto-filtrov] [data-filter="${filter}"][data-hodnota="${hodnota}"]`);
    await cakaj(120);
    return stavHladaca(stranka);
  };
  const zrus = async () => {
    await stranka.evaluate(() => document.querySelector('#vysledky [data-zrusit]').click());
    await cakaj(120);
  };

  stav = await klik('dostupnost', 'skladom');
  const skladomVsetky = modely.filter((m) => m.cenaOdSkladom !== undefined).length;
  over(stav.pocet === skladomVsetky && stav.karty.every((k) => k.skladom), `filter Skladom: ${skladomVsetky} modelov, všetky s pásom skladom`, `vidno ${stav.pocet}`);
  over(stav.adresa === '?dostupnost=skladom', 'filter sa zapísal do adresy stránky', stav.adresa);
  over(stav.zrusitVypnute === false && stav.zvolene.length === 1, 'zvolený filter je vypísaný a dá sa zrušiť', stav.zvolene.join(', '));
  await snimka(stranka, 'skladom-1440-filter-skladom');

  stav = await klik('farba', 'biela');
  const bieleSkladom = modely.filter((m) => m.ponuky.some((p) => p.dostupnost === 'skladom' && p.dekory.some((d) => d.skupiny.includes('biela')))).length;
  over(stav.pocet === bieleSkladom, `Skladom + Biela: ${bieleSkladom} modelov`, `vidno ${stav.pocet}`);
  over(stav.adresa === '?dostupnost=skladom&farba=biela', 'oba filtre sú v adrese', stav.adresa);
  const nebiele = stav.karty.filter((k) => {
    const model = podlaNazvu.get(k.model);
    return !model.ponuky.some((p) => p.dostupnost === 'skladom' && p.dekory.some((d) => d.nazov === k.dekor && d.skupiny.includes('biela')));
  });
  over(nebiele.length === 0, 'pri filtri Biela karta ukazuje biely dekor, ktorý je skladom', nebiele.map((k) => `${k.model}: ${k.dekor}`).join('; '));

  // Späť a dopredu v prehliadači.
  await stranka.goBack();
  await cakaj(200);
  stav = await stavHladaca(stranka);
  over(stav.pocet === skladomVsetky && stav.adresa === '?dostupnost=skladom', 'tlačidlo späť vráti predošlý filter', `${stav.pocet} ${stav.adresa}`);
  await stranka.goBack();
  await cakaj(200);
  stav = await stavHladaca(stranka);
  over(stav.pocet === modely.length && stav.adresa === '', 'druhé späť vráti stav bez filtra', `${stav.pocet} ${stav.adresa}`);

  // Farba (každá skupina zvlášť), typ, výrobca.
  for (const skupina of subor.farebneSkupiny) {
    stav = await klik('farba', skupina.id);
    const ocakavane = modely.filter((m) => maSkupinu(m, skupina.id)).length;
    over(stav.pocet === ocakavane, `filter Farba „${skupina.nazov}“: ${ocakavane} modelov`, `vidno ${stav.pocet}`);
    await zrus();
  }
  for (const [typ, nazov] of [['plne', 'Plné'], ['presklene', 'Presklené'], ['vchodove', 'Vchodové do bytu']]) {
    stav = await klik('typ', typ);
    const ocakavane = modely.filter((m) => typModelu(m) === typ).length;
    over(stav.pocet === ocakavane && stav.karty.every((k) => k.typ === typ), `filter Typ „${nazov}“: ${ocakavane} modelov`, `vidno ${stav.pocet}`);
    await zrus();
  }
  for (const znacka of [...new Set(modely.map((m) => m.znacka))]) {
    stav = await klik('vyrobca', slug(znacka));
    const ocakavane = modely.filter((m) => m.znacka === znacka).length;
    over(stav.pocet === ocakavane && stav.karty.every((k) => k.znacka === slug(znacka)), `filter Výrobca „${znacka}“: ${ocakavane} modelov`, `vidno ${stav.pocet}`);
    await zrus();
  }
  // Cena: cena na karte musí byť v zvolenom pásme a nikto, kto do pásma patrí najnižšou cenou, nesmie chýbať.
  for (const [pasmo, [od, po]] of Object.entries(PASMA)) {
    stav = await klik('cena', pasmo);
    const mimo = stav.karty.filter((k) => k.cena < od || k.cena > po);
    const maju = new Set(stav.karty.map((k) => k.model));
    const chybaju = modely.filter((m) => m.cenaOd >= od && m.cenaOd <= po && !maju.has(m.nazov));
    over(mimo.length === 0 && chybaju.length === 0 && stav.pocet === stav.karty.length, `filter Cena „${pasmo}“: ${stav.pocet} modelov, ceny na kartách sú v pásme`, `mimo pásma: ${mimo.map((k) => `${k.model} ${k.cena}`).join(', ')}; chýbajú: ${chybaju.map((m) => m.nazov).join(', ')}`);
    await zrus();
  }

  // Zoradenie podľa ceny.
  await stranka.select('[data-zoradit]', 'cena');
  await cakaj(150);
  stav = await stavHladaca(stranka);
  // Vchodové dvere ostávajú na konci aj pri zoradení podľa ceny (rozhodnutie L).
  const ceny = stav.karty.filter((k) => k.typ !== 'vchodove').map((k) => k.cena);
  const poslednaVchodova = stav.karty.slice(-vchodove.length).every((k) => k.typ === 'vchodove');
  over(ceny.every((cena, i) => i === 0 || ceny[i - 1] <= cena) && poslednaVchodova, 'zoradenie „od najlacnejších“ radí karty podľa ceny (vchodové dvere ostávajú na konci)', ceny.slice(0, 12).join(', '));
  over(stav.adresa === '?zoradit=cena', 'zoradenie je v adrese stránky', stav.adresa);
  await stranka.select('[data-zoradit]', 'najpredavanejsie');
  await cakaj(150);

  // Nič nevyhovuje.
  await klik('vyrobca', 'defendoor');
  stav = await klik('cena', 'nad-400');
  const prazdnyText = await stranka.evaluate(() => document.querySelector('[data-nic]')?.innerText ?? '');
  over(stav.pocet === 0 && stav.nic && prazdnyText.includes('Týmto filtrom nezodpovedajú žiadne dvere. Skúste ubrať filter alebo nám napíšte, čo hľadáte.'), 'keď nič nevyhovuje, ukáže sa hlásenie zo zadania', prazdnyText.slice(0, 80));
  await snimka(stranka, 'skladom-1440-nic');
  await stranka.evaluate(() => document.querySelector('[data-nic] [data-zrusit]').click());
  await cakaj(150);
  stav = await stavHladaca(stranka);
  over(stav.pocet === modely.length && !stav.nic, '„Zrušiť filtre“ v hlásení vráti všetky modely');

  // Odkaz s filtrom sa dá poslať: otvorenie adresy s filtrami dá rovnaký výsledok.
  const druha = await novaStranka(POCITAC, { cesta: 'skladom/?dostupnost=skladom&farba=biela' });
  const stavDruhej = await stavHladaca(druha);
  over(stavDruhej.pocet === bieleSkladom, 'adresa s filtrami otvorí rovno vyfiltrovaný zoznam', `vidno ${stavDruhej.pocet}, čakal som ${bieleSkladom}`);
  await druha.close();

  // --- prepínanie dekoru a okno „Mám záujem“ ---
  console.log('\n— /skladom/: dekory a okno s dopytom —');
  const kartaSel = '[data-karta][data-model="Kleopatra"]';
  const pred = await stranka.$eval(kartaSel, (k) => ({ dekor: k.querySelector('[data-pole="dekor"]').textContent, src: k.querySelector('[data-kridlo] img')?.currentSrc }));
  await stranka.click(`${kartaSel} [data-vzorka="1"]`);
  // Nový obrázok sa najprv stiahne a až potom zasunie – cez internet to chvíľu trvá.
  await stranka.waitForFunction((sel, povodny) => document.querySelector(`${sel} [data-kridlo] img`)?.currentSrc !== povodny, { timeout: 10_000 }, kartaSel, pred.src).catch(() => {});
  await cakaj(700);
  const po = await stranka.$eval(kartaSel, (k) => ({
    dekor: k.querySelector('[data-pole="dekor"]').textContent,
    src: k.querySelector('[data-kridlo] img')?.currentSrc,
    cena: Number(k.querySelector('[data-pole="cena-citacky"]').textContent.replace(/\D/g, '')),
    stlacene: k.querySelector('[data-vzorka][aria-pressed="true"] .len-pre-citacky')?.textContent,
    tlacidlo: k.querySelector('[data-zaujem]').dataset.dekor,
  }));
  const kleopatra = podlaNazvu.get('Kleopatra');
  const cenyDekoru = kleopatra.ponuky.filter((p) => p.dostupnost === 'skladom' && p.dekory.some((d) => d.nazov === po.dekor)).flatMap((p) => p.ceny.map((c) => c.cena));
  over(po.dekor !== pred.dekor && po.stlacene === po.dekor && po.tlacidlo === po.dekor, `klik na vzorku zmení dekor (Kleopatra: ${pred.dekor} → ${po.dekor})`);
  over(po.src !== pred.src, 'pri dekore s vlastným obrázkom sa zmení aj obrázok krídla');
  over(cenyDekoru.length > 0 && po.cena === Math.min(...cenyDekoru), `cena sa prepne na cenu zvoleného dekoru (${po.cena} €)`, `v dátach ${cenyDekoru.join(', ')}`);

  await stranka.click(`${kartaSel} [data-zaujem]`);
  await stranka.waitForSelector('[data-dopyt-okno][open]');
  const okno = await stranka.evaluate(() => {
    const o = document.querySelector('[data-dopyt-okno]');
    return {
      model: o.querySelector('[name="model"]').value,
      dekor: o.querySelector('[name="dekor"]').value,
      fokus: document.activeElement?.getAttribute('name'),
      adresa: window.location.hash,
    };
  });
  over(okno.model === 'Kleopatra' && okno.dekor === po.dekor, `„Mám záujem“ otvorí dopyt s predvyplneným modelom a dekorom (${okno.model}, ${okno.dekor})`);
  over(okno.fokus === 'pocet', 'kurzor je v prvom poli, ktoré treba vyplniť', `fokus: ${okno.fokus}`);
  await snimka(stranka, 'skladom-1440-okno-dopyt');
  await stranka.keyboard.press('Escape');
  await cakaj(150);
  const poZavreti = await stranka.evaluate(() => ({
    otvorene: document.querySelector('[data-dopyt-okno]').open,
    fokus: document.activeElement?.closest('[data-karta]')?.dataset.model ?? '',
    jeTlacidlo: document.activeElement?.hasAttribute('data-zaujem'),
  }));
  over(!poZavreti.otvorene && poZavreti.fokus === 'Kleopatra' && poZavreti.jeTlacidlo, 'Esc okno zavrie a vráti fokus na tlačidlo, z ktorého sa otvorilo');

  // „+N“ rozbalí ďalšie dekory.
  const rozbalenie = await stranka.evaluate(() => {
    const tlacidlo = [...document.querySelectorAll('[data-karta] [data-dalsie]')].find((t) => t.offsetParent !== null);
    if (!tlacidlo) return null;
    const karta = tlacidlo.closest('[data-karta]');
    const pred = [...karta.querySelectorAll('[data-vzorka]')].filter((v) => v.offsetParent !== null).length;
    tlacidlo.click();
    const po = [...karta.querySelectorAll('[data-vzorka]')].filter((v) => v.offsetParent !== null).length;
    return { model: karta.dataset.model, pred, po, navyse: Number(tlacidlo.textContent.replace(/\D/g, '')) };
  });
  over(rozbalenie && rozbalenie.po > rozbalenie.pred, `tlačidlo „+N“ ukáže ďalšie dekory (${rozbalenie?.model}: ${rozbalenie?.pred} → ${rozbalenie?.po})`);

  // --- klávesnica ---
  console.log('\n— /skladom/: klávesnica —');
  await stranka.reload({ waitUntil: 'networkidle0' });
  await stranka.evaluate(() => document.querySelector('[data-miesto-filtrov] [data-filter="farba"][data-hodnota="biela"]').focus());
  await stranka.keyboard.press('Space');
  await cakaj(150);
  stav = await stavHladaca(stranka);
  const obrys = await stranka.evaluate(() => {
    const s = getComputedStyle(document.activeElement);
    return { sirka: parseFloat(s.outlineWidth), styl: s.outlineStyle };
  });
  over(stav.adresa === '?farba=biela', 'filter sa dá zapnúť klávesnicou (medzerník)', stav.adresa);
  over(obrys.styl !== 'none' && obrys.sirka >= 2, 'prvok s fokusom má viditeľný obrys', `${obrys.styl} ${obrys.sirka}px`);
  // Tabulátorom sa dá dostať na vzorku dekoru aj na tlačidlo „Mám záujem“.
  const navstivene = new Set();
  for (let i = 0; i < 60; i += 1) {
    await stranka.keyboard.press('Tab');
    const co = await stranka.evaluate(() => {
      const p = document.activeElement;
      if (!p) return '';
      if (p.hasAttribute('data-vzorka')) return 'vzorka';
      if (p.hasAttribute('data-zaujem')) return 'zaujem';
      if (p.hasAttribute('data-zoradit')) return 'zoradit';
      if (p.hasAttribute('data-zrusit')) return 'zrusit';
      return p.tagName;
    });
    navstivene.add(co);
    if (navstivene.has('vzorka') && navstivene.has('zaujem')) break;
  }
  over(navstivene.has('vzorka') && navstivene.has('zaujem'), 'tabulátorom sa dá prejsť na vzorky dekorov aj na „Mám záujem“', [...navstivene].join(', '));
  await stranka.keyboard.press('Enter');
  const otvoreneKlavesom = await stranka.waitForSelector('[data-dopyt-okno][open]', { timeout: 3000 }).then(() => true, () => false);
  over(otvoreneKlavesom, 'okno s dopytom sa dá otvoriť klávesom Enter');
  await stranka.keyboard.press('Escape');
  await stranka.close();

  // --- vypnuté animácie ---
  const pokojna = await novaStranka(POCITAC, { cesta: 'skladom/', bezPohybu: true });
  await pokojna.click(`${kartaSel} [data-vzorka="1"]`);
  const animacie = await pokojna.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running' && (a.effect?.getTiming().duration ?? 0) > 50).length);
  over(animacie === 0, 'pri vypnutých animáciách sa obrázok dverí prepne bez pohybu', `bežiacich animácií: ${animacie}`);
  await pokojna.close();

  // --- telefón: panel filtrov, výška kariet, zvislé názvy ---
  console.log('\n— /skladom/: telefón —');
  const mobil = await novaStranka(TELEFON, { cesta: 'skladom/' });
  const filtreSkryte = await mobil.evaluate(() => document.querySelector('[data-miesto-filtrov]').offsetParent === null);
  over(filtreSkryte, 'na telefóne sú filtre schované v paneli');
  await mobil.click('[data-otvor-filtre]');
  await mobil.waitForSelector('[data-panel][open]');
  await mobil.click('[data-panel] [data-filter="dostupnost"][data-hodnota="skladom"]');
  await mobil.click('[data-panel] [data-filter="farba"][data-hodnota="biela"]');
  await cakaj(150);
  await snimka(mobil, 'skladom-390-panel-filtrov');
  const vPaneli = await mobil.evaluate(() => document.querySelector('[data-panel] [data-zavri-filtre].tlacidlo').innerText.replace(/\s+/g, ' ').trim());
  await mobil.click('[data-panel] [data-zavri-filtre].tlacidlo');
  await cakaj(200);
  const poPaneli = await mobil.evaluate(() => ({
    tlacidlo: document.querySelector('[data-otvor-filtre]').innerText.replace(/\s+/g, ' ').trim(),
    otvoreny: document.querySelector('[data-panel]').open,
  }));
  stav = await stavHladaca(mobil);
  over(poPaneli.tlacidlo === 'Filtre (2)' && !poPaneli.otvoreny, 'po zvolení dvoch filtrov má tlačidlo text „Filtre (2)“', poPaneli.tlacidlo);
  over(stav.pocet === bieleSkladom && vPaneli.includes(String(bieleSkladom)), `panel ukazuje počet výsledkov („${vPaneli}“) a zoznam ho dodrží`, `vidno ${stav.pocet}`);
  await snimka(mobil, 'skladom-390-po-filtri');
  await mobil.evaluate(() => document.querySelector('#vysledky [data-zrusit]').click());
  await cakaj(150);

  for (const obrazovka of OBRAZOVKY) {
    const s = obrazovka === TELEFON ? mobil : await novaStranka(obrazovka, { cesta: 'skladom/' });
    const rozmery = await s.evaluate(() => {
      const karty = [...document.querySelectorAll('[data-karta]')].filter((k) => !k.closest('li').hidden);
      const riadky = new Map();
      for (const karta of karty) {
        const r = karta.getBoundingClientRect();
        const top = Math.round(r.top + window.scrollY);
        if (!riadky.has(top)) riadky.set(top, []);
        riadky.get(top).push(Math.round(r.height));
      }
      const pasy = karty.map((k) => {
        const pas = k.querySelector('[data-pole="stav"]');
        const text = [...pas.querySelectorAll('span')].find((x) => x.offsetParent !== null);
        return {
          vyska: Math.round(pas.getBoundingClientRect().height),
          pretrca: pas.scrollWidth > pas.clientWidth + 1 || pas.scrollHeight > pas.clientHeight + 1,
          riadkov: text ? Math.round(text.getBoundingClientRect().height / parseFloat(getComputedStyle(text).lineHeight)) : 0,
          skladom: pas.dataset.skladom === '1',
          vnutri: text ? text.getBoundingClientRect().top >= pas.getBoundingClientRect().top - 0.5 && text.getBoundingClientRect().bottom <= pas.getBoundingClientRect().bottom + 0.5 : false,
          text: text?.textContent.replace(/ /g, ' ').trim(),
          model: k.dataset.model,
        };
      });
      const zvisle = karty.map((k) => {
        const z = k.querySelector('[data-pole="zvislo"]');
        const javisko = k.querySelector('.karta__javisko').getBoundingClientRect();
        const r = z.getBoundingClientRect();
        const s = getComputedStyle(z);
        return {
          model: k.dataset.model,
          text: z.textContent.trim(),
          orezane: z.scrollWidth > z.clientWidth + 1 || z.scrollHeight > z.clientHeight + 1 || s.textOverflow === 'ellipsis',
          mimo: r.top < javisko.top - 1 || r.bottom > javisko.bottom + 1 || r.left < javisko.left - 1 || r.right > javisko.right + 1,
        };
      });
      return {
        stlpcov: Math.max(...[...riadky.values()].map((v) => v.length)),
        nerovne: [...riadky.values()].filter((v) => new Set(v).size > 1).length,
        vyskyPasov: [...new Set(pasy.map((p) => p.vyska))],
        zlePasy: pasy.filter((p) => p.pretrca || !p.vnutri || p.riadkov > (p.skladom ? 1 : 2)).slice(0, 4).map((p) => `${p.model}: „${p.text}“ (${p.riadkov} riadky)`),
        dvojriadkove: pasy.filter((p) => p.riadkov === 2).length,
        textyPasov: [...new Set(pasy.map((p) => p.text))],
        zleZvisle: zvisle.filter((z) => z.text && (z.orezane || z.mimo)).slice(0, 5).map((z) => `${z.model}: ${z.text}`),
        najdlhsi: zvisle.map((z) => z.text).sort((a, b) => b.length - a.length)[0],
      };
    });
    const kde = `/skladom/ ${obrazovka.nazov}`;
    over(rozmery.nerovne === 0, `${kde}: karty v jednom riadku sú rovnako vysoké (${rozmery.stlpcov} stĺpce)`, `nerovných riadkov: ${rozmery.nerovne}`);
    over(rozmery.vyskyPasov.length === 1 && rozmery.zlePasy.length === 0, `${kde}: horný pás je všade rovnako vysoký a text sa doň celý zmestí${rozmery.dvojriadkove ? ` („Na objednávku,“ + lehota na dvoch riadkoch: ${rozmery.dvojriadkove} kariet)` : ''}`, `výšky ${rozmery.vyskyPasov.join('/')} px; ${rozmery.zlePasy.join('; ')}`);
    over(rozmery.zleZvisle.length === 0, `${kde}: zvislé názvy dekorov nie sú orezané (najdlhší: „${rozmery.najdlhsi}“)`, rozmery.zleZvisle.join('; '));
    if (obrazovka.isMobile && obrazovka.width < 640) {
      over(rozmery.stlpcov === 2, `${kde}: výsledky sú v dvoch stĺpcoch`, `stĺpcov: ${rozmery.stlpcov}`);
      over(rozmery.textyPasov.includes(`Skladom ${subor.lehoty.skladomKratko}`), `${kde}: pás skladom je skrátený na „Skladom ${subor.lehoty.skladomKratko}“`, rozmery.textyPasov.join(' · '));
    }
    await spolocnaKontrola(s, kde);
    await snimka(s, `skladom-${obrazovka.nazov}`);
    // Druhá snímka: prechod medzi dverami skladom a na objednávku.
    await s.evaluate(() => {
      const prva = [...document.querySelectorAll('[data-karta]')].find((k) => k.querySelector('[data-pole="stav"]').dataset.skladom === '0');
      prva?.querySelector('[data-pole="stav"]').scrollIntoView({ behavior: 'instant', block: 'center' });
    });
    await cakaj(500);
    await snimka(s, `skladom-${obrazovka.nazov}-objednavka`);
    // Tretia: karta s najdlhším zvislým názvom dekoru.
    await s.evaluate((najdlhsi) => {
      const karta = [...document.querySelectorAll('[data-karta]')].find((k) => k.querySelector('[data-pole="zvislo"]').textContent.trim() === najdlhsi);
      karta?.scrollIntoView({ behavior: 'instant', block: 'center' });
    }, rozmery.najdlhsi);
    await cakaj(500);
    await snimka(s, `skladom-${obrazovka.nazov}-dlhy-dekor`);
    if (s !== mobil) await s.close();
  }
  await mobil.close();
}

// ---------------------------------------------------------------------------
// 2. Dopytový formulár
// ---------------------------------------------------------------------------

async function kontrolaFormulara() {
  console.log('\n— dopytový formulár —');
  const stranka = await novaStranka(TELEFON, { cesta: 'skladom/', sledovat: false });
  const chybyStranky = [];
  stranka.on('pageerror', (chyba) => chybyStranky.push(chyba.message));

  // Zachytíme všetko, čo by formulár chcel poslať von – nič naozaj neodíde.
  const poslane = [];
  let odpovedSluzby = { status: 200, body: JSON.stringify({ success: true }) };
  await stranka.setRequestInterception(true);
  stranka.on('request', (poziadavka) => {
    if (!poziadavka.url().includes('web3forms.com')) {
      poziadavka.continue();
      return;
    }
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'POST, OPTIONS', 'access-control-allow-headers': 'content-type, accept' };
    // Prehliadač sa pred odoslaním JSON-u najprv opýta, či smie (požiadavka OPTIONS).
    if (poziadavka.method() === 'OPTIONS') {
      poziadavka.respond({ status: 204, headers: cors });
      return;
    }
    poslane.push({ url: poziadavka.url(), telo: poziadavka.postData() });
    poziadavka.respond({ status: odpovedSluzby.status, contentType: 'application/json', headers: cors, body: odpovedSluzby.body });
  });

  const F = '#dopyt [data-dopyt]';
  // Skok bez plynulého posúvania – inak by klik na tlačidlo trafil vedľa, kým sa stránka ešte hýbe.
  await stranka.$eval('#dopyt', (prvok) => prvok.scrollIntoView({ behavior: 'instant' }));
  await cakaj(300);
  const rezim = await stranka.$eval(F, (f) => ({ kluc: f.dataset.kluc, hlasenie: f.querySelector('[data-dopyt-skuska]')?.innerText ?? '' }));
  const skusobny = rezim.kluc === '';
  if (skusobny) over(rezim.hlasenie.includes('skúšobnom režime'), 'formulár bez kľúča jasne hlási skúšobný režim', rezim.hlasenie.slice(0, 60));

  // 1. Prázdny formulár → hlásenia po slovensky, nič sa neodošle.
  await stranka.click(`${F} [data-dopyt-odoslat]`);
  await cakaj(150);
  const chyby = await stranka.$eval(F, (f) => ({
    texty: Object.fromEntries([...f.querySelectorAll('[data-chyba]:not([hidden])')].map((p) => [p.dataset.chyba, p.textContent])),
    fokus: document.activeElement?.getAttribute('name'),
    neplatne: f.querySelectorAll('[aria-invalid="true"]').length,
  }));
  over(Object.keys(chyby.texty).length === 7 && chyby.fokus === 'model' && chyby.neplatne > 0, 'prázdny formulár: pri každom povinnom poli je hlásenie a kurzor skočí na prvé', JSON.stringify(Object.keys(chyby.texty)));
  over(poslane.length === 0, 'neúplný formulár sa neodosiela');
  await snimka(stranka, 'formular-390-chyby', { fullPage: false });

  const vypln = async (udaje) => {
    for (const [nazov, hodnota] of Object.entries(udaje)) {
      await stranka.$eval(`${F} [name="${nazov}"]`, (pole, h) => {
        pole.value = h;
        pole.dispatchEvent(new Event('input', { bubbles: true }));
      }, hodnota);
    }
  };
  const UDAJE = { model: 'Kleopatra', dekor: 'dub wotan', pocet: '5', mesto: 'Prešov', meno: 'Skúšobný Zákazník', telefon: '', email: 'skuska@example.com', poznamka: 'Skúška formulára.' };

  // 2. Zlý e-mail → hlásenie pri kontakte.
  await vypln({ ...UDAJE, email: 'skuska@' });
  await stranka.click(`${F} [name="montaz"][value="áno"]`);
  await stranka.click(`${F} [name="suhlas"]`);
  await stranka.click(`${F} [data-dopyt-odoslat]`);
  await cakaj(150);
  const zlyEmail = await stranka.$eval(F, (f) => Object.fromEntries([...f.querySelectorAll('[data-chyba]:not([hidden])')].map((p) => [p.dataset.chyba, p.textContent])));
  over(Object.keys(zlyEmail).length === 1 && /E-mail nie je celý/.test(zlyEmail.kontakt ?? ''), 'neúplný e-mail formulár nepustí a povie prečo', JSON.stringify(zlyEmail));
  await vypln({ email: UDAJE.email });

  // Od načítania stránky musia prejsť aspoň 3 sekundy (ochrana proti robotom).
  await cakaj(3200);

  // 3. Skúšobný režim (bez kľúča): nič sa neodošle a formulár to povie.
  if (skusobny) {
    await stranka.click(`${F} [data-dopyt-odoslat]`);
    await cakaj(300);
    const hlasenie = await stranka.$eval(`${F} [data-dopyt-sprava]`, (p) => p.innerText);
    over(hlasenie.startsWith('Skúšobný režim: dopyt sa neodoslal') && hlasenie.includes('„Dopyt z webu – Kleopatra, Prešov“') && poslane.length === 0, 'skúšobný režim: nič neodíde, formulár ukáže predmet správy „Dopyt z webu – Kleopatra, Prešov“', hlasenie.slice(0, 120));
    await snimka(stranka, 'formular-390-skusobny-rezim', { fullPage: false });
    await stranka.click(`${F} [data-dopyt-novy]`);
    await cakaj(100);
  }

  // 4. S kľúčom (len v tejto skúške, vymyslený) – služba odpovie chybou: hlásenie zo zadania, údaje ostanú.
  await stranka.$eval(F, (f) => (f.dataset.kluc = 'SKUSOBNY-KLUC-LEN-PRE-TEST'));
  await vypln(UDAJE);
  await stranka.$eval(`${F} [name="montaz"][value="áno"]`, (p) => (p.checked = true));
  await stranka.$eval(`${F} [name="suhlas"]`, (p) => (p.checked = true));
  odpovedSluzby = { status: 500, body: JSON.stringify({ success: false, message: 'chyba' }) };
  await stranka.click(`${F} [data-dopyt-odoslat]`);
  await stranka.waitForFunction((sel) => !document.querySelector(`${sel} [data-dopyt-sprava]`).hidden, {}, F);
  const poChybe = await stranka.$eval(F, (f) => ({
    hlasenie: f.querySelector('[data-dopyt-sprava]').innerText,
    model: f.querySelector('[name="model"]').value,
    mesto: f.querySelector('[name="mesto"]').value,
    poznamka: f.querySelector('[name="poznamka"]').value,
    poliaVidno: !f.querySelector('[data-dopyt-polia]').hidden,
  }));
  over(poChybe.hlasenie === 'Dopyt sa nepodarilo odoslať. Skúste to znova alebo zavolajte 0918 729 707.', 'pri chybe odoslania je hlásenie presne podľa zadania', poChybe.hlasenie);
  over(poChybe.poliaVidno && poChybe.model === UDAJE.model && poChybe.mesto === UDAJE.mesto && poChybe.poznamka === UDAJE.poznamka, 'pri chybe ostanú vyplnené údaje vo formulári');
  await snimka(stranka, 'formular-390-chyba-odoslania', { fullPage: false });

  // 5. Služba odpovie úspechom: potvrdenie zo zadania a správne zložená správa.
  odpovedSluzby = { status: 200, body: JSON.stringify({ success: true }) };
  await stranka.click(`${F} [data-dopyt-odoslat]`);
  await stranka.waitForFunction((sel) => document.querySelector(`${sel} [data-dopyt-polia]`).hidden, {}, F);
  const uspech = await stranka.$eval(`${F} [data-dopyt-sprava]`, (p) => p.innerText);
  over(uspech === 'Dopyt je odoslaný. Ozveme sa vám najneskôr nasledujúci pracovný deň.', 'po odoslaní je potvrdenie presne podľa zadania', uspech);
  const sprava = JSON.parse(poslane.at(-1)?.telo ?? '{}');
  over(poslane.length === 2 && poslane.every((p) => p.url === 'https://api.web3forms.com/submit'), 'formulár posiela len na službu Web3Forms', poslane.map((p) => p.url).join(', '));
  over(sprava.subject === 'Dopyt z webu – Kleopatra, Prešov', 'predmet správy je „Dopyt z webu – {model}, {mesto}“', sprava.subject);
  const hodnoty = Object.values(sprava).join(' | ');
  over(['Kleopatra', 'dub wotan', '5', 'Prešov', 'áno', 'Skúšobný Zákazník', 'skuska@example.com', 'Skúška formulára.'].every((h) => hodnoty.includes(h)), 'správa obsahuje všetky vyplnené polia', Object.keys(sprava).join(', '));
  await snimka(stranka, 'formular-390-odoslane', { fullPage: false });

  // 6. Pasca na roboty: vyplnené skryté pole → nič neodíde.
  await stranka.click(`${F} [data-dopyt-novy]`);
  await vypln({ ...UDAJE, web: 'http://spam.example' });
  await stranka.$eval(`${F} [name="montaz"][value="áno"]`, (p) => (p.checked = true));
  await stranka.$eval(`${F} [name="suhlas"]`, (p) => (p.checked = true));
  const predRobotom = poslane.length;
  await stranka.click(`${F} [data-dopyt-odoslat]`);
  await cakaj(400);
  over(poslane.length === predRobotom, 'pasca na roboty: pri vyplnenom skrytom poli sa nič neodošle');
  const pasca = await stranka.$eval(`${F} [name="web"]`, (pole) => {
    const r = pole.closest('.dopyt__pasca').getBoundingClientRect();
    return { vidno: r.right > 0 && r.left < window.innerWidth && r.width > 1 && r.height > 1, tab: pole.tabIndex };
  });
  over(!pasca.vidno && pasca.tab === -1, 'skryté pole človek nevidí a tabulátorom sa naň nedostane');
  over(chybyStranky.length === 0, 'formulár počas skúšok nevyhodil žiadnu chybu skriptu', chybyStranky.join('; '));
  await stranka.close();

  // Hlavná stránka: „Mám záujem“ pri modeli a „Poslať dopyt“ pri sortimente otvoria to isté okno.
  const hlavna = await novaStranka(POCITAC, { cesta: '' });
  await hlavna.evaluate(() => document.querySelector('#skladom [data-zaujem]').click());
  await hlavna.waitForSelector('[data-dopyt-okno][open]');
  const zHlavnej = await hlavna.evaluate(() => ({ model: document.querySelector('[data-dopyt-okno] [name="model"]').value, dekor: document.querySelector('[data-dopyt-okno] [name="dekor"]').value }));
  over(zHlavnej.model !== '' && zHlavnej.dekor !== '', `hlavná stránka: „Mám záujem“ otvorí dopyt s modelom a dekorom (${zHlavnej.model}, ${zHlavnej.dekor})`);
  await snimka(hlavna, 'hlavna-1440-okno-dopyt');
  await hlavna.keyboard.press('Escape');
  await hlavna.evaluate(() => document.querySelector('#sortiment [data-zaujem]').click());
  await hlavna.waitForSelector('[data-dopyt-okno][open]');
  const zoSortimentu = await hlavna.evaluate(() => document.querySelector('[data-dopyt-okno] [name="model"]').value);
  over(zoSortimentu === 'Bezpečnostné dvere SOFIA', 'sortiment: „Poslať dopyt“ predvyplní „Bezpečnostné dvere SOFIA“', zoSortimentu);
  await hlavna.keyboard.press('Escape');

  // Odkazy z hlavnej stránky na nové podstránky.
  const odkazy = await hlavna.evaluate(() => ({
    menu: [...document.querySelectorAll('#hlavne-menu a')].map((a) => `${a.textContent.trim()} → ${a.getAttribute('href')}`),
    dvere: [...document.querySelectorAll('[data-dvere]')].map((a) => a.getAttribute('href')),
    vsetky: document.querySelector('.skladom__vsetky a')?.getAttribute('href'),
    galeria: document.querySelector('.realizacie__viac a')?.getAttribute('href'),
  }));
  over(odkazy.menu.some((o) => o === `Dvere skladom → ${ZAKLAD}skladom/`) && odkazy.menu.some((o) => o === `Katalógy → ${ZAKLAD}katalogy/`), 'menu: „Dvere skladom“ a „Katalógy“ vedú na podstránky', odkazy.menu.join('; '));
  over(odkazy.dvere.includes(`${ZAKLAD}skladom/?dostupnost=skladom`) && odkazy.dvere.includes(`${ZAKLAD}katalogy/`), 'úvod: dvere „Skladom“ vedú na vyhľadávač s filtrom skladom, dvere „Katalógy“ na katalógy', odkazy.dvere.join(', '));
  over(odkazy.vsetky === `${ZAKLAD}skladom/?dostupnost=skladom` && odkazy.galeria === `${ZAKLAD}realizacie/`, 'hlavná stránka má odkaz na všetky dvere skladom a na celú galériu');
  await hlavna.close();
}

// ---------------------------------------------------------------------------
// 3. Katalógy
// ---------------------------------------------------------------------------

async function kontrolaKatalogov() {
  console.log('\n— /katalogy/ —');
  const zoznam = JSON.parse(await readFile(path.join(KOREN, 'src', 'data', 'katalogy.json'), 'utf8'));
  const zverejnene = zoznam.skupiny.flatMap((s) => s.katalogy).filter((k) => k.zverejnit !== false);
  const skryte = zoznam.skupiny.flatMap((s) => s.katalogy).filter((k) => k.zverejnit === false);

  for (const obrazovka of OBRAZOVKY) {
    const stranka = await novaStranka(obrazovka, { cesta: 'katalogy/' });
    const kde = `/katalogy/ ${obrazovka.nazov}`;
    await spolocnaKontrola(stranka, kde);
    await snimka(stranka, `katalogy-${obrazovka.nazov}`);
    await snimka(stranka, `katalogy-${obrazovka.nazov}-cela`, { fullPage: true });

    if (obrazovka === POCITAC) {
      const obsah = await stranka.evaluate(() => ({
        skupiny: [...document.querySelectorAll('.skupina__nadpis')].map((h) => h.textContent.trim()),
        karty: [...document.querySelectorAll('.katalog')].map((k) => ({
          nazov: k.querySelector('h3').textContent.trim(),
          udaje: k.querySelector('.katalog__udaje').textContent.trim(),
          tlacidlo: k.querySelector('.katalog__stiahnut').innerText.replace(/\s+/g, ' ').trim(),
          odkaz: k.querySelector('.katalog__stiahnut').getAttribute('href'),
        })),
        letaky: document.querySelectorAll('.letaky__zoznam img').length,
        letakyOdkaz: document.querySelector('.letaky__tlacidla a[download]')?.getAttribute('href'),
        letakyTlacidlo: document.querySelector('.letaky__tlacidla a[download]')?.innerText.replace(/\s+/g, ' ').trim(),
        vsetkyOdkazy: [...document.querySelectorAll('a[href]')].map((a) => a.getAttribute('href')),
        formular: Boolean(document.querySelector('#dopyt [data-dopyt]')),
      }));
      over(JSON.stringify(obsah.skupiny) === JSON.stringify(zoznam.skupiny.map((s) => s.nazov)), `tri skupiny: ${obsah.skupiny.join(' · ')}`);
      over(obsah.karty.length === zverejnene.length && obsah.letaky === 4, `${obsah.karty.length} katalógov a 4 letáky ako obrázky`, `kariet ${obsah.karty.length}, čakal som ${zverejnene.length}`);
      over(obsah.karty.every((k) => /^Stiahnuť katalóg \(PDF, [\d,]+ MB\)/.test(k.tlacidlo) && /\d+ (strana|strany|strán)$/.test(k.udaje)), 'každý katalóg má počet strán a tlačidlo „Stiahnuť katalóg (PDF, X MB)“', obsah.karty.map((k) => `${k.udaje} | ${k.tlacidlo}`).slice(0, 3).join(' ; '));
      over(obsah.formular, 'na konci stránky je dopytový formulár');

      // Každý odkaz na PDF naozaj vedie na PDF a veľkosť na tlačidle sedí so súborom.
      const pdfOdkazy = [...obsah.karty.map((k) => ({ odkaz: k.odkaz, tlacidlo: k.tlacidlo })), { odkaz: obsah.letakyOdkaz, tlacidlo: obsah.letakyTlacidlo }];
      const zle = [];
      for (const { odkaz, tlacidlo } of pdfOdkazy) {
        const odpoved = await fetch(new URL(odkaz, ADRESA), { method: 'HEAD' });
        const velkost = Number(odpoved.headers.get('content-length'));
        const mb = velkost / 1048576;
        const text = `${mb >= 10 ? Math.round(mb) : mb.toFixed(1).replace('.', ',')} MB`;
        if (odpoved.status !== 200 || !String(odpoved.headers.get('content-type')).includes('pdf')) zle.push(`${odkaz}: ${odpoved.status} ${odpoved.headers.get('content-type')}`);
        else if (!tlacidlo.includes(`(PDF, ${text})`)) zle.push(`${odkaz}: tlačidlo „${tlacidlo}“, súbor má ${text}`);
        else if (mb > 50) zle.push(`${odkaz}: ${text} je viac než 50 MB`);
      }
      over(zle.length === 0, `všetkých ${pdfOdkazy.length} odkazov na PDF funguje, veľkosť na tlačidle sedí a nič nemá nad 50 MB`, zle.join('; '));

      const zakazane = obsah.vsetkyOdkazy.filter((o) => /defendoor|pl_def|nezverej/i.test(o) || skryte.some((k) => o.includes(k.subor)));
      over(zakazane.length === 0, 'na stránke nie je odkaz na poľský katalóg Defendoor ani na nezverejnené katalógy', zakazane.join(', '));
    }
    await stranka.close();
  }

  // Čo je naozaj vo zverejnenom priečinku.
  if (!VZDIALENA) {
    const subory = (await readdir(path.join(DIST, 'katalogy'))).filter((s) => s.toLowerCase().endsWith('.pdf')).sort();
    const cakane = [...zverejnene.map((k) => k.subor), zoznam.letaky.subor].sort();
    over(JSON.stringify(subory) === JSON.stringify(cakane), `v priečinku na zverejnenie je presne ${cakane.length} PDF zo zoznamu`, `navyše alebo chýba: ${subory.filter((s) => !cakane.includes(s)).concat(cakane.filter((s) => !subory.includes(s))).join(', ')}`);
    const vsetko = await readdir(DIST, { recursive: true });
    // Vzorky dekorov Defendoor (obrázky) na webe byť majú – zakázaný je len katalóg výrobcu vo formáte PDF.
    const podozrive = vsetko.filter((s) => /pl_def|nezverej|\.zip$/i.test(s) || (/defendoor/i.test(s) && /\.pdf$/i.test(s)) || skryte.some((k) => s.endsWith(k.subor)));
    over(podozrive.length === 0, 'v zostavenom webe nie je poľský katalóg, zip ani nezverejnený katalóg', podozrive.join(', '));
  }
}

// ---------------------------------------------------------------------------
// 4. Realizácie
// ---------------------------------------------------------------------------

async function kontrolaRealizacii() {
  console.log('\n— /realizacie/ —');
  const galeria = JSON.parse(await readFile(path.join(KOREN, 'src', 'data', 'galeria.json'), 'utf8')).fotky;
  const pocty = { '': galeria.length };
  for (const fotka of galeria) pocty[fotka.skupina] = (pocty[fotka.skupina] ?? 0) + 1;

  for (const obrazovka of OBRAZOVKY) {
    const stranka = await novaStranka(obrazovka, { cesta: 'realizacie/' });
    const kde = `/realizacie/ ${obrazovka.nazov}`;
    await spolocnaKontrola(stranka, kde);
    await snimka(stranka, `realizacie-${obrazovka.nazov}`);

    if (obrazovka === POCITAC || obrazovka === TELEFON) {
      const vidno = () => stranka.evaluate(() => [...document.querySelectorAll('[data-galeria] > li')].filter((li) => !li.hidden).length);
      over((await vidno()) === pocty[''], `${kde}: celá galéria má ${pocty['']} fotiek`);
      for (const skupina of ['interierove', 'vchodove', 'okna']) {
        await stranka.click(`button[data-skupina="${skupina}"]`);
        await cakaj(100);
        const adresa = await stranka.evaluate(() => window.location.search);
        over((await vidno()) === pocty[skupina] && adresa === `?skupina=${skupina}`, `${kde}: filter „${skupina}“ ukáže ${pocty[skupina]} fotiek a zapíše sa do adresy`, `${await vidno()} ${adresa}`);
      }
      await snimka(stranka, `realizacie-${obrazovka.nazov}-okna`);

      // Veľký náhľad: otvorenie, šípky len medzi viditeľnými, Esc.
      await stranka.evaluate(() => [...document.querySelectorAll('[data-galeria] > li')].find((li) => !li.hidden).querySelector('button').click());
      await stranka.waitForSelector('[data-nahlad][open]');
      await cakaj(500);
      const popisy = [];
      for (let i = 0; i < pocty.okna + 1; i += 1) {
        popisy.push(await stranka.$eval('[data-nahlad-popis]', (p) => p.textContent));
        await stranka.keyboard.press('ArrowRight');
        await cakaj(60);
      }
      const oknove = new Set(galeria.filter((f) => f.skupina === 'okna').map((f) => f.popis));
      over(popisy.every((p) => oknove.has(p)) && popisy[0] === popisy.at(-1) && new Set(popisy).size === Math.min(pocty.okna, oknove.size), `${kde}: náhľad sa dá listovať šípkami a ostáva v zvolenej skupine`, popisy.join(' | ').slice(0, 160));
      const nacitany = await stranka
        .waitForFunction(() => { const img = document.querySelector('[data-nahlad-obrazok]'); return img.complete && img.naturalWidth > 0; }, { timeout: 15_000 })
        .then(() => true, () => false);
      over(nacitany, `${kde}: veľká fotka v náhľade sa načítala`);
      await snimka(stranka, `realizacie-${obrazovka.nazov}-nahlad`);
      await stranka.keyboard.press('Escape');
      await cakaj(100);
      over(!(await stranka.$eval('[data-nahlad]', (d) => d.open)), `${kde}: Esc náhľad zavrie`);
      await stranka.click('button[data-skupina=""]');
      await cakaj(100);
      over((await vidno()) === pocty[''] && (await stranka.evaluate(() => window.location.search)) === '', `${kde}: „Všetky“ vráti celú galériu`);
    }
    await stranka.close();
  }

  const priamo = await novaStranka(POCITAC, { cesta: 'realizacie/?skupina=vchodove' });
  const pocet = await priamo.evaluate(() => [...document.querySelectorAll('[data-galeria] > li')].filter((li) => !li.hidden).length);
  over(pocet === pocty.vchodove, 'adresa so skupinou otvorí rovno vyfiltrovanú galériu', `vidno ${pocet}`);
  await priamo.close();
}

// ---------------------------------------------------------------------------
// 5. Hlavná stránka a metadáta obrázkov
// ---------------------------------------------------------------------------

async function kontrolaHlavnej() {
  console.log('\n— hlavná stránka (po zmenách odkazov) —');
  for (const obrazovka of OBRAZOVKY) {
    const stranka = await novaStranka(obrazovka, { cesta: '' });
    await spolocnaKontrola(stranka, `/ ${obrazovka.nazov}`);
    await stranka.close();
  }
}

async function kontrolaMetadat() {
  if (VZDIALENA) return;
  console.log('\n— metadáta vo zverejnených obrázkoch —');
  const subory = (await readdir(DIST, { recursive: true })).filter((s) => /\.(jpe?g|webp|png)$/i.test(s));
  const smetadatami = [];
  for (const nazov of subory) {
    const m = await sharp(path.join(DIST, nazov)).metadata();
    const najdene = ['exif', 'xmp', 'iptc'].filter((kluc) => m[kluc]);
    if (najdene.length > 0) smetadatami.push(`${nazov} (${najdene.join(', ')})`);
  }
  over(smetadatami.length === 0, `žiadny z ${subory.length} zverejnených obrázkov nemá EXIF, GPS ani iné metadáta`, smetadatami.slice(0, 6).join('; '));
}

// ---------------------------------------------------------------------------

await mkdir(CIEL, { recursive: true });
let server;
if (VZDIALENA) {
  ADRESA = VZDIALENA.replace(/\/?$/, '/');
} else {
  if (!existsSync(path.join(DIST, 'skladom', 'index.html'))) {
    console.error('Chýba zostavený web – najprv spustite „npm run build“.');
    process.exit(1);
  }
  ({ server, adresa: ADRESA } = await spustServer());
}
console.log(`Adresa: ${ADRESA}`);

const { prehliadac: spusteny, zavri } = await spustPrehliadac();
prehliadac = spusteny;
const limit = setTimeout(async () => {
  console.log('\nSKRIPT UKONČENÝ: prekročený časový limit 12 minút');
  await zavri();
  process.exit(3);
}, 12 * 60_000);
limit.unref();

const LEN = process.env.LEN?.split(',');
const kroky = { hladac: kontrolaHladaca, formular: kontrolaFormulara, katalogy: kontrolaKatalogov, realizacie: kontrolaRealizacii, hlavna: kontrolaHlavnej, metadata: kontrolaMetadat };
try {
  for (const [nazov, krok] of Object.entries(kroky)) {
    if (LEN && !LEN.includes(nazov)) continue;
    try {
      await krok();
    } catch (chyba) {
      zaznam(`kontrola „${nazov}“ spadla: ${chyba?.message ?? chyba}`);
    }
  }
} finally {
  await zavri();
  server?.close();
}

const sprava = [
  `Kontrola podstránok (etapa 3) – ${new Date().toLocaleString('sk-SK')}`,
  `Adresa: ${ADRESA}`,
  '',
  `V poriadku: ${hotove.length}`,
  ...hotove.map((riadok) => `  ✓ ${riadok}`),
  '',
  `Problémy: ${problemy.length}`,
  ...problemy.map((riadok) => `  ! ${riadok}`),
  '',
].join('\n');
await writeFile(path.join(CIEL, 'sprava-etapa3.txt'), sprava, 'utf8');
console.log(`\nV poriadku: ${hotove.length}, problémy: ${problemy.length}`);
console.log(`Snímky a správa: ${path.relative(KOREN, CIEL)}`);
process.exit(problemy.length === 0 ? 0 : 1);
