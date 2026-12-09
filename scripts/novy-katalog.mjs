/**
 * NOVÝ AKCIOVÝ KATALÓG – NÁVRH ZMIEN
 *
 * Akciový katalóg vychádza viackrát do roka. Tento skript porovná nové PDF
 * s tým, čo je teraz na webe (`src/data/dvere.json`), a napíše, čo sa zmenilo:
 *   – modely, ktorým sa zmenila cena,
 *   – modely presunuté na inú stranu,
 *   – modely, ktoré v novom katalógu už nie sú,
 *   – nové texty a ceny, ktoré v starom vydaní neboli (medzi nimi sú nové modely).
 *
 * Na webe NIČ nemení. Výsledok je zoznam `test-vystupy/NOVY-KATALOG.md`
 * (nezverejňuje sa), podľa ktorého sa potom upraví `src/data/dvere.json`.
 * Celý postup je v `NAVOD.md`, kapitola „Nový Akciový katalóg“.
 *
 * Spustenie:  npm run novy-katalog -- "podklady/katalogy + logo/NOVY-KATALOG.pdf"
 */
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { otvorPdf, textStrany } from './lib/pdf.mjs';
import { dekoryRiadka, nazovZdroja } from '../src/lib/dvere-rozbal.ts';

const KOREN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const VYSTUP = path.join(KOREN, 'test-vystupy', 'NOVY-KATALOG.md');

const novyArgument = process.argv[2];
if (!novyArgument) {
  console.error('Chýba cesta k novému katalógu. Príklad:\n  npm run novy-katalog -- "podklady/katalogy + logo/NOVY-KATALOG.pdf"');
  process.exit(1);
}
const novySubor = path.resolve(KOREN, novyArgument);
if (!existsSync(novySubor)) {
  console.error(`Súbor sa nenašiel: ${novySubor}`);
  process.exit(1);
}

const subor = JSON.parse(await readFile(path.join(KOREN, 'src', 'data', 'dvere.json'), 'utf8'));
/** Katalóg, z ktorého sú dnes ceny na webe (jediný zdroj vo formáte PDF). */
const [klucZdroja, staryZdroj] = Object.entries(subor.zdroje).find(([, zdroj]) => zdroj.subor.toLowerCase().endsWith('.pdf'));

/** Na porovnávanie: malé písmená, bez medzier, obyčajná pomlčka. */
const zjednot = (text) => text.toLocaleLowerCase('sk').replace(/[–—]/g, '-').replace(/\s+/g, '');
const bunka = (text) => String(text).replace(/\|/g, '/');

async function nacitaj(cesta) {
  const pdf = await otvorPdf(cesta);
  const strany = [];
  for (let cislo = 1; cislo <= pdf.numPages; cislo += 1) {
    const riadky = await textStrany(pdf, cislo);
    const text = riadky.join('\n');
    strany.push({
      cislo,
      riadky,
      zjednoteny: zjednot(text),
      sMedzerami: text.toLocaleLowerCase('sk').replace(/\s+/g, ' '),
    });
  }
  return strany;
}

const jeCena = (strana, cena) => new RegExp(`(?<![\\d,])${cena} ?€`).test(strana.sMedzerami);
const cenyStrany = (strana) => new Set([...strana.sMedzerami.matchAll(/(?<![\d,])(\d{2,4}) ?€/g)].map((m) => Number(m[1])));

console.log(`Teraz na webe: ${staryZdroj.nazov} (${staryZdroj.subor})`);
console.log(`Nový katalóg:  ${path.relative(KOREN, novySubor)}`);
const stare = await nacitaj(path.join(KOREN, staryZdroj.subor));
const nove = await nacitaj(novySubor);
const celyStary = stare.map((s) => s.zjednoteny).join('\n');

// ---------- rámčeky z dát proti novému katalógu ----------

const bezZmeny = [];
const zmeneneCeny = [];
const presunute = [];
const neuplne = [];
const vyradene = [];

for (const blok of subor.bloky.filter((b) => b.zdroj === klucZdroja)) {
  const nazvy = blok.modely.map((model) => ({ nazov: model.nazov, hladany: zjednot(model.naStrane ?? model.nazov) }));
  const popis = blok.modely.map((model) => model.nazov).join(', ');
  const kde = nazovZdroja(subor, blok);

  // Strany nového katalógu, na ktorých sú názvy z rámčeka; prednosť má tá istá strana ako doteraz.
  const pocetNaStrane = (strana) => nazvy.filter((n) => strana.zjednoteny.includes(n.hladany)).length;
  const kandidati = nove
    .map((strana) => ({ strana, pocet: pocetNaStrane(strana) }))
    .filter((k) => k.pocet > 0)
    .sort((a, b) => b.pocet - a.pocet || Number(b.strana.cislo === blok.strana) - Number(a.strana.cislo === blok.strana) || a.strana.cislo - b.strana.cislo);

  if (kandidati.length === 0) {
    vyradene.push({ popis, strana: blok.strana });
    continue;
  }
  const { strana, pocet } = kandidati[0];
  const chybajuceNazvy = nazvy.filter((n) => !strana.zjednoteny.includes(n.hladany)).map((n) => n.nazov);
  if (pocet < nazvy.length) neuplne.push({ popis, strana: blok.strana, nova: strana.cislo, chybaju: chybajuceNazvy });

  // Ceny rámčeka, ktoré na novej strane nie sú.
  const chybajuceCeny = [];
  for (const riadok of blok.riadky) {
    const dekory = dekoryRiadka(subor, riadok, kde).map((dekor) => dekor.nazov);
    const dekoryText = dekory.length > 4 ? `${dekory.slice(0, 4).join(', ')} a ďalšie (${dekory.length})` : dekory.join(', ');
    const sady = [
      ['', riadok.ceny],
      ['falcové', riadok.falcove],
      ['bezfalcové', riadok.bezfalcove],
    ].filter(([, ceny]) => ceny);
    for (const [konstrukcia, ceny] of sady) {
      for (const [mur, cena] of ceny) {
        if (!jeCena(strana, cena)) chybajuceCeny.push(`${cena} € (${[dekoryText, konstrukcia, `múr ${mur}`].filter(Boolean).join('; ')})`);
      }
    }
    if (riadok.kridlo && !jeCena(strana, riadok.kridlo)) chybajuceCeny.push(`${riadok.kridlo} € (samotné krídlo; ${dekoryText})`);
  }

  if (chybajuceCeny.length > 0) {
    const staraStrana = stare[blok.strana - 1];
    const predtym = staraStrana ? cenyStrany(staraStrana) : new Set();
    const noveCeny = [...cenyStrany(strana)].filter((cena) => !predtym.has(cena)).sort((a, b) => a - b);
    zmeneneCeny.push({ popis, strana: blok.strana, nova: strana.cislo, chybaju: chybajuceCeny, noveCeny });
  } else if (strana.cislo !== blok.strana) {
    presunute.push({ popis, strana: blok.strana, nova: strana.cislo });
  } else if (pocet === nazvy.length) {
    bezZmeny.push(popis);
  }
}

// ---------- texty, ktoré v starom vydaní neboli (nové modely, nové ceny) ----------

const noveTexty = [];
for (const strana of nove) {
  const riadky = strana.riadky.filter((riadok) => {
    const hladany = zjednot(riadok);
    return hladany.length >= 3 && !celyStary.includes(hladany);
  });
  if (riadky.length > 0) noveTexty.push({ cislo: strana.cislo, riadky });
}

// ---------- zápis ----------

const dnes = new Date().toLocaleDateString('sk-SK');
const von = [
  '# Nový Akciový katalóg – návrh zmien',
  '',
  `Vytvorené ${dnes} príkazom \`npm run novy-katalog\`. Tento súbor sa nezverejňuje.`,
  '',
  `- Teraz na webe: **${staryZdroj.nazov}** (${stare.length} strán)`,
  `- Nový katalóg: **${path.basename(novySubor)}** (${nove.length} strán)`,
  '',
  'Skript porovnáva texty v PDF. Nevie posúdiť obrázky ani to, či cena patrí k správnemu modelu –',
  'každú zmenu preto treba pozrieť v novom katalógu a až potom ju prepísať do `src/data/dvere.json`.',
  '',
  '## Zhrnutie',
  '',
  `- bez zmeny: ${bezZmeny.length} rámčekov`,
  `- zmenené ceny: ${zmeneneCeny.length}`,
  `- presunuté na inú stranu (ceny sedia): ${presunute.length}`,
  `- v rámčeku chýba niektorý model: ${neuplne.length}`,
  `- v novom katalógu sa nenašli: ${vyradene.length}`,
  `- strany s textom, ktorý v starom vydaní nebol: ${noveTexty.length}`,
  '',
];

von.push('## 1. Zmenené ceny', '');
if (zmeneneCeny.length === 0) von.push('Žiadne.', '');
else {
  von.push('| Modely | Strana (doteraz → nová) | Ceny z webu, ktoré na novej strane nie sú | Ceny, ktoré na strane pribudli |', '|---|---|---|---|');
  for (const z of zmeneneCeny) von.push(`| ${bunka(z.popis)} | ${z.strana} → ${z.nova} | ${bunka(z.chybaju.join('<br>'))} | ${z.noveCeny.length > 0 ? z.noveCeny.map((c) => `${c} €`).join(', ') : '–'} |`);
  von.push('');
}

von.push('## 2. Presunuté na inú stranu', '', 'Ceny sedia, v dátach stačí opraviť číslo strany.', '');
if (presunute.length === 0) von.push('Žiadne.', '');
else {
  for (const p of presunute) von.push(`- ${p.popis}: strana ${p.strana} → ${p.nova}`);
  von.push('');
}

von.push('## 3. V rámčeku chýba niektorý model', '');
if (neuplne.length === 0) von.push('Žiadne.', '');
else {
  for (const n of neuplne) von.push(`- ${n.popis} (strana ${n.strana} → ${n.nova}): na strane sa nenašli ${n.chybaju.join(', ')}`);
  von.push('');
}

von.push('## 4. V novom katalógu sa nenašli (asi vyradené)', '', 'Model z webu zmazať až po overení u majiteľa – môže byť len inak nazvaný.', '');
if (vyradene.length === 0) von.push('Žiadne.', '');
else {
  for (const v of vyradene) von.push(`- ${v.popis} (doteraz strana ${v.strana})`);
  von.push('');
}

von.push('## 5. Texty, ktoré v starom vydaní neboli', '', 'Tu treba hľadať **nové modely** a nové ceny. Riadky s cenou sú zvýraznené.', '');
if (noveTexty.length === 0) von.push('Žiadne – texty nového katalógu sú rovnaké ako v starom vydaní.', '');
else {
  for (const strana of noveTexty) {
    von.push(`### Strana ${strana.cislo}`, '');
    for (const riadok of strana.riadky.slice(0, 60)) von.push(`- ${/\d ?€/.test(riadok) ? `**${bunka(riadok)}**` : bunka(riadok)}`);
    if (strana.riadky.length > 60) von.push(`- … a ďalších ${strana.riadky.length - 60} riadkov (strana je asi celá nová)`);
    von.push('');
  }
}

von.push(
  '## Čo ďalej',
  '',
  '1. Prejsť body 1 – 5 s novým katalógom v ruke a zmeny prepísať do `src/data/dvere.json`',
  '   (ceny, čísla strán, nové rámčeky; v časti `zdroje` cestu k novému PDF a názov vydania,',
  '   hore `vydanieKatalogu` a dátum `aktualizovane`).',
  '2. Spustiť `npm run kontrola-cien` – musí skončiť bez nezhôd. Tabuľku na odsúhlasenie poslať majiteľovi.',
  '3. Ďalej podľa `NAVOD.md`, kapitola „Nový Akciový katalóg“.',
  '',
);

await mkdir(path.dirname(VYSTUP), { recursive: true });
await writeFile(VYSTUP, von.join('\n'), 'utf8');

console.log(`Bez zmeny: ${bezZmeny.length}, zmenené ceny: ${zmeneneCeny.length}, presunuté: ${presunute.length}, neúplné: ${neuplne.length}, nenájdené: ${vyradene.length}, strany s novým textom: ${noveTexty.length}`);
console.log(`Návrh zmien: ${path.relative(KOREN, VYSTUP)}`);
