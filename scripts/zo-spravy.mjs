/**
 * ČO MAJITEĽ ZVEREJNIL V SPRÁVE – doplnok zostavenia webu (zapája sa v astro.config.mjs).
 *
 * Pred zostavením:
 *   1. načíta z databázy posledné zverejnenie (ceny, katalógy, letáky) a otváracie hodiny,
 *   2. stiahne nové PDF, obálky a letáky zo zamknutého úložiska, PDF zmenší a všetko znova skontroluje,
 *   3. keď sa zmenili letáky, spojí ich do nového PDF.
 * Po zostavení vymení PDF v priečinku katalogy/ – čo už na webe nie je, sa tam ani nedá stiahnuť.
 *
 * Keď databáza alebo úložisko neodpovie, alebo súbor nesedí, zostavenie sa zastaví a na internete
 * ostane starý web. Nikdy sa nesmú potichu vrátiť pôvodné ceny ani staré katalógy.
 *
 * Stránky si výsledok berú z modulu „virtual:zo-spravy“ (src/virtualne.d.ts). Stiahnuté súbory
 * ostávajú v priečinku .zo-spravy/, aby sa pri ďalšom zostavení nesťahovali znova.
 */
import { copyFile, mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { firma } from '../src/data/firma.ts';
import { NAJVIAC_BAJTOV, upravKatalogy, velkostText } from '../src/lib/katalogy-upravy.ts';
import { naCoUpozornit } from '../src/lib/kontrola-pdf.ts';
import { obrazkyDoPdf } from './lib/obrazky-do-pdf.mjs';

const KOREN = fileURLToPath(new URL('..', import.meta.url));
const ODLOZENE = path.join(KOREN, '.zo-spravy');
const ORIGINALY = path.join(KOREN, 'src', 'assets', 'katalogy');
const POKUSY = 5;
const PAUZA_MS = 5000;
const MODUL = 'virtual:zo-spravy';
/** Keď sa zmenia pravidlá zmenšovania, zvýšiť – odložené PDF sa potom zmenšia znova. */
const PRAVIDLA = 1;
const NEPOTVRDENE = { zlote: 'sú ceny v zlotých', suhlas: 'je zákaz zverejniť ho na internete bez súhlasu výrobcu' };

const skuska = process.env.ABC_SKUSKA ? JSON.parse(process.env.ABC_SKUSKA) : {};
const zazemie = skuska.zazemie ?? firma.zazemie;
const PAUZA = Number(skuska.pauzaMs ?? PAUZA_MS);
const json = async (subor) => JSON.parse(await readFile(path.join(KOREN, subor), 'utf8'));

/** Skúša to viackrát; po poslednom pokuse zastaví zostavenie. */
async function spolahlivo(co, praca) {
  for (let pokus = 1; ; pokus++) {
    try {
      return await praca();
    } catch (chyba) {
      if (pokus === POKUSY || chyba.konecna) throw new Error(`${co} (${chyba.message}). Web sa nezostaví, na internete ostáva doterajší.`);
      console.log(`${co}, pokus ${pokus} z ${POKUSY}: ${chyba.message}`);
      await new Promise((hotovo) => setTimeout(hotovo, PAUZA));
    }
  }
}
const konecna = (text) => Object.assign(new Error(text), { konecna: true });

async function zavolaj(funkcia) {
  const odpoved = await fetch(`${zazemie.adresa.replace(/\/$/, '')}/rest/v1/rpc/${funkcia}`, {
    method: 'POST',
    headers: { apikey: zazemie.verejnyKluc, 'Content-Type': 'application/json' },
    body: '{}',
    signal: AbortSignal.timeout(20_000),
  });
  if (!odpoved.ok) throw new Error(`databáza odpovedala ${odpoved.status}`);
  return odpoved.json();
}

/** Bežné otváracie hodiny zo správy webu; null = platia tie z firma.ts. */
async function otvaracieHodiny() {
  if (skuska.ceny || !zazemie.adresa || !zazemie.verejnyKluc) return null;
  return spolahlivo('Otváracie hodiny sa nepodarilo načítať', async () => (await zavolaj('verejne_hodiny'))?.hodiny ?? null);
}

async function zverejnene() {
  if (skuska.ceny) return skuska.ceny;
  if (!zazemie.adresa || !zazemie.verejnyKluc) return { cislo: 0, kedy: null, upravy: {} };
  return spolahlivo('Zverejnené ceny sa nepodarilo načítať', async () => {
    const { vysledok, cislo, kedy, upravy } = await zavolaj('verejne_ceny');
    if (vysledok !== 'ok' || !Number.isInteger(cislo) || typeof upravy !== 'object' || upravy === null) throw new Error('nečakaná odpoveď databázy');
    return { cislo, kedy, upravy };
  });
}

/** Stiahne súbor z úložiska, ak ho tu ešte nie je. Vráti cestu k nemu. */
async function stiahni(nazov, bajty) {
  const ciel = path.join(ODLOZENE, ...nazov.split('/'));
  if (existsSync(ciel) && (bajty === undefined || (await stat(ciel)).size === bajty)) return ciel;
  return spolahlivo(`Súbor ${nazov} sa nepodarilo stiahnuť`, async () => {
    const odpoved = await fetch(`${zazemie.adresa.replace(/\/$/, '')}/storage/v1/object/authenticated/katalogy/${nazov}`, {
      headers: { apikey: zazemie.verejnyKluc },
      signal: AbortSignal.timeout(120_000),
    });
    if (!odpoved.ok) throw new Error(`úložisko odpovedalo ${odpoved.status}`);
    const data = Buffer.from(await odpoved.arrayBuffer());
    if (data.length > NAJVIAC_BAJTOV || (bajty !== undefined && data.length !== bajty)) throw konecna(`má ${data.length} bajtov, čakalo sa ${bajty}`);
    await mkdir(path.dirname(ciel), { recursive: true });
    await writeFile(`${ciel}.cast`, data);
    await rename(`${ciel}.cast`, ciel);
    return ciel;
  });
}

/**
 * PDF na web: stiahne sa a zmenší. Výsledok ostane odložený, preto sa to pri každom súbore robí len raz.
 * Keď sa zmenšiť nedá alebo sa pri tom čokoľvek pokazí, použije sa súbor tak, ako ho majiteľ nahral.
 */
async function pripravPdf(katalog) {
  const hotove = path.join(ODLOZENE, ...`${katalog.cesta}.v${PRAVIDLA}.pdf`.split('/'));
  if (existsSync(hotove)) return hotove;
  const subor = await stiahni(`${katalog.cesta}.pdf`, katalog.bajty);
  const { zmensiPdf } = await import('./lib/zmensi-pdf.mjs');
  const { bajty, dovod } = await zmensiPdf(await readFile(subor));
  await writeFile(`${hotove}.cast`, bajty);
  await rename(`${hotove}.cast`, hotove);
  await rm(subor);
  console.log(`Zo správy: ${katalog.pdf}, ${velkostText(katalog.bajty)} → ${velkostText(bajty.length)}${dovod ? ` (${dovod})` : ''}`);
  return hotove;
}

async function skontrolujPdf(subor, katalog) {
  // Knižnica na čítanie PDF sa načíta, len keď ju treba.
  const { otvorPdf } = await import('./lib/pdf.mjs');
  let pdf;
  try {
    pdf = await otvorPdf(subor);
  } catch (chyba) {
    throw new Error(`Katalóg ${katalog.nazov} sa nedá otvoriť: ${chyba.message}. Web sa nezostaví.`);
  }
  const pozor = await naCoUpozornit(pdf);
  const { numPages } = pdf;
  await pdf.loadingTask?.destroy?.();
  // Ceny v zlotých aj katalóg so súhlasom výrobcu zverejniť ide, no majiteľ to v správe musel potvrdiť.
  const nepotvrdene = pozor.find((co) => !katalog.pozor.includes(co));
  if (nepotvrdene) throw new Error(`V katalógu ${katalog.nazov} ${NEPOTVRDENE[nepotvrdene]} a v správe to nie je potvrdené. Web sa nezostaví.`);
  if (numPages !== katalog.strany) throw new Error(`Katalóg ${katalog.nazov} má ${numPages} strán, v správe je ${katalog.strany}. Web sa nezostaví.`);
}

/** Obrázok bez údajov o mieste a fotoaparáte. Správa ich odstraňuje sama, toto je poistka. */
async function skontrolujObrazok(subor, nazov) {
  const m = await sharp(subor).metadata().catch(() => ({}));
  if (m.format !== 'jpeg' || !m.width || m.width > 4000 || m.height > 6000) throw new Error(`Obrázok ${nazov} nie je v poriadku. Web sa nezostaví.`);
  if (m.exif || m.xmp || m.iptc) {
    const cisty = await sharp(subor).rotate().jpeg({ quality: 92, mozjpeg: true }).toBuffer();
    await writeFile(subor, cisty);
  }
  return subor;
}

async function spojLetaky(letaky, obrazky, nazov) {
  const strany = [];
  for (const letak of letaky) {
    const data = await readFile(letak.cesta ? obrazky.get(letak.cesta) : path.join(ORIGINALY, letak.subor));
    const m = await sharp(data).metadata();
    strany.push({ data, sirka: m.width, vyska: m.height, sivy: m.channels === 1 });
  }
  const pdf = obrazkyDoPdf(strany, nazov);
  const ciel = path.join(ODLOZENE, `letaky-${createHash('sha256').update(pdf).digest('hex').slice(0, 16)}.pdf`);
  await mkdir(ODLOZENE, { recursive: true });
  await writeFile(ciel, pdf);
  return { subor: ciel, strany: strany.length, bajty: pdf.length };
}

/** Stiahnuté súbory, ktoré už zverejnené nie sú, sa na GitHube neodkladajú ďalej. */
async function uprac(potrebne) {
  if (!existsSync(ODLOZENE)) return;
  for (const zaznam of await readdir(ODLOZENE, { recursive: true, withFileTypes: true })) {
    const cesta = path.join(zaznam.parentPath, zaznam.name);
    if (zaznam.isFile() && !potrebne.has(cesta)) await rm(cesta);
  }
}

async function priprav() {
  const [stav, hodiny, zoznam, udaje] = await Promise.all([zverejnene(), otvaracieHodiny(), json('src/data/katalogy.json'), json('src/data/katalogy-subory.json')]);
  const { skupiny, letaky, neplatne } = upravKatalogy(zoznam, udaje, stav.upravy);
  for (const kluc of neplatne) console.warn(`Úprava „${kluc}“ sa nepoužila – taký katalóg už na webe nie je.`);

  const viditelne = skupiny.flatMap((s) => s.katalogy).filter((k) => !k.skryty);
  /** Cesta v úložisku → obrázok v počítači. */
  const obrazky = new Map();
  /** Čo pribudne do priečinka katalogy/: názov na webe → súbor. */
  const pdf = new Map();
  /** Počet strán a veľkosť PDF po zmenšení, podľa cesty v úložisku. */
  const udajePdf = {};
  for (const katalog of viditelne.filter((k) => k.cesta)) {
    const subor = await pripravPdf(katalog);
    await skontrolujPdf(subor, katalog);
    obrazky.set(katalog.cesta, await skontrolujObrazok(await stiahni(`${katalog.cesta}.jpg`), `${katalog.nazov} (obálka)`));
    pdf.set(katalog.pdf, subor);
    udajePdf[katalog.cesta] = { strany: katalog.strany, bajty: (await stat(subor)).size };
  }

  const originaly = zoznam.letaky.obrazky.map((_, i) => `letak-${i + 1}.jpg`);
  const naWebe = letaky.map((letak, i) => ({ ...letak, subor: originaly[i] })).filter((letak) => !letak.skryty);
  for (const letak of naWebe.filter((l) => l.cesta)) {
    obrazky.set(letak.cesta, await skontrolujObrazok(await stiahni(`${letak.cesta}.jpg`), letak.nazov));
    console.log(`Zo správy: leták ${letak.nazov}`);
  }
  let letakyPdf = null;
  if (naWebe.length > 0 && (naWebe.length !== originaly.length || naWebe.some((l) => l.cesta))) {
    letakyPdf = await spojLetaky(naWebe, obrazky, zoznam.letaky.nazov);
    pdf.set(zoznam.letaky.subor, letakyPdf.subor);
  }

  // Pôvodné PDF, ktoré majiteľ vymenil alebo skryl.
  const ostavaju = new Set([...viditelne.map((k) => k.pdf), ...(naWebe.length > 0 ? [zoznam.letaky.subor] : [])]);
  const nahradene = [...zoznam.skupiny.flatMap((s) => s.katalogy.map((k) => k.subor)), zoznam.letaky.subor].filter((subor) => !ostavaju.has(subor));

  if (process.env.CI) await uprac(new Set([...obrazky.values(), ...pdf.values()]));
  return { stav, hodiny, obrazky, pdf, udajePdf, nahradene, letakyPdf: letakyPdf && { strany: letakyPdf.strany, bajty: letakyPdf.bajty } };
}

/** Modul pre stránky: zverejnené úpravy a obrázky, ktoré prešli kontrolou. */
function modul({ stav, hodiny, obrazky, udajePdf, letakyPdf }) {
  const zoznam = [...obrazky];
  return [
    ...zoznam.map(([, subor], i) => `import o${i} from ${JSON.stringify(subor.replaceAll('\\', '/'))};`),
    `export const zverejnene = ${JSON.stringify(stav)};`,
    `export const hodiny = ${JSON.stringify(hodiny)};`,
    `export const obrazky = { ${zoznam.map(([cesta], i) => `${JSON.stringify(cesta)}: o${i}`).join(', ')} };`,
    `export const udajePdf = ${JSON.stringify(udajePdf)};`,
    `export const letakyPdf = ${JSON.stringify(letakyPdf)};`,
  ].join('\n');
}

export function zoSpravy() {
  let pripravene = null;
  return {
    name: 'abc-zo-spravy',
    hooks: {
      'astro:config:setup': async ({ command, updateConfig }) => {
        if (command !== 'build' && command !== 'dev') return;
        pripravene = await priprav();
        updateConfig({
          vite: {
            plugins: [
              {
                name: 'abc-zo-spravy',
                resolveId: (id) => (id === MODUL ? `\0${MODUL}` : undefined),
                load: (id) => (id === `\0${MODUL}` ? modul(pripravene) : undefined),
              },
            ],
          },
        });
      },
      'astro:build:done': async ({ dir }) => {
        const ciel = fileURLToPath(new URL('katalogy/', dir));
        for (const nazov of pripravene.nahradene) await rm(path.join(ciel, nazov), { force: true });
        for (const [nazov, subor] of pripravene.pdf) await copyFile(subor, path.join(ciel, nazov));
      },
    },
  };
}
