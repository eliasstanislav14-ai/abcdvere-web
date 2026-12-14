/**
 * MINIATÚRY TYPOV – malé obrysy krídel do radu „Typ“ na karte rodiny (ZADANIE.md, kapitola 6.7)
 *
 * Z obrázkov, ktoré už na webe sú, vyrobí do src/assets/typy/ sivé obrysy 96 × 220 px:
 *   <model>.webp        každý model, ktorý patrí do rodiny (src/data/dvere.json, „rodiny“)
 *   sofia-<typ>.webp    šesť typov dverí SOFIA
 *
 * Všetky krídla majú rovnaký odtieň, aby bolo vidno tvar a sklo, nie farbu. Sklo je zosvetlené
 * a tenké pásy o bod hrubšie – inak by sa na malej miniatúre stratili.
 *
 * Spustenie: npm run priprav-podklady -- miniatury   (po kroku katalog-dvere)
 */
import { existsSync, readdirSync } from 'node:fs';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { rozbal } from '../../src/lib/dvere-rozbal.ts';
import { doRodin } from '../../src/lib/rodiny.ts';
import { otvorPdf, vykresliStranu } from '../lib/pdf.mjs';
import { obrazkyStrany, textyStrany } from './katalog-dvere.mjs';

const KOREN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const ASSETS = path.join(KOREN, 'src', 'assets');
const CIEL = path.join(ASSETS, 'typy');
const KATALOG = path.join(KOREN, 'podklady', 'katalogy + logo', 'Akciovy-katalog-10_26-4.pdf');
const SIRKA = 96;
const VYSKA = 220;

/** Koľko z obrázka je zárubňa: podiel [vľavo, hore, vpravo]. Na miniatúre je len krídlo. */
const OREZ = { Erkado: [0.07, 0.035, 0.07], Invado: [0.13, 0.055, 0.13], Porta: [0.12, 0.055, 0.11] };
/** Jas krídla na miniatúre (0 – 255). */
const ODTIEN = 172;

/** Laurencia 1 má na webe svetlé obrázky z letáku, v rade typov má vyzerať ako ostatné – výrez z katalógu, s. 11. */
async function laurencia1() {
  const pdf = await otvorPdf(KATALOG);
  const strana = await pdf.getPage(11);
  const napis = (await textyStrany(strana)).find((t) => t.uhol === 90 && t.text.replace(/\s+/g, '') === 'LAURENCIA1');
  const vzdialenost = ({ viditelne: v }) => Math.abs(v.y0 - (napis.y - napis.sirka));
  const [dvere] = (await obrazkyStrany(strana))
    .filter(({ viditelne: v }) => v.y1 - v.y0 > 80 && v.x0 - napis.x > -5 && v.x0 - napis.x < 12)
    .sort((a, b) => vzdialenost(a) - vzdialenost(b));
  const { x0, y0, x1, y1 } = dvere.viditelne;
  const [left, top, width, height] = [x0, y0, x1 - x0, y1 - y0].map((bod) => Math.round(bod * 4));
  return sharp(await vykresliStranu(pdf, 11, 4)).extract({ left, top, width, height }).flop().png().toBuffer();
}

/** Krídlo v jednotnom sivom odtieni so zvýrazneným sklom. */
async function miniatura(zdroj, znacka, ciel) {
  const { width: w, height: h } = await sharp(zdroj).metadata();
  const [vlavo, hore, vpravo] = OREZ[znacka];
  const { data } = await sharp(zdroj)
    .flatten({ background: '#fff' })
    .extract({ left: Math.round(w * vlavo), top: Math.round(h * hore), width: Math.floor(w * (1 - vlavo - vpravo)) - 1, height: Math.floor(h * (1 - hore)) - 1 })
    .resize(SIRKA, VYSKA, { fit: 'fill', kernel: 'lanczos3' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const pocet = SIRKA * VYSKA;
  const jas = new Float64Array(pocet);
  const farebnost = new Float64Array(pocet);
  const okraj = [];
  for (let i = 0; i < pocet; i++) {
    const [r, g, b] = data.subarray(i * 3, i * 3 + 3);
    jas[i] = 0.3 * r + 0.59 * g + 0.11 * b;
    farebnost[i] = (Math.max(r, g, b) - Math.min(r, g, b)) / Math.max(r, g, b, 1);
    const [x, y] = [i % SIRKA, Math.floor(i / SIRKA)];
    if (x > SIRKA * 0.86 && x < SIRKA * 0.95 && y > 20 && y < 200) okraj.push(i);
  }
  // Odtieň krídla sa berie z pravého okraja – tam sklo nikdy nie je.
  const stred = (hodnoty) => okraj.map((i) => hodnoty[i]).sort((a, b) => a - b)[okraj.length >> 1];
  const [jasKridla, farbaKridla] = [stred(jas), stred(farebnost)];
  const kontrast = jasKridla > 190 ? 2.4 : 1.35;
  const obrys = Buffer.alloc(pocet);
  for (let i = 0; i < pocet; i++) {
    // Pri dreve je sklo menej farebné než krídlo – podľa toho sa nájde a zosvetlí.
    const jeSklo = farbaKridla > 0.25 && jas[i] > jasKridla * 0.55;
    const sklo = jeSklo ? Math.max(0, (farbaKridla - farebnost[i]) / farbaKridla - 0.35) * 130 : 0;
    obrys[i] = Math.max(38, Math.min(255, ODTIEN + (jas[i] - jasKridla) * kontrast + sklo));
  }
  const hotovy = Buffer.from(obrys);
  for (let i = SIRKA; i < pocet - SIRKA; i++) {
    if (obrys[i] <= 214) continue;
    for (const sused of [i - SIRKA, i + SIRKA]) hotovy[sused] = Math.max(hotovy[sused], obrys[i]);
  }
  await sharp(hotovy, { raw: { width: SIRKA, height: VYSKA, channels: 1 } }).webp({ quality: 86 }).toFile(path.join(CIEL, ciel));
}

/** SOFIA nemá sklo – stačí sivý obrys s rovnakým jasom. Retro má len obrázok detailu, použije sa pás s kazetou. */
const SOFIA = { gray: 'gray--seda', retro: 'retro--detail', modern: 'modern--dub-zlaty', style: 'style--dub-artist', prestige: 'prestige--light', plus: 'plus--dub-bardolino' };
async function miniaturaSofie(typ, subor) {
  const zdroj = path.join(ASSETS, 'sofia', `${subor}.webp`);
  const dvere = sharp(zdroj);
  const detail = subor.endsWith('--detail');
  if (detail) dvere.extract({ left: 40, top: 0, width: 211, height: (await sharp(zdroj).metadata()).height });
  const male = await dvere.resize(SIRKA, VYSKA, { fit: detail ? 'cover' : 'fill' }).greyscale().sharpen({ sigma: 1.2, m1: 1.5, m2: 3 }).png().toBuffer();
  const [kanal] = (await sharp(male).stats()).channels;
  const zisk = Math.min(2.6, 34 / Math.max(6, kanal.stdev));
  await sharp(male).linear(zisk, 158 - kanal.mean * zisk).webp({ quality: 88 }).toFile(path.join(CIEL, `sofia-${typ}.webp`));
}

export async function miniatury() {
  const subor = JSON.parse(await readFile(path.join(KOREN, 'src', 'data', 'dvere.json'), 'utf8'));
  const typy = doRodin(subor.rodiny, rozbal(subor)).filter((rodina) => rodina.typy.length > 1).flatMap((rodina) => rodina.typy);
  const vlastne = readdirSync(path.join(ASSETS, 'modely'));
  await mkdir(CIEL, { recursive: true });
  for (const { id, znacka } of typy) {
    const zKatalogu = path.join(ASSETS, 'katalog', 'modely', `${id}.webp`);
    const zdroj = id === 'laurencia-1' ? await laurencia1() : existsSync(zKatalogu) ? zKatalogu : path.join(ASSETS, 'modely', vlastne.find((nazov) => nazov.startsWith(`${id}--`)) ?? '');
    await miniatura(zdroj, znacka, `${id}.webp`);
  }
  for (const [typ, obrazok] of Object.entries(SOFIA)) await miniaturaSofie(typ, obrazok);
  console.log(`Miniatúry typov: ${typy.length} modelov a ${Object.keys(SOFIA).length} typov SOFIA → src/assets/typy`);
}
