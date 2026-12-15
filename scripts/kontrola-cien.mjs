/**
 * KONTROLA CIEN A NÁZVOV MODELOV
 *
 * Každú cenu, hrúbku múru a názov modelu z `src/data/dvere.json` vyhľadá v texte
 * príslušnej strany PDF katalógu (alebo v prepise letáku) a vypíše, čo nenašiel.
 * Zároveň zapíše tabuľku `KONTROLA-CIEN.md` na odsúhlasenie majiteľom
 * (tabuľka sa nezverejňuje, je mimo gitu) a dve PDF do `test-vystupy/`,
 * ktoré si majiteľ otvorí v telefóne:
 *   „Kontrola cien – skladom.pdf“        len dvere skladom, najviac 2 strany
 *   „Kontrola cien – všetky modely.pdf“  celá tabuľka
 *
 * Spustenie:  npm run kontrola-cien            (s PDF)
 *             npm run kontrola-cien -- --bez-pdf
 *
 * Skript vie overiť, že cena na danej strane naozaj je. Nevie overiť, že patrí
 * práve k tomu modelu a dekoru – preto je tu aj tabuľka pre človeka.
 *
 * Cenník dverí SOFIA (`src/data/sofia.json`) porovná celý, cenu po cene, s jeho prepisom
 * v `podklady/sofia/sofia-cennik.md`.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { otvorPdf, textStrany } from './lib/pdf.mjs';
import { htmlDoPdf, spustPrehliadac } from './lib/prehliadac.mjs';
import { dekoryRiadka, nazovZdroja, rozbal, skupinyDekoru } from '../src/lib/dvere-rozbal.ts';

const KOREN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PREPIS_LETAKOV = path.join(KOREN, 'podklady', '_podklady-pre-web', 'letaky', 'PREPIS-LETAKOV.md');
const VYSTUP = path.join(KOREN, 'KONTROLA-CIEN.md');
const PDF_SKLADOM = path.join(KOREN, 'test-vystupy', 'Kontrola cien – skladom.pdf');
const PDF_VSETKO = path.join(KOREN, 'test-vystupy', 'Kontrola cien – všetky modely.pdf');
const BEZ_PDF = process.argv.includes('--bez-pdf');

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
riadky.push('Názov dekoru je presne z katalógu. Farebná skupina je určená podľa obrázka vzorky. Dekor na hranici dvoch skupín je v oboch (napr. dub wotan) – ukáže sa pri oboch filtroch.');
riadky.push('„Bez odtlačkov“ = katalóg Erkado 2026/2027 pri dekore uvádza povrch AntiFinger (s. 4, poznámka 1).');
riadky.push('');
riadky.push('| Paleta | Dekor | Kód | Farebná skupina | Bez odtlačkov |');
riadky.push('|---|---|---|---|---|');
const nazvySkupin = Object.fromEntries(subor.farebneSkupiny.map((s) => [s.id, s.nazov]));
for (const [paleta, dekory] of Object.entries(subor.palety)) {
  for (const dekor of dekory) {
    riadky.push(`| ${paleta} | ${dekor.nazov} | ${dekor.kod ?? ''} | ${skupinyDekoru(dekor).map((id) => nazvySkupin[id]).join(' + ')} | ${dekor.bezOdtlackov ? 'áno' : ''} |`);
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

// ---------- PDF pre majiteľa ----------

const html = (text) => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Riadky tabuľky ako HTML; riadky sú očíslované, aby sa na ne dalo odvolať („riadok 12“). */
function tabulkaHtml(zaznamy, { cislovatOd = 1 } = {}) {
  const casti = [];
  let nadpis = '';
  let cislo = cislovatOd;
  for (const { blok, riadok, dekory, sady, kde, chyby } of zaznamy) {
    const novy = `${blok.znacka} – ${dostupnostText[blok.dostupnost]}`;
    if (novy !== nadpis) {
      if (nadpis) casti.push('</tbody></table>');
      nadpis = novy;
      casti.push(`<h2>${html(novy)}</h2><table><colgroup><col class="s-c"><col class="s-model"><col><col class="s-cena"><col class="s-kridlo"><col class="s-kde"></colgroup><thead><tr><th class="c">č.</th><th>Model</th><th>Povrch a dekory</th><th>Komplet s DPH<br><small>podľa hrúbky múru</small></th><th>Krídlo</th><th>Kde to je</th></tr></thead><tbody>`);
    }
    const typy = new Map();
    for (const model of blok.modely) {
      const typ = blok.druh === 'vstupné' ? 'vchodové do bytu' : (model.typ ?? 'typ neurčený');
      if (!typy.has(typ)) typy.set(typ, []);
      typy.get(typ).push(model.nazov);
    }
    const modelyHtml = [...typy].map(([typ, nazvy]) => `<b>${html(skrat(nazvy))}</b> <span class="typ">${html(typ)}</span>`).join('<br>');
    const povrch = [riadok.povrch, riadok.vyhotovenie].filter(Boolean).join(', ');
    const cenyHtml = sady
      .map(([konstrukcia, zoznam]) => `${konstrukcia ? `<i>${html(konstrukcia)}:</i> ` : ''}${zoznam.map(([mur, cena]) => `<span class="riadok"><span class="mur">${html(mur)}</span> <b class="cena">${cena} €</b></span>`).join('<br>')}`)
      .join('<br>');
    casti.push(
      `<tr${chyby.length > 0 ? ' class="chyba"' : ''}><td class="c">${cislo}</td><td>${modelyHtml}</td><td>${povrch ? `<i>${html(povrch)}:</i> ` : ''}${html(dekory.map(dekorText).join(', '))}${riadok.stitok ? `<br><span class="typ">štítok: ${html(riadok.stitok)}</span>` : ''}</td><td>${cenyHtml}</td><td class="kridlo">${riadok.kridlo ? `${riadok.kridlo} €` : '–'}</td><td class="kde">${html(kde)}${chyby.length > 0 ? `<br><b>NENAŠLO SA: ${html(chyby.join('; '))}</b>` : ''}</td></tr>`,
    );
    cislo += 1;
  }
  if (nadpis) casti.push('</tbody></table>');
  return casti.join('\n');
}

function dokumentHtml({ titulok, uvod, telo, pismo }) {
  return `<!doctype html><html lang="sk"><head><meta charset="utf-8"><title>${html(titulok)}</title><style>
    @page { size: A4; margin: 11mm 10mm 12mm; }
    * { box-sizing: border-box; }
    body { margin: 0; font: ${pismo}pt/1.3 "Segoe UI", Arial, sans-serif; color: #111; }
    h1 { margin: 0 0 1mm; font-size: 1.9em; line-height: 1.1; }
    h1 span { background: #fdcc03; padding: 0 0.2em; }
    .uvod { margin: 0 0 2mm; }
    .uvod p { margin: 0 0 1mm; }
    h2 { margin: 3mm 0 1mm; padding: 0.6mm 2mm; background: #111; color: #fff; font-size: 1.05em; break-after: avoid; }
    table { width: 100%; border-collapse: collapse; table-layout: fixed; }
    .s-c { width: 7mm; } .s-model { width: 19%; } .s-cena { width: 27%; } .s-kridlo { width: 7.5%; } .s-kde { width: 16%; }
    .male { table-layout: auto; }
    .riadok { display: inline-block; }
    thead { display: table-header-group; }
    th { padding: 0.8mm 1.5mm; border-bottom: 1.5pt solid #111; text-align: left; font-size: 0.85em; vertical-align: bottom; }
    th small { font-weight: 400; }
    td { padding: 0.9mm 1.5mm; border-bottom: 0.5pt solid #b9bcc0; vertical-align: top; }
    tr { break-inside: avoid; }
    .c { text-align: right; color: #555; }
    .typ { color: #555; font-size: 0.88em; }
    .mur { color: #333; font-size: 0.9em; }
    .cena { font-size: 1.12em; white-space: nowrap; }
    .kridlo { white-space: nowrap; }
    .kde { color: #333; font-size: 0.9em; }
    .chyba td { background: #ffe1e1; }
    ul { margin: 0; padding-left: 5mm; columns: 2; }
    .male td, .male th { font-size: 0.92em; padding-block: 0.5mm; }
  </style></head><body><h1><span>${html(titulok)}</span></h1><div class="uvod">${uvod}</div>${telo}</body></html>`;
}

async function zapisPdf() {
  await mkdir(path.dirname(PDF_SKLADOM), { recursive: true });
  const { prehliadac, zavri } = await spustPrehliadac();
  try {
    const datum = subor.aktualizovane.split('-').map(Number).reverse().join('. ');
    const stav = `Stav: ${datum} · podľa letákov Nová akcia 1 – 4 a katalógu ${html(subor.vydanieKatalogu)}`;
    const akoNaTo = '<p><b>Čo s tým:</b> každý riadok je jedna cena, ktorá bude na webe. Porovnajte ju s letákom alebo so stranou katalógu v poslednom stĺpci. Ak niečo nesedí (cena, dekor, typ dverí), napíšte číslo riadku a ako to má byť. Ceny sú v eurách s DPH.</p>';

    // 1. Len dvere skladom – musí sa zmestiť na 2 strany, preto sa písmo zmenšuje, kým to nevyjde.
    const skladom = riadkyTabulky.filter((zaznam) => zaznam.blok.dostupnost === 'skladom');
    const pocetSkladom = new Set(skladom.flatMap((zaznam) => zaznam.blok.modely.map((m) => m.nazov))).size;
    let strany = 0;
    let pismo = 9.5;
    for (; pismo >= 6.5; pismo -= 0.25) {
      strany = await htmlDoPdf(
        prehliadac,
        dokumentHtml({
          titulok: 'Kontrola cien – skladom',
          uvod: `<p>${stav} · ${pocetSkladom} modelov skladom, ${skladom.length} riadkov</p>${akoNaTo}`,
          telo: tabulkaHtml(skladom),
          pismo,
        }),
        PDF_SKLADOM,
      );
      if (strany <= 2) break;
    }
    console.log(`PDF pre majiteľa: ${path.relative(KOREN, PDF_SKLADOM)} (${strany} strany, písmo ${pismo} b.)`);
    if (strany > 2) console.log('  ! Tabuľka skladom sa nezmestila na 2 strany.');

    // 2. Celá tabuľka + dekory + ceny, ktoré na webe nie sú.
    const dekoryRiadky = [];
    for (const [paleta, dekory] of Object.entries(subor.palety)) {
      for (const dekor of dekory) {
        dekoryRiadky.push(`<tr><td>${html(paleta)}</td><td><b>${html(dekor.nazov)}</b></td><td>${html(dekor.kod ?? '')}</td><td>${html(skupinyDekoru(dekor).map((id) => nazvySkupin[id]).join(' + '))}</td><td>${dekor.bezOdtlackov ? 'áno' : ''}</td></tr>`);
      }
    }
    const telo = [
      tabulkaHtml(riadkyTabulky),
      '<h2>Dekory a farebné skupiny pre filter „Farba“</h2>',
      '<p>Názov dekoru je presne z katalógu. Farebná skupina je určená podľa obrázka vzorky. Dekor na hranici dvoch skupín je v oboch a ukáže sa pri oboch filtroch. „Bez odtlačkov“ = katalóg Erkado 2026/2027 pri dekore uvádza povrch AntiFinger.</p>',
      `<table class="male"><thead><tr><th>Paleta</th><th>Dekor</th><th>Kód</th><th>Farebná skupina</th><th>Bez odtlačkov</th></tr></thead><tbody>${dekoryRiadky.join('')}</tbody></table>`,
      '<h2>Ceny, ktoré v katalógu na strane sú, ale na webe nie</h2>',
      '<p>Pre istotu, aby nič nevypadlo. Sú to príplatky, kľučky, zárubne, ceny s vodeodolnou zárubňou Hydro Protect alebo modely, ktoré sú zámerne vynechané.</p>',
      `<ul>${nepouzite.map(({ strana, ceny }) => `<li>s. ${strana}: ${ceny.map((c) => `${c} €`).join(', ')}</li>`).join('')}</ul>`,
    ].join('\n');
    const stranyVsetko = await htmlDoPdf(
      prehliadac,
      dokumentHtml({
        titulok: 'Kontrola cien – všetky modely',
        uvod: `<p>${stav} · ${modely.length} modelov, ${riadkyTabulky.length} riadkov</p>${akoNaTo}<p><b>Strojová kontrola:</b> ${pocetNazvov} názvov a ${pocetCien} cien vyhľadaných v texte zdroja – ${nezhody.length === 0 ? 'všetky sa na uvedenej strane našli' : `nenašlo sa ${nezhody.length} (riadky sú podfarbené)`}. Stroj vie potvrdiť, že cena na strane je – nie, že patrí k správnemu modelu.</p>`,
        telo,
        pismo: 9,
      }),
      PDF_VSETKO,
    );
    console.log(`PDF pre majiteľa: ${path.relative(KOREN, PDF_VSETKO)} (${stranyVsetko} strán)`);
  } finally {
    await zavri();
  }
}

if (!BEZ_PDF) await zapisPdf();

// ---------- cenník SOFIA ----------

/** Každá cena ako „gray|100 mm|Šedá (RAL 7031)|479“, z prepisu cenníka aj z dátového súboru. */
async function porovnajSofiu() {
  const prepis = (await readFile(path.join(KOREN, 'podklady', 'sofia', 'sofia-cennik.md'), 'utf8')).replaceAll('\r\n', '\n');
  const sofia = JSON.parse(await readFile(path.join(KOREN, 'src', 'data', 'sofia.json'), 'utf8'));
  const vCenniku = new Set();
  for (const [, sirka, tabulka] of prepis.matchAll(/^## Šírka zárubne (\d+) mm\n([\s\S]*?)(?=^#|^Pozn)/gm)) {
    for (const [, typ, ina, farby, cena, biela] of tabulka.matchAll(/^\| (\w+)\**(?: \((\d+) mm\))? \| (.+?) \| (\d+) € \| (.+?) \|$/gm)) {
      for (const farba of farby.replaceAll('*', '').replace(' Blaugrau', '').split(', ')) {
        vCenniku.add([typ.toLowerCase(), `${ina ?? sirka} mm`, farba, farba === 'Biela' ? parseInt(biela, 10) : Number(cena)].join('|'));
      }
    }
  }
  // Retro sa už nepredáva (majiteľ 15. 12. 2026), v cenníku ostáva len ako záznam.
  for (const z of [...vCenniku]) if (z.startsWith('retro|')) vCenniku.delete(z);
  // Prestige v tabuľke nie je; majiteľ napísal, že stojí ako Style.
  const cenyStyle = [...vCenniku].filter((z) => z.startsWith('style|') && z.includes('|Dub Artist|')).map((z) => z.split('|'));
  for (const [, zarubna, , cena] of cenyStyle) for (const farba of ['Light', 'Dark']) vCenniku.add(['prestige', zarubna, farba, cena].join('|'));
  const naWebe = new Set(sofia.typy.flatMap((typ) => typ.riadky.flatMap((r) => r.farby.flatMap((farba) => r.ceny.map(([zarubna, cena]) => [typ.id, zarubna, farba, cena].join('|'))))));
  const nesedi = [...[...vCenniku].filter((z) => !naWebe.has(z)).map((z) => `SOFIA: v cenníku je navyše ${z}`), ...[...naWebe].filter((z) => !vCenniku.has(z)).map((z) => `SOFIA: na webe je navyše ${z}`)];
  if (!prepis.includes(`od ${sofia.cenaOd} € s DPH`)) nesedi.push(`SOFIA: cena „od ${sofia.cenaOd} €“ v cenníku nie je`);
  if (!prepis.includes(`Montáž: ${sofia.montaz.cenaBezDph} € bez DPH`)) nesedi.push(`SOFIA: montáž ${sofia.montaz.cenaBezDph} € v cenníku nie je`);
  nezhody.push(...nesedi);
  console.log(`Cenník SOFIA: ${vCenniku.size} cien podľa farby a zárubne, cena „od“ a montáž – ${nesedi.length === 0 ? 'všetko sedí' : `nesedí ${nesedi.length}`}`);
}
await porovnajSofiu();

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
