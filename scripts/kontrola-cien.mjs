/**
 * KONTROLA CIEN A NÁZVOV MODELOV
 *
 * Každú cenu, hrúbku múru a názov modelu z `src/data/dvere.json` vyhľadá v texte
 * príslušnej strany PDF katalógu (alebo v prepise letáku) a vypíše, čo nenašiel.
 * Zároveň zapíše tabuľku `KONTROLA-CIEN.md` na odsúhlasenie majiteľom
 * (tabuľka sa nezverejňuje, je mimo gitu).
 *
 * Spustenie:  npm run kontrola-cien
 *
 * Skript vie overiť, že cena na danej strane naozaj je. Nevie overiť, že patrí
 * práve k tomu modelu a dekoru – preto je tu aj tabuľka pre človeka.
 */
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { otvorPdf, textStrany } from './lib/pdf.mjs';
import { dekoryRiadka, nazovZdroja, rozbal } from '../src/lib/dvere-rozbal.ts';

const KOREN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PREPIS_LETAKOV = path.join(KOREN, 'podklady', '_podklady-pre-web', 'letaky', 'PREPIS-LETAKOV.md');
const VYSTUP = path.join(KOREN, 'KONTROLA-CIEN.md');

const subor = JSON.parse(await readFile(path.join(KOREN, 'src', 'data', 'dvere.json'), 'utf8'));

/** Na porovnávanie: malé písmená, bez medzier, obyčajná pomlčka. */
const zjednot = (text) => text.toLocaleLowerCase('sk').replace(/[–—]/g, '-').replace(/\s+/g, '');

// ---------- texty zdrojov ----------

const otvorenePdf = new Map();
const textyStran = new Map();

async function textZdroja(blok) {
  const zdroj = subor.zdroje[blok.zdroj];
  const kluc = `${blok.zdroj}:${blok.strana ?? ''}`;
  if (textyStran.has(kluc)) return textyStran.get(kluc);

  let text;
  if (zdroj.subor.toLowerCase().endsWith('.pdf')) {
    if (!blok.strana) throw new Error(`Blok zo zdroja ${blok.zdroj} nemá číslo strany.`);
    if (!otvorenePdf.has(zdroj.subor)) otvorenePdf.set(zdroj.subor, await otvorPdf(path.join(KOREN, zdroj.subor)));
    text = (await textStrany(otvorenePdf.get(zdroj.subor), blok.strana)).join('\n');
  } else {
    const prepis = await readFile(PREPIS_LETAKOV, 'utf8');
    const cast = prepis.split(/^## /m).find((c) => c.startsWith(`${blok.zdroj}\n`) || c.startsWith(`${blok.zdroj}\r\n`));
    if (!cast) throw new Error(`V prepise letákov chýba časť „## ${blok.zdroj}“.`);
    text = cast;
  }
  // Ceny hľadáme v texte s medzerami (inak by sa „EI 30 805 €“ zlialo do jedného čísla),
  // názvy v texte bez medzier (katalóg ich píše s rozostupmi: „L A U R E N C I A 1“).
  const zaznam = {
    text,
    zjednoteny: zjednot(text),
    sMedzerami: text.toLocaleLowerCase('sk').replace(/\s+/g, ' '),
    jePdf: zdroj.subor.toLowerCase().endsWith('.pdf'),
  };
  textyStran.set(kluc, zaznam);
  return zaznam;
}

/** Je cena na strane? V katalógu „330 €“, v letákoch „245,-“ alebo „75 €“. */
function jeCena(zdroj, cena) {
  const vzory = [new RegExp(`(?<![\\d,])${cena} ?€`)];
  if (!zdroj.jePdf) vzory.push(new RegExp(`(?<![\\d,])${cena} ?,-`));
  return vzory.some((vzor) => vzor.test(zdroj.sMedzerami));
}

/** „100–140 a 140–180 mm“ → ['100-140', '140-180'];  „150 mm“ → ['150mm'] */
function castiMuru(mur) {
  const rozsahy = [...mur.matchAll(/(\d+)\s*–\s*(\d+)/g)].map((m) => `${m[1]}-${m[2]}`);
  return rozsahy.length > 0 ? rozsahy : [zjednot(mur)];
}

// ---------- kontrola ----------

const modely = rozbal(subor); // overí aj palety, dekory a zhodu typov medzi blokmi
const nezhody = [];
const riadkyTabulky = [];
const pouziteCeny = new Map(); // kľúč strany → množina cien
let pocetCien = 0;
let pocetNazvov = 0;

for (const blok of subor.bloky) {
  const zdroj = await textZdroja(blok);
  const kde = nazovZdroja(subor, blok);
  const kluc = `${blok.zdroj}:${blok.strana ?? ''}`;
  if (!pouziteCeny.has(kluc)) pouziteCeny.set(kluc, new Set());
  const chybyBloku = [];

  for (const model of blok.modely) {
    pocetNazvov += 1;
    if (!zdroj.zjednoteny.includes(zjednot(model.naStrane ?? model.nazov))) {
      chybyBloku.push(`názov „${model.naStrane ?? model.nazov}“ na strane nie je`);
    }
  }

  for (const riadok of blok.riadky) {
    const chyby = [...chybyBloku];
    const dekory = dekoryRiadka(subor, riadok, kde);
    const sady = [
      ['', riadok.ceny],
      ['falcové', riadok.falcove],
      ['bezfalcové', riadok.bezfalcove],
    ].filter(([, ceny]) => ceny);

    for (const [konstrukcia, ceny] of sady) {
      if (konstrukcia && !zdroj.zjednoteny.includes(zjednot(konstrukcia)) && !zdroj.zjednoteny.includes(zjednot(konstrukcia).replace(/é$/, 'om'))) {
        chyby.push(`slovo „${konstrukcia}“ na strane nie je`);
      }
      for (const [mur, cena] of ceny) {
        pocetCien += 1;
        pouziteCeny.get(kluc).add(cena);
        if (!jeCena(zdroj, cena)) chyby.push(`cena ${cena} € na strane nie je`);
        for (const cast of castiMuru(mur)) {
          if (!zdroj.zjednoteny.includes(cast)) chyby.push(`hrúbka múru „${mur}“ na strane nie je`);
        }
      }
    }
    if (riadok.kridlo) {
      pocetCien += 1;
      pouziteCeny.get(kluc).add(riadok.kridlo);
      if (!jeCena(zdroj, riadok.kridlo)) chyby.push(`cena krídla ${riadok.kridlo} € na strane nie je`);
    }
    if (riadok.stitok && !zdroj.zjednoteny.includes(zjednot(riadok.stitok)) && !zdroj.zjednoteny.includes(zjednot(riadok.stitok).replace(/a$/, 'y'))) {
      chyby.push(`štítok „${riadok.stitok}“ na strane nie je`);
    }

    for (const chyba of new Set(chyby)) nezhody.push(`${kde} – ${blok.modely.map((m) => m.nazov).join(', ')}: ${chyba}`);
    riadkyTabulky.push({ blok, riadok, dekory, sady, kde, chyby: [...new Set(chyby)] });
  }
}

// Ceny, ktoré na strane katalógu sú, ale v dátach nie (príplatky, kľučky, zárubne, vynechané modely).
const nepouzite = [];
for (const [kluc, zdroj] of textyStran) {
  if (!zdroj.jePdf) continue;
  const naStrane = new Set([...zdroj.sMedzerami.matchAll(/(?<![\d,])(\d{2,4}) ?€/g)].map((m) => Number(m[1])));
  const chybaju = [...naStrane].filter((cena) => !pouziteCeny.get(kluc)?.has(cena)).sort((a, b) => a - b);
  if (chybaju.length > 0) nepouzite.push({ strana: Number(kluc.split(':')[1]), ceny: chybaju });
}
nepouzite.sort((a, b) => a.strana - b.strana);

// ---------- tabuľka pre majiteľa ----------

/** ['Laurencia 1', 'Laurencia 2'] → 'Laurencia 1, 2' */
function skrat(nazvy) {
  if (nazvy.length < 2) return nazvy.join('');
  const predpona = nazvy[0].slice(0, nazvy[0].lastIndexOf(' ') + 1);
  if (!predpona || !nazvy.every((n) => n.startsWith(predpona))) return nazvy.join(', ');
  return predpona + nazvy.map((n) => n.slice(predpona.length)).join(', ');
}

function modelyText(blok) {
  const podlaTypu = new Map();
  for (const model of blok.modely) {
    const typ = model.typ ?? 'typ neurčený';
    if (!podlaTypu.has(typ)) podlaTypu.set(typ, []);
    podlaTypu.get(typ).push(model.nazov);
  }
  return [...podlaTypu].map(([typ, nazvy]) => `**${skrat(nazvy)}** (${typ})`).join('<br>');
}

const dekorText = (dekor) => (dekor.kod ? `${dekor.nazov} ${dekor.kod}` : dekor.nazov);
const dostupnostText = { skladom: 'skladom', objednavka: 'na objednávku' };
const bunka = (text) => String(text).replace(/\|/g, '/');

const riadky = [];
riadky.push('# Kontrola cien – dvere na webe ABC DVERE');
riadky.push('');
riadky.push(`Vytvorené skriptom \`npm run kontrola-cien\`. Stav dát: ${subor.aktualizovane}. Katalóg: ${subor.vydanieKatalogu} + letáky Nová akcia 1 – 4.`);
riadky.push('');
riadky.push('**Ako s tabuľkou pracovať:** každý riadok je jedna cena, ktorá bude na webe. Majiteľ si ho porovná s letákom alebo so stranou katalógu v stĺpci „Zdroj“ a potvrdí, alebo napíše opravu. Ceny sú v eurách s DPH za komplet (dvere + zárubňa; pri akciových setoch aj kľučka).');
riadky.push('');
riadky.push(`**Strojová kontrola:** ${modely.length} modelov, ${pocetNazvov} názvov a ${pocetCien} cien vyhľadaných v texte zdroja. ${nezhody.length === 0 ? 'Všetky sa na uvedenej strane našli.' : `Nenašlo sa: ${nezhody.length} (zoznam na konci).`}`);
riadky.push('Stroj vie potvrdiť, že cena na strane je – nie, že patrí k správnemu modelu. To potvrdí až človek.');
riadky.push('');

let poslednyNadpis = '';
for (const { blok, riadok, dekory, sady, kde, chyby } of riadkyTabulky) {
  const nadpis = `${blok.znacka} – ${dostupnostText[blok.dostupnost]}`;
  if (nadpis !== poslednyNadpis) {
    if (poslednyNadpis) riadky.push('');
    poslednyNadpis = nadpis;
    riadky.push(`## ${nadpis}`);
    riadky.push('');
    riadky.push('| Model (typ) | Povrch a dekory | Cena na webe podľa hrúbky múru | Samotné krídlo | Zdroj | Kontrola |');
    riadky.push('|---|---|---|---|---|---|');
  }
  const povrch = [riadok.povrch, riadok.vyhotovenie].filter(Boolean).join(', ');
  const ceny = sady
    .map(([konstrukcia, zoznam]) => `${konstrukcia ? `${konstrukcia}: ` : ''}${zoznam.map(([mur, cena]) => `${mur} → **${cena} €**`).join('; ')}`)
    .join('<br>');
  riadky.push(
    `| ${[
      modelyText(blok),
      `${povrch ? `${povrch}: ` : ''}${dekory.map(dekorText).join(', ')}${riadok.stitok ? `<br>štítok: ${riadok.stitok}` : ''}`,
      ceny,
      riadok.kridlo ? `${riadok.kridlo} €` : '–',
      kde,
      chyby.length === 0 ? 'našlo sa' : `**NENAŠLO SA:** ${chyby.join('; ')}`,
    ]
      .map(bunka)
      .join(' | ')} |`,
  );
}

riadky.push('');
riadky.push('## Dekory a farebné skupiny pre filter');
riadky.push('');
riadky.push('Názov dekoru je presne z katalógu. Farebnú skupinu som určil podľa obrázka vzorky – prosím skontrolovať, či sedí.');
riadky.push('„Bez odtlačkov“ = katalóg Erkado 2026/2027 pri dekore uvádza povrch AntiFinger (s. 4, poznámka 1).');
riadky.push('');
riadky.push('| Paleta | Dekor | Kód | Farebná skupina | Bez odtlačkov |');
riadky.push('|---|---|---|---|---|');
const nazvySkupin = Object.fromEntries(subor.farebneSkupiny.map((s) => [s.id, s.nazov]));
for (const [paleta, dekory] of Object.entries(subor.palety)) {
  for (const dekor of dekory) {
    riadky.push(`| ${paleta} | ${dekor.nazov} | ${dekor.kod ?? ''} | ${nazvySkupin[dekor.skupina]} | ${dekor.bezOdtlackov ? 'áno' : ''} |`);
  }
}

riadky.push('');
riadky.push('## Ceny, ktoré v katalógu na strane sú, ale na webe nie');
riadky.push('');
riadky.push('Pre istotu, aby nič nevypadlo. Sú to príplatky, kľučky, zárubne, ceny s vodeodolnou zárubňou Hydro Protect alebo modely, ktoré som zámerne vynechal (zoznam je v OTVORENE-BODY.md).');
riadky.push('');
for (const { strana, ceny } of nepouzite) riadky.push(`- s. ${strana}: ${ceny.map((c) => `${c} €`).join(', ')}`);

if (nezhody.length > 0) {
  riadky.push('');
  riadky.push('## Nezhody zo strojovej kontroly');
  riadky.push('');
  for (const nezhoda of nezhody) riadky.push(`- ${nezhoda}`);
}
riadky.push('');

await writeFile(VYSTUP, riadky.join('\n'), 'utf8');

// ---------- výpis ----------

const skladom = modely.filter((m) => m.cenaOdSkladom).length;
console.log(`Modelov: ${modely.length} (z toho skladom ${skladom}), blokov: ${subor.bloky.length}`);
console.log(`Skontrolovaných názvov: ${pocetNazvov}, cien: ${pocetCien}`);
if (nezhody.length === 0) {
  console.log('Všetky názvy, ceny a hrúbky múru sa na uvedených stranách našli.');
} else {
  console.log(`\nNEZHODY (${nezhody.length}):`);
  for (const nezhoda of nezhody) console.log(`  ✗ ${nezhoda}`);
}
console.log(`\nTabuľka pre majiteľa: ${path.relative(KOREN, VYSTUP)}`);
for (const pdf of otvorenePdf.values()) await pdf.loadingTask?.destroy?.();
process.exit(nezhody.length === 0 ? 0 : 1);
