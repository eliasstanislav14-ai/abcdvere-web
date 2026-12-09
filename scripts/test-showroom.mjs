/**
 * SKÚŠKA PREPÍNANIA SHOWROOMU PODĽA DÁTUMU
 *
 * Web sa pri sťahovaní showroomu (Čapajevova 9 → 15) prepne sám podľa dátumu
 * v `src/data/firma.ts` (`datumStahovania`). Tento skript prehliadaču „podstrčí“
 * rôzne dátumy a pozrie, čo návštevník uvidí: nadpis žltého pásu, adresu
 * v kontakte a v pätičke a vety o parkovaní.
 *
 * Kým dátum sťahovania nie je vyplnený, dá sa overiť len obdobie „pripravujeme“.
 * Ostatné obdobia sa skúšajú tak, že sa dátum dočasne vyplní (napr. 2027-03-01),
 * spustí sa tento skript a dátum sa vráti späť.
 *
 * Spustenie:  node scripts/test-showroom.mjs [adresa webu]
 * Výstup:     test-vystupy/snimky/showroom-<obdobie>.png
 */
import puppeteer from 'puppeteer-core';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { mkdtemp } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KOREN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ADRESA = process.argv[2] ?? 'http://localhost:4321/abcdvere-web/';
const CIEL = path.join(KOREN, 'test-vystupy', 'snimky');
const program = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].find((cesta) => existsSync(cesta));
if (!program) {
  console.error('Nenašiel som Chrome ani Edge.');
  process.exit(1);
}

mkdirSync(CIEL, { recursive: true });
const profil = await mkdtemp(path.join(os.tmpdir(), 'abc-showroom-'));
const prehliadac = await puppeteer.launch({
  executablePath: program,
  headless: true,
  userDataDir: profil,
  protocolTimeout: 30_000,
  args: ['--no-first-run', '--no-default-browser-check', '--hide-scrollbars'],
});
function ukonci(kod, dovod) {
  if (dovod) console.log(`SKRIPT UKONČENÝ: ${dovod}`);
  try {
    prehliadac.process()?.kill();
  } catch {}
  try {
    rmSync(profil, { recursive: true, force: true });
  } catch {}
  process.exit(kod);
}
// Poistka: celý beh najviac 2 minúty.
setTimeout(() => ukonci(3, 'prekročený časový limit 2 min'), 120_000).unref();
process.on('unhandledRejection', (chyba) => ukonci(1, `chyba – ${chyba?.message ?? chyba}`));

/** Otvorí web tak, ako by vyzeral v daný deň a hodinu. */
async function otvor(kedy) {
  const stranka = await prehliadac.newPage();
  stranka.setDefaultTimeout(20_000);
  await stranka.setViewport({ width: 1440, height: 900 });
  if (kedy) {
    await stranka.evaluateOnNewDocument((cas) => {
      const Skutocny = Date;
      const posun = new Skutocny(cas).getTime() - Skutocny.now();
      window.Date = class extends Skutocny {
        constructor(...casti) {
          if (casti.length === 0) super(Skutocny.now() + posun);
          else super(...casti);
        }
        static now() {
          return Skutocny.now() + posun;
        }
      };
    }, kedy);
  }
  await stranka.goto(ADRESA, { waitUntil: 'networkidle0' });
  return stranka;
}

const citaj = (stranka) =>
  stranka.evaluate(() => {
    const vidno = (selektor, koren = document) =>
      [...koren.querySelectorAll(selektor)].filter((p) => p.getClientRects().length > 0);
    const text = (prvok) => prvok?.innerText.replace(/\s+/g, ' ').trim() ?? '';
    const cele = document.body.innerText;
    return {
      stahovanie: document.body.dataset.stahovanie ?? '',
      fazy: vidno('[data-faza]').map((p) => p.dataset.faza),
      plati: [...new Set(vidno('[data-plati]').map((p) => p.dataset.plati))],
      nadpis: text(vidno('#showroom h2')[0]),
      pas: text(vidno('#showroom [data-faza]')[0]),
      uvod: text(vidno('.uvod [data-plati]')[0]),
      kontakt: text(vidno('#rezervacia address, #rezervacia [data-plati]')[0]),
      paticka: text(vidno('footer [data-plati]')[0]),
      parkovanie: cele.split(/\n|(?<=[.!?])\s/).filter((veta) => /parkov/i.test(veta)).map((v) => v.trim()),
      nedokoncene: (cele.match(/\{datum\}|\[DOPLNIŤ[^\]]*\]|undefined|NaN/g) ?? []).join(', '),
    };
  });

const prva = await otvor(null);
const { stahovanie } = await citaj(prva);
await prva.close();

/** Deň pred/po dátume, napoludnie nášho času (11:00 UTC je v SR vždy ten istý deň). */
const den = (datum, posunDni) => {
  const d = new Date(`${datum}T11:00:00Z`);
  d.setUTCDate(d.getUTCDate() + posunDni);
  return d.toISOString();
};
const skusky = stahovanie
  ? [
      { nazov: 'deň pred sťahovaním', kedy: den(stahovanie, -1), faza: 'planovane', plati: 'pred' },
      { nazov: 'v deň sťahovania', kedy: den(stahovanie, 0), faza: 'nove', plati: 'po' },
      { nazov: 'mesiac po sťahovaní', kedy: den(stahovanie, 31), faza: 'nove', plati: 'po' },
      { nazov: 'štyri mesiace po sťahovaní', kedy: den(stahovanie, 124), faza: 'bezne', plati: 'po' },
    ]
  : [{ nazov: 'dátum sťahovania nie je vyplnený', kedy: null, faza: 'pripravujeme', plati: 'pred' }];

console.log(`Adresa: ${ADRESA}\nDátum sťahovania na webe: ${stahovanie || '(nevyplnený)'}\n`);
const problemy = [];
for (const s of skusky) {
  const stranka = await otvor(s.kedy);
  const v = await citaj(stranka);
  const pas = await stranka.$('#showroom');
  await pas.evaluate((p) => p.scrollIntoView({ block: 'start', behavior: 'instant' }));
  await pas.screenshot({ path: path.join(CIEL, `showroom-${s.faza}${s.plati === 'po' && s.faza === 'nove' && s.nazov.startsWith('mesiac') ? '-po-mesiaci' : ''}.png`) });
  await stranka.close();

  console.log(`${s.nazov}${s.kedy ? ` (${s.kedy.slice(0, 10)})` : ''}`);
  console.log(`  pás:      ${v.pas}`);
  console.log(`  úvod:     ${v.uvod}`);
  console.log(`  kontakt:  ${v.kontakt}`);
  console.log(`  pätička:  ${v.paticka}`);
  console.log(`  parkovanie: ${v.parkovanie.map((p) => `„${p}“`).join(' ') || '(žiadna veta)'}\n`);

  if (v.fazy.join() !== s.faza) problemy.push(`${s.nazov}: v páse má byť obdobie „${s.faza}“, je „${v.fazy.join()}“`);
  if (v.plati.join() !== s.plati) problemy.push(`${s.nazov}: majú byť vidno údaje „${s.plati}“ sťahovaním, sú „${v.plati.join()}“`);
  if (v.nedokoncene) problemy.push(`${s.nazov}: nedokončený text na stránke (${v.nedokoncene})`);
  const cislo = s.plati === 'po' ? 'Čapajevova 15' : 'Čapajevova 9';
  if (!v.kontakt.includes(cislo) || !v.paticka.includes(cislo)) problemy.push(`${s.nazov}: v kontakte a pätičke má byť ${cislo}`);
  // Parkovanie sa smie spomínať len v súvislosti s číslom 15.
  if (s.plati === 'pred' && v.parkovanie.some((p) => !p.includes('15'))) problemy.push(`${s.nazov}: parkovanie spomenuté pri čísle 9`);
}

if (problemy.length > 0) {
  console.log(`Nájdené problémy (${problemy.length}):`);
  for (const p of problemy) console.log(`  - ${p}`);
  ukonci(1);
}
console.log('Bez problémov.');
ukonci(0);
