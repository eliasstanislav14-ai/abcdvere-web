/**
 * OBRÁZKY PRE VYHĽADÁVAČ DVERÍ (stránka /skladom/, etapa 3)
 *
 * Pre každý model z `src/data/dvere.json`, ktorý ešte nemá vlastné obrázky
 * v `src/assets/modely/`, vyrobí jeden obrázok dverí a pre každý dekor každej
 * palety malú vzorku. Zdrojom je Akciový katalóg (PDF) a štyri letáky predajne –
 * oboje je v súkromnom priečinku `podklady/`, na web idú len hotové výrezy.
 *
 * Výstupy (pri každom spustení sa vyrobia nanovo):
 *   src/assets/katalog/modely/<model-id>.webp             dvere, výška 800 px
 *   src/assets/katalog/vzorky/<paleta>--<dekor-id>.webp   vzorka dekoru 96 × 96 px
 *   src/assets/modely/classic-1--<dekor>.webp             vstupné dvere Classic 1 (dva dekory)
 *   src/data/dvere-obrazky.json                           ktorý dekor je na obrázku a odkiaľ je
 *   test-vystupy/katalog-obrazky/                         kontrolné hárky (mimo gitu)
 *
 * Spustenie:  node scripts/kroky/katalog-dvere.mjs
 *
 * Ako sa obrázok priradí modelu: na stranách kolekcií je pri každých dverách
 * zvislý popisok s názvom modelu. Skript nájde popisok a vezme obrázok, ktorý sa
 * ho dotýka – nikdy nie podľa poradia. Dekor na obrázku je z vety pod čiarou
 * (napr. „*MISKANT- Dub st CPL“); skript overí, že tá veta na strane naozaj je,
 * a že dekor patrí medzi dekory, v ktorých sa model predáva. Inak zapíše `null`.
 *
 * Dvere z letákov majú na sebe nálepku s názvom dekoru a cenovku; tie sa prekryjú
 * povrchom toho istého krídla (rovnako ako v `priprav-podklady.mjs`). Nič sa
 * nekreslí ručne – kľučky sú na všetkých piatich krídlach z letákov pôvodné.
 *
 * Vzorky dekorov sú z ponúk farieb v katalógu (s. 17, 23, 33): skript nájde
 * dlaždicu podľa názvu, ktorý je pri nej napísaný (pri Invade aj podľa kódu B…).
 */
import sharp from 'sharp';
import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { OPS } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { otvorPdf, vykresliStranu } from '../lib/pdf.mjs';
import { rozbal, slug } from '../../src/lib/dvere-rozbal.ts';

const KOREN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const PODKLADY = path.join(KOREN, 'podklady');
const KATALOG = path.join(PODKLADY, 'katalogy + logo', 'Akciovy-katalog-10_26-4.pdf');
const LETAKY = path.join(PODKLADY, '_podklady-pre-web', 'letaky');
const WEBY = path.join(PODKLADY, 'z-webov-vyrobcov');

const CIEL_MODELY = path.join(KOREN, 'src', 'assets', 'katalog', 'modely');
const CIEL_VZORKY = path.join(KOREN, 'src', 'assets', 'katalog', 'vzorky');
const CIEL_VLASTNE = path.join(KOREN, 'src', 'assets', 'modely');
const CIEL_DATA = path.join(KOREN, 'src', 'data', 'dvere-obrazky.json');
const CIEL_KONTROLA = path.join(KOREN, 'test-vystupy', 'katalog-obrazky');

/** Výška hotového obrázka dverí; šírka vyjde z pomeru strán. */
const VYSKA_DVERI = 800;
const KVALITA_DVERI = 84;
const VZORKA = 96;

const relativne = (cesta) => path.relative(KOREN, cesta).replaceAll('\\', '/');
const zovri = (hodnota, min, max) => Math.min(max, Math.max(min, hodnota));
const hladko = (a, b, t) => {
  const u = zovri((t - a) / (b - a), 0, 1);
  return u * u * (3 - 2 * u);
};
const doXml = (text) => String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

/** Na porovnávanie názvov: veľké písmená bez diakritiky, medzier a bodiek („H A R M O N Y A . 0“ → „HARMONYA0“). */
const kluc = (text) =>
  text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');

// ============================================================================
//  1. AKCIOVÝ KATALÓG – OBRÁZKY MODELOV
// ============================================================================

/**
 * Strany kolekcií v Akciovom katalógu.
 *
 *   zrkadlit – ktoré modely má strana nakreslené s kľučkou vpravo; tie sa zrkadlia,
 *              aby mali všetky dvere na webe kľučku vľavo
 *   veta     – veta (vety) pod čiarou, kde katalóg píše, v akom dekore sú dvere na
 *              obrázkoch; skript overí, že na strane je, inak dekor nezapíše
 *   dekory   – [ktoré modely, názov dekoru presne ako v palete v dvere.json]
 *
 * Strany 9 a 10 (skladové modely Erkado a Porta) tu nie sú: tie isté modely sú
 * na stranách kolekcií väčšie. Strana 7 je nižšie v `SKLADOVE`.
 */
const STRANY_KOLEKCII = [
  {
    strana: 11, zrkadlit: /./,
    veta: ['*LAURENCIA - Wenge dark st CPL; BALDUR - Dub prírodný priečny'],
    dekory: [[/^Laurencia /, 'wenge dark st'], [/^Baldur /, 'dub priečny prírodný']],
  },
  {
    strana: 12, zrkadlit: /./,
    veta: ['*DAGLÉZIA - Jaseň grafit Premium; MAGNÓLIA - Dub Premium'],
    dekory: [[/^Daglézia /, 'jaseň grafit'], [/^Magnólia /, 'dub premium']],
  },
  {
    strana: 13, zrkadlit: /./,
    veta: ['*FRÉZIA 1-7 - Svetlo sivá st CPL; FRÉZIA 9 - Antracit st CPL'],
    dekory: [[/^Frézia [1-7]$/, 'svetlosivá st'], [/^Frézia 9$/, 'antracit st']],
  },
  {
    strana: 14, zrkadlit: /./,
    veta: ['*ALTAMURA LUX - Kašmír st CPL; ALTAMURA 1 - Kamenno sivá st CPL'],
    dekory: [[/^Altamura Lux /, 'kašmír st'], [/^Altamura 1$/, 'kamenno sivá st']],
  },
  {
    // „Kapučíno st CPL“ je starší názov dekoru, ktorý sa v ponuke farieb (s. 17) volá kašmír st.
    strana: 15, zrkadlit: /./,
    veta: ['*NEMÉZIA - Kapučíno st CPL'],
    dekory: [[/^Nemézia /, 'kašmír st']],
  },
  {
    strana: 16, zrkadlit: /./,
    veta: ['*MISKANT- Dub st CPL'],
    dekory: [[/^Miskant /, 'dub st']],
  },
  {
    // Jeden obrázok platí pre Decorato aj Belgatto s tým istým číslom. Model 8 veta nespomína.
    strana: 18,
    veta: [
      'Model 1 - Dub jesenný, Model 2, 4, 5 - Dub Flagstaff, Model 7, 9, 14, 19, 20, 21, 22 - lindo biela,',
      'Model 10, 12, 13 - zelená matná',
    ],
    dekory: [
      [/ 1$/, 'dub jesenný'],
      [/ (2|4|5)$/, 'dub Flagstaff'],
      [/ (7|9|14|19|20|21|22)$/, 'lindo biela'],
      [/ (10|12|13)$/, 'zelená matná'],
    ],
  },
  // Strana 19 nemá vetu o dekoroch.
  { strana: 19, zrkadlit: /^Aversa /, veta: [], dekory: [] },
  {
    // Nogaro je v dekore Coimbra B402, ktorý v ponuke farieb na s. 23 nie je.
    strana: 20,
    veta: ['NOGARO - Coimbra B402, TAMPARO - Antracit B637'],
    dekory: [[/^Tamparo /, 'antracit']],
  },
  {
    // O modeloch Libra veta nehovorí.
    strana: 21, zrkadlit: /^Libra /,
    veta: ['OPTIMO LINE- Diamantová sivá B672, NORMA DECOR - Dub naturálny B587'],
    dekory: [[/^Norma Decor /, 'dub naturálny']],
  },
  {
    strana: 22, zrkadlit: /./,
    veta: ['CAPRI, NIDA, ROMA - Dub naturálny B587'],
    dekory: [[/^(Caprio|Nida|Roma) /, 'dub naturálny']],
  },
  { strana: 24, veta: ['VECTOR - Biela lak UV Premium'], dekory: [[/^Vector /, 'biela']] },
  {
    strana: 25,
    veta: ['VERTE HOME G - Kašmír, VERTE HOME H - Dub klasik'],
    dekory: [[/^Verte Home G/, 'kašmír'], [/^Verte Home H/, 'dub klasický']],
  },
  { strana: 26, veta: ['VERTE PREMIUM E - Fjord'], dekory: [[/^Verte Premium E/, 'fjord']] },
  { strana: 27, veta: ['VERTE PREMIUM A - Dub šarlátový'], dekory: [[/^Verte Premium A/, 'dub šarlátový']] },
  { strana: 28, veta: ['HARMONY - Oliva'], dekory: [[/^Harmony /, 'oliva']] },
  // Katalóg píše „šedá“ (česky), v ponuke farieb na s. 33 je to „sivá / šedá“.
  { strana: 29, veta: ['BALANCE - Šedá'], dekory: [[/^Balance /, 'sivá']] },
  { strana: 30, veta: ['PORTA CPL - Dub craft zlatý'], dekory: [[/^Porta CPL /, 'dub craft zlatý']] },
  // Dub Arles Toffee patrí do skupiny (2) Modern, v ktorej sa Porta Decor podľa cenníka na strane nepredáva.
  { strana: 31, veta: ['PORTA Decor- Dub Arles Toffee'], dekory: [[/^Porta Decor /, 'dub Arles Toffe']] },
  {
    // Hlavný (prvý) obrázok je antracit štruktúra, ďalšie dva sú menšie ukážky iných dekorov.
    strana: 32,
    veta: ['Extreme - Antracit štruktúra, Dub craft zlatý, Akácia Lakeland svetlá'],
    dekory: [[/^Extreme /, 'antracit štruktúra']],
  },
];

/**
 * Skladová strana 7 (Invado) nemá pri dverách popisky: pod nadpisom modelu je päť
 * dverí v piatich skladových dekoroch. Obrázok sa určí bodom, ktorý v ňom leží
 * (body strany, y zhora), a skript overí, že leží pod správnym nadpisom.
 * Dekor nie je napísaný pri dverách – je určený podľa vzoriek v ľavom stĺpci strany
 * a skript ho overí porovnaním farby dverí so vzorkami skladovej palety.
 */
const SKLADOVE = [
  { model: 'Linea Forte 5', strana: 7, nadpis: 'LINEA FORTE 5', bod: [142, 203], dekor: 'dub európsky', paleta: 'invado-sklad' },
  { model: 'Norma Decor 1', strana: 7, nadpis: 'NORMA DECOR 1', bod: [142, 443], dekor: 'biela', paleta: 'invado-sklad' },
  { model: 'Aversa 1', strana: 7, nadpis: 'AVERSA 1', bod: [243, 680], dekor: 'dub európsky', paleta: 'invado-sklad' },
];

// ---------- čítanie strany PDF ----------

const nasob = (m, n) => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];
const bodCez = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const obal = (m, [x0, y0, x1, y1]) => {
  const rohy = [bodCez(m, x0, y0), bodCez(m, x1, y0), bodCez(m, x0, y1), bodCez(m, x1, y1)];
  return [
    Math.min(...rohy.map((r) => r[0])),
    Math.min(...rohy.map((r) => r[1])),
    Math.max(...rohy.map((r) => r[0])),
    Math.max(...rohy.map((r) => r[1])),
  ];
};
const prienik = (a, b) => (a ? [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])] : b);

/**
 * Obrázky vložené na strane: kde ležia a ktorú ich časť strana naozaj ukazuje
 * (`viditelne` – po orezových cestách). Všetko je v bodoch strany tak, ako ju vidno:
 * začiatok vľavo hore, y rastie nadol. Matica `m` prevádza jednotkový štvorec
 * obrázka (v ňom je y zdola, ako v PDF) na stranu.
 */
export async function obrazkyStrany(strana) {
  const operacie = await strana.getOperatorList();
  const obdlznik = ([x0, y0, x1, y1]) => ({ x0, y0, x1, y1 });
  // Začína sa maticou pohľadu strany (strana nezačína v nule a os y je v PDF obrátená).
  let stav = { m: strana.getViewport({ scale: 1 }).transform, orez: null };
  const zasobnik = [];
  let cakaOrez = false;
  const obrazky = [];
  for (let i = 0; i < operacie.fnArray.length; i++) {
    const fn = operacie.fnArray[i];
    const a = operacie.argsArray[i];
    if (fn === OPS.save) zasobnik.push(stav);
    else if (fn === OPS.restore) stav = zasobnik.pop() ?? stav;
    else if (fn === OPS.transform) stav = { ...stav, m: nasob(stav.m, a) };
    else if (fn === OPS.paintFormXObjectBegin) {
      zasobnik.push(stav);
      if (a[0]) stav = { ...stav, m: nasob(stav.m, a[0]) };
    } else if (fn === OPS.paintFormXObjectEnd) stav = zasobnik.pop() ?? stav;
    else if (fn === OPS.clip || fn === OPS.eoClip) cakaOrez = true;
    else if (fn === OPS.constructPath) {
      // Orezová cesta príde hneď po značke „clip“; a[2] je jej obdĺžnikový obal.
      if (cakaOrez && a[2]) stav = { ...stav, orez: prienik(stav.orez, obal(stav.m, a[2])) };
      cakaOrez = false;
    } else if (fn === OPS.paintImageXObject) {
      const ram = obal(stav.m, [0, 0, 1, 1]);
      obrazky.push({
        id: a[0],
        m: stav.m,
        otoceny: Math.abs(stav.m[1]) > 0.01 || Math.abs(stav.m[2]) > 0.01,
        ram: obdlznik(ram),
        viditelne: obdlznik(prienik(stav.orez, ram)),
      });
    }
  }
  return obrazky;
}

/** Texty strany s polohou účiaria (body strany, y zhora). Zvislé popisky majú `uhol` 90. */
export async function textyStrany(strana) {
  const pohlad = strana.getViewport({ scale: 1 }).transform;
  const obsah = await strana.getTextContent();
  const texty = [];
  for (const p of obsah.items) {
    if (!p.str?.trim()) continue;
    const [a, b, , , e, f] = p.transform;
    const [x, y] = bodCez(pohlad, e, f);
    texty.push({ text: p.str.trim(), x, y, sirka: p.width, uhol: Math.round((Math.atan2(b, a) * 180) / Math.PI) });
  }
  return texty;
}

/** Body vloženého obrázka v pôvodnom rozlíšení (RGB alebo RGBA). */
export async function pixely(strana, id) {
  const sklad = id.startsWith('g_') ? strana.commonObjs : strana.objs;
  const o = await new Promise((hotovo) => sklad.get(id, hotovo));
  const kanaly = Math.round(o.data.length / (o.width * o.height));
  if (kanaly !== 3 && kanaly !== 4) throw new Error(`Obrázok ${id}: nečakaný počet kanálov (${kanaly}).`);
  return { data: Buffer.from(o.data), width: o.width, height: o.height, kanaly };
}

// ---------- práca s bodmi obrázka ----------

function zrkadlo(o) {
  const { width: W, height: H, kanaly: K } = o;
  const data = Buffer.alloc(o.data.length);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) o.data.copy(data, (y * W + (W - 1 - x)) * K, (y * W + x) * K, (y * W + x + 1) * K);
  }
  return { ...o, data };
}

function horeNohami(o) {
  const { width: W, height: H, kanaly: K } = o;
  const data = Buffer.alloc(o.data.length);
  for (let y = 0; y < H; y++) o.data.copy(data, (H - 1 - y) * W * K, y * W * K, (y + 1) * W * K);
  return { ...o, data };
}

function vyrez(o, x0, y0, sirka, vyska) {
  const K = o.kanaly;
  const data = Buffer.alloc(sirka * vyska * K);
  for (let y = 0; y < vyska; y++) o.data.copy(data, y * sirka * K, ((y0 + y) * o.width + x0) * K, ((y0 + y) * o.width + x0 + sirka) * K);
  return { data, width: sirka, height: vyska, kanaly: K };
}

/** Priehľadné body nahradí bielou (RGBA → RGB). */
function naBielu(o) {
  if (o.kanaly === 3) return o;
  const data = Buffer.alloc(o.width * o.height * 3);
  for (let i = 0, j = 0; i < o.data.length; i += 4, j += 3) {
    const a = o.data[i + 3] / 255;
    for (let k = 0; k < 3; k++) data[j + k] = Math.round(o.data[i + k] * a + 255 * (1 - a));
  }
  return { data, width: o.width, height: o.height, kanaly: 3 };
}

/** Vložený obrázok tak, ako ho ukazuje strana: prevrátený podľa matice a orezaný na viditeľnú časť. */
async function akoNaStrane(strana, obr) {
  let o = await pixely(strana, obr.id);
  if (obr.m[0] < 0) o = zrkadlo(o);
  // V bodoch strany (y nadol) má obrázok postavený správne zápornú zvislú zložku matice.
  if (obr.m[3] > 0) o = horeNohami(o);
  const { ram: r, viditelne: v } = obr;
  const x0 = zovri(Math.round(((v.x0 - r.x0) / (r.x1 - r.x0)) * o.width), 0, o.width - 1);
  const x1 = zovri(Math.round(((v.x1 - r.x0) / (r.x1 - r.x0)) * o.width), x0 + 1, o.width);
  const y0 = zovri(Math.round(((v.y0 - r.y0) / (r.y1 - r.y0)) * o.height), 0, o.height - 1);
  const y1 = zovri(Math.round(((v.y1 - r.y0) / (r.y1 - r.y0)) * o.height), y0 + 1, o.height);
  return vyrez(o, x0, y0, x1 - x0, y1 - y0);
}

/**
 * Pásy skla, ktoré katalóg položil cez dvere ako samostatné obrázky (Verte Premium E4 má
 * základ z E3 a štvrtý pás navrchu). Bez nich by dvere na webe mali skla menej než v katalógu.
 */
async function pridajPasy(strana, dvere, obr, neskorsie) {
  const v = obr.viditelne;
  const [sirka, vyska] = [v.x1 - v.x0, v.y1 - v.y0];
  const pasy = neskorsie.filter(({ viditelne: p }) => p.x0 >= v.x0 && p.x1 <= v.x1 && p.y0 >= v.y0 && p.y1 <= v.y1 && p.x1 - p.x0 > sirka * 0.4 && p.y1 - p.y0 < vyska * 0.1);
  if (pasy.length === 0) return dvere;
  const raw = (o) => ({ raw: { width: o.width, height: o.height, channels: o.kanaly } });
  const vrstvy = [];
  for (const pas of pasy) {
    const o = await akoNaStrane(strana, pas);
    const p = pas.viditelne;
    const rozmer = { width: Math.round(((p.x1 - p.x0) / sirka) * dvere.width), height: Math.max(1, Math.round(((p.y1 - p.y0) / vyska) * dvere.height)), fit: 'fill' };
    vrstvy.push({
      input: await sharp(o.data, raw(o)).resize(rozmer).png().toBuffer(),
      left: Math.round(((p.x0 - v.x0) / sirka) * dvere.width),
      top: Math.round(((p.y0 - v.y0) / vyska) * dvere.height),
    });
  }
  const { data, info } = await sharp(dvere.data, raw(dvere)).composite(vrstvy).raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height, kanaly: info.channels };
}

/**
 * Oreže všetko, čo nie sú dvere:
 *  – priehľadné okraje a priehľadnú medzeru pod krídlom (obrázky s priehľadnosťou),
 *  – biely okraj a bielu medzeru pod krídlom (obrázky bez priehľadnosti): riadok alebo
 *    stĺpec na kraji sa odreže, ak je zreteľne bližšie k bielej než plocha dverí kúsok
 *    ďalej od kraja. Pri bielych dverách sa biely okraj od dverí odlíšiť nedá a ostáva.
 * Vráti nepriehľadný obrázok (RGB).
 */
function orezNaDvere(vstup) {
  let o = vstup;
  if (o.kanaly === 4) {
    const { width: W, height: H, data } = o;
    const plnyStlpec = (x) => {
      let n = 0;
      for (let y = 0; y < H; y++) if (data[(y * W + x) * 4 + 3] > 250) n++;
      return n > H * 0.97;
    };
    const plnyRiadok = (y) => {
      let n = 0;
      for (let x = 0; x < W; x++) if (data[(y * W + x) * 4 + 3] > 250) n++;
      return n > W * 0.97;
    };
    let x0 = 0;
    let x1 = W - 1;
    let y0 = 0;
    let y1 = H - 1;
    while (x0 < x1 && !plnyStlpec(x0)) x0++;
    while (x1 > x0 && !plnyStlpec(x1)) x1--;
    while (y0 < y1 && !plnyRiadok(y0)) y0++;
    while (y1 > y0 && !plnyRiadok(y1)) y1--;
    o = vyrez(o, x0, y0, x1 - x0 + 1, y1 - y0 + 1);
  }
  o = naBielu(o);

  const { width: W, height: H, data } = o;
  const BIELA = 252;
  // Priemerný jas stredných 60 % riadka / stĺpca (rohy a nohy zárubne sa nepočítajú).
  const jasRiadka = (y) => {
    let s = 0;
    let n = 0;
    for (let x = Math.round(W * 0.2); x < Math.round(W * 0.8); x++, n++) {
      const i = (y * W + x) * 3;
      s += (data[i] + data[i + 1] + data[i + 2]) / 3;
    }
    return s / n;
  };
  const jasStlpca = (x) => {
    let s = 0;
    let n = 0;
    for (let y = Math.round(H * 0.2); y < Math.round(H * 0.8); y++, n++) {
      const i = (y * W + x) * 3;
      s += (data[i] + data[i + 1] + data[i + 2]) / 3;
    }
    return s / n;
  };
  const okraj = (dlzka, jas, odKonca) => {
    const na = (k) => (odKonca ? dlzka - 1 - k : k);
    const a = Math.max(6, Math.round(dlzka * 0.03));
    const b = Math.max(a + 4, Math.round(dlzka * 0.05));
    let plocha = 0;
    for (let k = a; k < b; k++) plocha += jas(na(k)) / (b - a);
    if (BIELA - plocha <= 8) return 0;
    const prah = plocha + 0.35 * (BIELA - plocha);
    let n = 0;
    while (n < Math.round(dlzka * 0.025) && jas(na(n)) > prah) n++;
    return n;
  };
  const vlavo = okraj(W, jasStlpca, false);
  const vpravo = okraj(W, jasStlpca, true);
  const hore = okraj(H, jasRiadka, false);
  const dole = okraj(H, jasRiadka, true);
  return vyrez(o, vlavo, hore, W - vlavo - vpravo, H - hore - dole);
}

/**
 * Odhad, na ktorej strane dverí je kľučka – len na kontrolu pravidiel `zrkadlit`.
 * V páse okolo výšky kľučky porovná, koľko „drobností“ je vľavo a vpravo; zvislé
 * pásy skla sa nepočítajú (odčíta sa bežná farba stĺpca).
 */
function stranaKlucky(o) {
  const { width: W, height: H, data } = o;
  const y0 = Math.round(H * 0.43);
  const y1 = Math.round(H * 0.6);
  const energia = (xa, xb) => {
    let e = 0;
    for (let x = xa; x < xb; x++) {
      const jasy = [];
      for (let y = y0; y < y1; y++) {
        const i = (y * W + x) * 3;
        jasy.push((data[i] + data[i + 1] + data[i + 2]) / 3);
      }
      const median = [...jasy].sort((p, q) => p - q)[Math.floor(jasy.length / 2)];
      for (const j of jasy) e += Math.abs(j - median) > 28 ? 1 : 0;
    }
    return e;
  };
  const vlavo = energia(Math.round(W * 0.07), Math.round(W * 0.3));
  const vpravo = energia(Math.round(W * 0.7), Math.round(W * 0.93));
  if (vlavo > vpravo * 1.5 + 3) return 'vlavo';
  if (vpravo > vlavo * 1.5 + 3) return 'vpravo';
  return null;
}

/** Hotové dvere: výška presne 800 px, nepriehľadné, WebP. */
async function ulozDvere(o, ciel, { doostrit = false } = {}) {
  await mkdir(path.dirname(ciel), { recursive: true });
  let s = sharp(o.data, { raw: { width: o.width, height: o.height, channels: 3 } }).resize({
    height: VYSKA_DVERI,
    kernel: 'lanczos3',
  });
  // Malé obrázky z katalógu sa zväčšujú; jemné doostrenie vráti hrany drážok a skla.
  // Výrezy z letákov sú mäkké vždy.
  if (doostrit || VYSKA_DVERI / o.height > 1.4) s = s.sharpen({ sigma: 0.6 });
  await s.webp({ quality: KVALITA_DVERI }).toFile(ciel);
}

// ---------- priradenie obrázkov modelom ----------

/** Obrázok dverí (so zárubňou): stojí na výšku, nie je otočený a je dosť veľký. */
const jeDvernyObrazok = (obr) => {
  const sirka = obr.viditelne.x1 - obr.viditelne.x0;
  const vyska = obr.viditelne.y1 - obr.viditelne.y0;
  return !obr.otoceny && vyska >= 80 && vyska / sirka > 1.6 && vyska / sirka < 3;
};

/**
 * Zvislý popisok stojí tesne vľavo od svojho obrázka a začína pri jeho hornom okraji.
 * Vráti obrázok, ktorého ľavý okraj je k popisku najbližšie (a popisok je vo výške obrázka).
 */
function obrazokPriPopisku(popisok, obrazky) {
  const stred = popisok.y - popisok.sirka / 2;
  let najlepsi = null;
  obrazky.forEach((obr, poradie) => {
    if (!jeDvernyObrazok(obr) || jePrekryty(obr, obrazky.slice(poradie + 1))) return;
    const dx = obr.viditelne.x0 - popisok.x;
    if (dx < -5 || dx > 12) return;
    if (stred < obr.viditelne.y0 - 4 || stred > obr.viditelne.y1 + 4) return;
    if (!najlepsi || Math.abs(dx) < Math.abs(najlepsi.dx)) najlepsi = { obr, dx };
  });
  return najlepsi?.obr ?? null;
}

/**
 * Obrázok, cez ktorý je na strane položený neskorší obrázok (v katalógu ostali pod
 * niektorými dverami ich staršie, menšie kópie) – taký na strane nevidno.
 */
function jePrekryty(obr, neskorsie) {
  const v = obr.viditelne;
  const plocha = (v.x1 - v.x0) * (v.y1 - v.y0);
  return neskorsie.some((iny) => {
    const sirka = Math.min(v.x1, iny.viditelne.x1) - Math.max(v.x0, iny.viditelne.x0);
    const vyska = Math.min(v.y1, iny.viditelne.y1) - Math.max(v.y0, iny.viditelne.y0);
    return sirka > 0 && vyska > 0 && sirka * vyska > plocha * 0.6;
  });
}

async function modelyZKatalogu(subor, modely, potrebne, hlasenia) {
  const pdf = await otvorPdf(KATALOG);
  const nazovKatalogu = subor.zdroje.AK.nazov;

  // Ako je model napísaný na strane (názov alebo `naStrane`, pri Porta Decor len písmeno).
  const naStrane = new Map();
  for (const blok of subor.bloky) {
    if (blok.zdroj !== 'AK') continue;
    for (const m of blok.modely) {
      const kluce = [kluc(m.nazov)];
      if (m.naStrane) kluce.push(kluc(m.naStrane), kluc(m.naStrane.replace(/^model\s+/i, '')));
      for (const k of kluce) naStrane.set(`${blok.strana}:${k}`, slug(m.nazov));
    }
  }
  const podlaId = new Map(modely.map((m) => [m.id, m]));
  const dekoryModelu = (model) => new Set(model.ponuky.flatMap((p) => p.dekory.map((d) => d.nazov)));

  /** Kandidáti na obrázok modelu: { strana, obr, dekor, zrkadlit }. */
  const kandidati = new Map();
  const pridaj = (id, kandidat) => kandidati.set(id, [...(kandidati.get(id) ?? []), kandidat]);
  const stranyPdf = new Map();
  const nacitaj = async (cislo) => {
    if (!stranyPdf.has(cislo)) {
      const strana = await pdf.getPage(cislo);
      stranyPdf.set(cislo, { strana, obrazky: await obrazkyStrany(strana), texty: await textyStrany(strana), pouzite: [] });
    }
    return stranyPdf.get(cislo);
  };

  for (const zaznam of STRANY_KOLEKCII) {
    const { obrazky, texty } = await nacitaj(zaznam.strana);
    const vsetokText = kluc(texty.map((t) => t.text).join(' '));
    const vetaJe = zaznam.veta.every((veta) => vsetokText.includes(kluc(veta)));
    if (!vetaJe) hlasenia.push(`s. ${zaznam.strana}: veta o dekoroch sa na strane nenašla – dekory z tejto strany sa nezapíšu.`);

    for (const popisok of texty.filter((t) => t.uhol === 90)) {
      const obr = obrazokPriPopisku(popisok, obrazky);
      for (const cast of popisok.text.split('/')) {
        const id = naStrane.get(`${zaznam.strana}:${kluc(cast)}`);
        if (!id) {
          if (!potrebne.size) continue;
          hlasenia.push(`s. ${zaznam.strana}: popisok „${cast.replace(/\s+/g, '')}“ nepatrí žiadnemu modelu z dát tejto strany.`);
          continue;
        }
        if (!potrebne.has(id)) continue;
        if (!obr) {
          hlasenia.push(`s. ${zaznam.strana}: pri popisku modelu ${podlaId.get(id).nazov} sa nenašiel obrázok.`);
          continue;
        }
        const model = podlaId.get(id);
        const dekor = vetaJe ? (zaznam.dekory.find(([vzor]) => vzor.test(model.nazov))?.[1] ?? null) : null;
        pridaj(id, { strana: zaznam.strana, obr, dekor, zrkadlit: Boolean(zaznam.zrkadlit?.test(model.nazov)) });
      }
    }
  }

  for (const zaznam of SKLADOVE) {
    const id = slug(zaznam.model);
    if (!potrebne.has(id)) continue;
    const { obrazky, texty } = await nacitaj(zaznam.strana);
    const [bx, by] = zaznam.bod;
    const obr = obrazky.findLast(
      (o) => jeDvernyObrazok(o) && bx > o.viditelne.x0 && bx < o.viditelne.x1 && by > o.viditelne.y0 && by < o.viditelne.y1,
    );
    // Nadpis modelu musí byť posledný nadpis nad obrázkom (nadpisy sú veľké texty vpravo).
    const nadpisy = texty.filter((t) => t.uhol === 0 && SKLADOVE.some((s) => s.strana === zaznam.strana && kluc(s.nadpis) === kluc(t.text)));
    const nad = nadpisy.filter((t) => obr && t.y < obr.viditelne.y0 + 20).sort((a, b) => b.y - a.y)[0];
    if (!obr || !nad || kluc(nad.text) !== kluc(zaznam.nadpis)) {
      hlasenia.push(`s. ${zaznam.strana}: obrázok modelu ${zaznam.model} sa pod nadpisom „${zaznam.nadpis}“ nenašiel.`);
      continue;
    }
    pridaj(id, { strana: zaznam.strana, obr, dekor: zaznam.dekor, zrkadlit: false, overPaletou: zaznam.paleta });
  }

  // Z kandidátov vyhrá najväčší obrázok (pri zhode ten so známym dekorom, potom nižšia strana).
  const vysledky = [];
  for (const id of potrebne) {
    const zoznam = kandidati.get(id);
    if (!zoznam?.length) continue;
    const model = podlaId.get(id);
    const velkost = (k) => Math.round(((k.obr.viditelne.y1 - k.obr.viditelne.y0) / (k.obr.ram.y1 - k.obr.ram.y0)) * k.pixely.height);
    for (const k of zoznam) k.pixely = await pixely(stranyPdf.get(k.strana).strana, k.obr.id);
    zoznam.sort((a, b) => velkost(b) - velkost(a) || Number(Boolean(b.dekor)) - Number(Boolean(a.dekor)) || a.strana - b.strana);
    const k = zoznam[0];
    const zaznam = stranyPdf.get(k.strana);

    const neskorsie = zaznam.obrazky.slice(zaznam.obrazky.indexOf(k.obr) + 1);
    const naStraneObr = await pridajPasy(zaznam.strana, await akoNaStrane(zaznam.strana, k.obr), k.obr, neskorsie);
    let dvere = orezNaDvere(naStraneObr);
    if (k.zrkadlit) dvere = zrkadlo(dvere);
    const klucka = stranaKlucky(dvere);
    if (klucka === 'vpravo') hlasenia.push(`${model.nazov} (s. ${k.strana}): kľučka vyzerá byť vpravo – skontroluj pravidlo „zrkadlit“.`);
    await ulozDvere(dvere, path.join(CIEL_MODELY, `${id}.webp`));

    let dekor = k.dekor;
    if (dekor && !dekoryModelu(model).has(dekor)) {
      hlasenia.push(`${model.nazov} (s. ${k.strana}): na obrázku je dekor „${dekor}“, v ktorom sa model podľa dát nepredáva – zapísané ako neurčený.`);
      dekor = null;
    }
    zaznam.pouzite.push({ id, obr: k.obr });
    vysledky.push({
      id,
      nazov: model.nazov,
      dekor,
      zdroj: `${nazovKatalogu}, s. ${k.strana}`,
      strana: k.strana,
      zdrojPx: `${naStraneObr.width}×${naStraneObr.height}`,
      vyskaZdroja: dvere.height,
      zrkadlene: k.zrkadlit,
      overPaletou: k.overPaletou,
      farba: priemernaFarba(dvere),
      subor: path.join(CIEL_MODELY, `${id}.webp`),
    });
  }

  // Kontrolné snímky strán: ktorý obrázok sa priradil ktorému modelu.
  for (const [cislo, zaznam] of stranyPdf) {
    if (!zaznam.pouzite.length) continue;
    const MIERKA = 2;
    const png = await vykresliStranu(pdf, cislo, MIERKA);
    const meta = await sharp(png).metadata();
    let svg = '';
    for (const { id, obr } of zaznam.pouzite) {
      const v = obr.viditelne;
      svg += `<rect x="${v.x0 * MIERKA}" y="${v.y0 * MIERKA}" width="${(v.x1 - v.x0) * MIERKA}" height="${(v.y1 - v.y0) * MIERKA}" fill="none" stroke="#e6007e" stroke-width="3"/>`;
      svg += `<rect x="${v.x0 * MIERKA}" y="${v.y1 * MIERKA - 20}" width="${(v.x1 - v.x0) * MIERKA}" height="20" fill="#e6007e"/>`;
      svg += `<text x="${v.x0 * MIERKA + 3}" y="${v.y1 * MIERKA - 5}" font-family="Arial" font-size="13" fill="#fff">${doXml(id)}</text>`;
    }
    await mkdir(CIEL_KONTROLA, { recursive: true });
    await sharp(png)
      .composite([{ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${meta.width}" height="${meta.height}">${svg}</svg>`), left: 0, top: 0 }])
      .jpeg({ quality: 82 })
      .toFile(path.join(CIEL_KONTROLA, `strana-${String(cislo).padStart(2, '0')}.jpg`));
  }

  await pdf.loadingTask.destroy();
  return vysledky;
}

/** Priemerná farba stredu dverí (na porovnanie so vzorkami dekorov). */
function priemernaFarba(o) {
  const { width: W, height: H, data } = o;
  const s = [0, 0, 0];
  let n = 0;
  for (let y = Math.round(H * 0.15); y < Math.round(H * 0.4); y++) {
    for (let x = Math.round(W * 0.55); x < Math.round(W * 0.85); x++, n++) {
      const i = (y * W + x) * 3;
      for (let k = 0; k < 3; k++) s[k] += data[i + k];
    }
  }
  return s.map((v) => v / n);
}

// ============================================================================
//  2. LETÁKY – MODELY, KTORÉ V KATALÓGU NIE SÚ
// ============================================================================

/** Vlastné obrázky po dekoroch v src/assets/modely: šírka 560 px, ako z `priprav-podklady.mjs`. */
const SIRKA_VLASTNYCH = 560;
const KVALITA_VLASTNYCH = 88;

/**
 * Dvere z letákov predajne (1414 × 2000 px). Súradnice sú v bodoch letáka.
 *
 *   vyrez    – samotné krídlo; tieň, pánty a susedné dvere ostávajú vonku
 *   zaplaty  – čo na krídle prekáža (nálepka s názvom dekoru, cenovka) a čím sa to prekryje:
 *                zvislo        – povrchom nad a pod záplatou (nálepka na zvislej kresbe dreva)
 *                zhora         – povrchom nad záplatou (cenovka v dolnom rohu hladkých dverí)
 *                sprava, zlava – povrchom vedľa záplaty
 *                oproti        – tým istým miestom z druhej polovice krídla (súmerné dvere);
 *                                `posun` posunie zdroj zvislo, aby sa vyhol kľučke
 *              `makko` je šírka plynulého prechodu na okraji záplaty v bodoch – jedno číslo,
 *              alebo [na zvislých okrajoch, na vodorovných okrajoch]; prechod musí ležať
 *              mimo nálepky či cenovky, inak by cez neho presvitala
 *   zrkadlit – krídlo má na letáku kľučku vpravo
 *   ciel     – 'katalog' = src/assets/katalog/modely/<model>.webp (výška 800 px)
 *              'vlastne' = src/assets/modely/<model>--<dekor>.webp (šírka 560 px)
 *
 * Kľučky sú na všetkých krídlach celé, žiadna záplata sa ich nedotýka.
 */
const LETAKOVE = [
  {
    // Kľučka je vľavo. Nálepka „DUB WOTAN“ leží na hladkej ploche pri pravom okraji; cenovka na krídle nie je.
    model: 'Iza pokoj', letak: 1, dekor: 'dub wotan', ciel: 'katalog',
    vyrez: { left: 420, top: 1268, width: 278, height: 651 },
    zaplaty: [{ co: 'nálepka', typ: 'zvislo', x: 639, y: 1475, w: 47, h: 227, makko: 2 }],
  },
  {
    // Rámové súmerné dvere. Nálepka „DUB PREMIUM (GRANDSON)“ zakrýva skoro celý ľavý zvislý rám,
    // nad ňou a pod ňou je ho málo – prekryje sa preto pravým rámom (v dvoch častiach, aby sa
    // zdroj vyhol kľučke). Cenovka v pravom dolnom rohu sa prekryje ľavým dolným rohom.
    model: 'Negra PP', letak: 3, dekor: 'dub premium (Grandson)', ciel: 'katalog', zrkadlit: true,
    vyrez: { left: 145, top: 384, width: 268, height: 632 },
    zaplaty: [
      // Druhá časť sa začína prechodom v už zaplátanej prvej časti (a prekryje jej dolný prechod).
      { co: 'nálepka', typ: 'oproti', x: 151, y: 480, w: 35, h: 216, posun: -32, makko: [2, 10] },
      { co: 'nálepka', typ: 'oproti', x: 151, y: 676, w: 35, h: 228, posun: 44, makko: [2, 10] },
      { co: 'cenovka', typ: 'oproti', x: 341, y: 948, w: 72, h: 68, makko: [8, 10] },
    ],
  },
  {
    // Vstupné dvere do bytu, dva dekory vedľa seba. Hladké krídlo so zvislou kresbou.
    model: 'Classic 1', letak: 3, dekor: 'dub san remo', ciel: 'vlastne', zrkadlit: true,
    vyrez: { left: 177, top: 1294, width: 258, height: 616 },
    zaplaty: [
      { co: 'nálepka', typ: 'zvislo', x: 186, y: 1514, w: 36, h: 182, makko: 2 },
      { co: 'cenovka', typ: 'zhora', x: 340, y: 1808, w: 95, h: 102, makko: 2 },
    ],
  },
  {
    model: 'Classic 1', letak: 3, dekor: 'colum tmavý', ciel: 'vlastne', zrkadlit: true,
    vyrez: { left: 546, top: 1296, width: 261, height: 617 },
    zaplaty: [
      { co: 'nálepka', typ: 'zvislo', x: 558, y: 1525, w: 34, h: 174, makko: 2 },
      { co: 'cenovka', typ: 'zhora', x: 712, y: 1811, w: 95, h: 102, makko: 2 },
    ],
  },
  {
    // Rámové súmerné dvere. Nálepka „DUB EVOKE“ je celá na ľavom zvislom ráme.
    model: 'Auri', letak: 4, dekor: 'dub evoke', ciel: 'katalog', zrkadlit: true,
    vyrez: { left: 586, top: 1080, width: 253, height: 598 },
    zaplaty: [
      { co: 'nálepka', typ: 'zvislo', x: 595, y: 1302, w: 35, h: 148, makko: 2 },
      { co: 'cenovka', typ: 'oproti', x: 763, y: 1611, w: 76, h: 67, makko: [8, 10] },
    ],
  },
  {
    // Biele dvere s vodorovnými drážkami (začínajú 16 bodov od okraja). Nálepka „BIELY LAK“
    // zakrýva začiatok jednej drážky: vpravo od začiatku drážky sa prekryje povrchom sprava
    // (drážka tak pokračuje), vľavo od neho povrchom zľava.
    model: 'Binito 20', letak: 4, dekor: 'biely lak', ciel: 'katalog', zrkadlit: true,
    vyrez: { left: 222, top: 1079, width: 256, height: 599 },
    zaplaty: [
      { co: 'nálepka', typ: 'sprava', x: 238, y: 1309, w: 25, h: 128, makko: 2 },
      { co: 'nálepka', typ: 'zlava', x: 232, y: 1309, w: 6, h: 128, makko: 2 },
      { co: 'cenovka', typ: 'oproti', x: 400, y: 1608, w: 78, h: 70, makko: [8, 10] },
    ],
  },
];

/**
 * Prekryje obdĺžnik povrchom toho istého krídla – zrkadlovo cez zvolenú hranu, alebo
 * tým istým miestom z druhej polovice krídla. (Postup z `priprav-podklady.mjs`,
 * doplnený o typ „oproti“.) `o` je obrázok RGB.
 */
function zaplataj(o, { typ, x, y, w, h, makko = 0, posun = 0 }) {
  const x0 = zovri(x, 0, o.width - 1);
  const x1 = zovri(x + w - 1, 0, o.width - 1);
  const y0 = zovri(y, 0, o.height - 1);
  const y1 = zovri(y + h - 1, 0, o.height - 1);
  const zdroj = Buffer.from(o.data);
  const bod = (bx, by) => (zovri(by, 0, o.height - 1) * o.width + zovri(bx, 0, o.width - 1)) * 3;
  const [makkoX, makkoY] = Array.isArray(makko) ? makko : [makko, makko];

  for (let yy = y0; yy <= y1; yy++) {
    for (let xx = x0; xx <= x1; xx++) {
      let a;
      let b = null;
      let podielB = 0;
      if (typ === 'zhora') a = bod(xx, y0 - 1 - (yy - y0));
      else if (typ === 'zlava') a = bod(x0 - 1 - (xx - x0), yy);
      else if (typ === 'sprava') a = bod(x1 + 1 + (x1 - xx), yy);
      else if (typ === 'oproti') a = bod(o.width - 1 - xx, yy + posun);
      else {
        // zvislo: zhora aj zdola, v strede plynulý prechod
        a = bod(xx, y0 - 1 - (yy - y0));
        b = bod(xx, y1 + 1 + (y1 - yy));
        podielB = y0 === 0 ? 1 : y1 === o.height - 1 ? 0 : hladko(0.38, 0.62, (yy - y0) / Math.max(1, y1 - y0));
      }
      // Plynulý prechod na tých okrajoch záplaty, kde povrch nenadväzuje sám (nie na hranách krídla).
      let krytie = 1;
      const prechod = (vzdialenost, sirka) => {
        if (sirka > 0) krytie = Math.min(krytie, (vzdialenost + 1) / (sirka + 1));
      };
      if (typ !== 'zlava' && typ !== 'sprava') {
        if (x0 > 0) prechod(xx - x0, makkoX);
        if (x1 < o.width - 1) prechod(x1 - xx, makkoX);
      }
      if (typ === 'zlava' || typ === 'sprava' || typ === 'oproti') {
        if (y0 > 0) prechod(yy - y0, makkoY);
        if (y1 < o.height - 1) prechod(y1 - yy, makkoY);
      }
      const ciel = (yy * o.width + xx) * 3;
      for (let k = 0; k < 3; k++) {
        const nova = b === null ? zdroj[a + k] : zdroj[a + k] * (1 - podielB) + zdroj[b + k] * podielB;
        o.data[ciel + k] = Math.round(zdroj[ciel + k] * (1 - krytie) + nova * krytie);
      }
    }
  }
}

/** Svetlé dvere (biela): nálepku a cenovku na nich prezradí čierne písmo, na dreve biela plocha. */
function jeSvetle(o) {
  const jasy = [];
  for (let i = 0; i < o.data.length; i += 3 * 37) jasy.push(Math.min(o.data[i], o.data[i + 1], o.data[i + 2]));
  jasy.sort((a, b) => a - b);
  return jasy[Math.floor(jasy.length / 2)] > 185;
}

/** Koľko bodov v okolí záplaty ešte vyzerá ako nálepka alebo cenovka (kontrola po zaplátaní). */
function zvysky(o, svetle, { x, y, w, h }) {
  const OKOLIE = 2;
  let n = 0;
  for (let yy = Math.max(0, y - OKOLIE); yy < Math.min(o.height, y + h + OKOLIE); yy++) {
    for (let xx = Math.max(0, x - OKOLIE); xx < Math.min(o.width, x + w + OKOLIE); xx++) {
      const i = (yy * o.width + xx) * 3;
      const min = Math.min(o.data[i], o.data[i + 1], o.data[i + 2]);
      const max = Math.max(o.data[i], o.data[i + 1], o.data[i + 2]);
      if (svetle ? max < 105 : min > 198 && max - min < 32) n++;
    }
  }
  return n;
}

async function modelyZLetakov(subor, modely, hlasenia) {
  const podlaId = new Map(modely.map((m) => [m.id, m]));
  const vyskyVlastnych = new Map();
  const vysledky = [];

  for (const d of LETAKOVE) {
    const id = slug(d.model);
    const model = podlaId.get(id);
    const nazovLetaka = subor.zdroje[`L${d.letak}`]?.nazov;
    if (!model || !nazovLetaka) {
      hlasenia.push(`Leták ${d.letak}: model ${d.model} alebo zdroj L${d.letak} v dátach nie je – obrázok sa nevyrobil.`);
      continue;
    }
    const dekorModelu = model.ponuky.flatMap((p) => p.dekory).find((dekor) => dekor.nazov === d.dekor);
    if (!dekorModelu) hlasenia.push(`${d.model} (leták ${d.letak}): dekor „${d.dekor}“ model podľa dát nemá.`);

    const { data, info } = await sharp(path.join(LETAKY, `NOva_akcia_${d.letak}.jpg`))
      .extract(d.vyrez)
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    let o = { data, width: info.width, height: info.height, kanaly: 3 };
    const svetle = jeSvetle(o);

    const zaplaty = d.zaplaty.map((z) => ({ ...z, x: z.x - d.vyrez.left, y: z.y - d.vyrez.top }));
    for (const z of zaplaty) zaplataj(o, z);
    for (const z of zaplaty) {
      const n = zvysky(o, svetle, z);
      if (n > 3) hlasenia.push(`${d.model} – ${d.dekor} (leták ${d.letak}): po zaplátaní (${z.co}) ostalo ${n} podozrivých bodov – pozri kontrolný hárok.`);
    }
    if (d.zrkadlit) o = zrkadlo(o);
    if (stranaKlucky(o) === 'vpravo') hlasenia.push(`${d.model} (leták ${d.letak}): kľučka vyzerá byť vpravo – skontroluj „zrkadlit“.`);

    const upravy = [...new Set(d.zaplaty.map((z) => z.co))].join(' a ');
    const spolocne = {
      id,
      nazov: model.nazov,
      zdroj: nazovLetaka,
      zdrojPx: `${o.width}×${o.height}`,
      vyskaZdroja: o.height,
      zrkadlene: Boolean(d.zrkadlit),
      upravy: `prekrytá ${upravy}`,
      ciel: d.ciel,
    };

    if (d.ciel === 'vlastne') {
      if (!dekorModelu) continue;
      // Všetky dekory jedného modelu majú presne rovnaký rozmer.
      if (!vyskyVlastnych.has(id)) vyskyVlastnych.set(id, Math.round((SIRKA_VLASTNYCH * o.height) / o.width));
      const ciel = path.join(CIEL_VLASTNE, `${id}--${dekorModelu.id}.webp`);
      await sharp(o.data, { raw: { width: o.width, height: o.height, channels: 3 } })
        .resize({ width: SIRKA_VLASTNYCH, height: vyskyVlastnych.get(id), fit: 'fill', kernel: 'lanczos3' })
        .sharpen({ sigma: 0.7 })
        .webp({ quality: KVALITA_VLASTNYCH })
        .toFile(ciel);
      vysledky.push({ ...spolocne, dekor: d.dekor, subor: ciel });
    } else {
      const ciel = path.join(CIEL_MODELY, `${id}.webp`);
      await ulozDvere(o, ciel, { doostrit: true });
      vysledky.push({ ...spolocne, dekor: dekorModelu ? d.dekor : null, subor: ciel });
    }
  }
  return vysledky;
}

// ============================================================================
//  3. VZORKY DEKOROV
// ============================================================================

/**
 * Ponuky farieb v Akciovom katalógu. Pri každej dlaždici je vpravo názov dekoru
 * (prvý riadok slovensky, druhý česky). `oblast` [x0, y0, x1, y1] je časť strany
 * (body, y zhora), v ktorej je nadpis skupiny aj jej dlaždice – tie isté názvy
 * (biela, sivá, fjord…) sa totiž na s. 33 opakujú vo viacerých skupinách.
 * Dekor sa hľadá podľa názvu; pri Invade musí sedieť aj kód napísaný cez dlaždicu.
 */
const PONUKY_FARIEB = [
  { paleta: 'erkado-greko', strana: 17, nadpis: 'Greko:', oblast: [10, 95, 121, 440] },
  { paleta: 'erkado-premium', strana: 17, nadpis: 'Premium:', oblast: [121, 95, 262, 440] },
  { paleta: 'erkado-st-cpl', strana: 17, nadpis: 'ST CPL:', oblast: [262, 95, 520, 440] },

  { paleta: 'invado-enduro', strana: 23, nadpis: 'ENDURO/ENDURO 3D/ ENDURO PLUS:', oblast: [10, 68, 255, 380] },
  { paleta: 'invado-laminolack', strana: 23, nadpis: 'LAMINOLACK:', oblast: [400, 68, 590, 520] },
  // Skladové dekory Invado (s. 7) sa v ponuke farieb volajú trochu inak, kód majú ten istý.
  { paleta: 'invado-sklad', strana: 23, podlaKodu: true, oblast: [10, 68, 590, 520] },

  { paleta: 'porta-1-traditional', strana: 33, nadpis: '(1) TRADITIONAL-FÓLIA:', oblast: [10, 68, 158, 172] },
  { paleta: 'porta-2-traditional', strana: 33, nadpis: '(2) TRADITIONAL:', oblast: [10, 172, 158, 304] },
  { paleta: 'porta-3-traditional-laminat', strana: 33, nadpis: '(3)TRADITIONAL-LAMINÁT CPL:', oblast: [10, 304, 158, 440] },
  { paleta: 'porta-1-rustic', strana: 33, nadpis: '(1) RUSTIC-FÓLIA:', oblast: [158, 68, 286, 258] },
  { paleta: 'porta-2-rustic', strana: 33, nadpis: '(2) RUSTIC:', oblast: [158, 258, 286, 360] },
  { paleta: 'porta-3-rustic-laminat', strana: 33, nadpis: '(3) RUSTIC:', oblast: [158, 360, 286, 410] },
  { paleta: 'porta-2-modern', strana: 33, nadpis: '(2) MODERN:', oblast: [286, 68, 421, 230] },
  { paleta: 'porta-3-modern-laminat', strana: 33, nadpis: '(3) MODERN-LAMINÁT CPL:', oblast: [286, 230, 421, 334] },
  { paleta: 'porta-2-uni-lak', strana: 33, nadpis: '-LAK UV PREMIUM:', oblast: [286, 334, 421, 393] },
  { paleta: 'porta-1-uni', strana: 33, nadpis: '(1) UNI KOLORY- FÓLIA:', oblast: [286, 393, 421, 525] },
  { paleta: 'porta-2-uni-soft-cpl', strana: 33, nadpis: '(2)UNI KOLORY-SOFT CPL:', oblast: [421, 68, 590, 230] },
  // Katalóg túto skupinu na s. 33 čísluje (2), na s. 24 (3).
  { paleta: 'porta-3-uni-lak-plus', strana: 33, nadpis: '(2)UNI KOLORY-LAK UV PREMIUM PLUS:', oblast: [421, 230, 590, 362] },
  { paleta: 'porta-3-uni-laminat', strana: 33, nadpis: '(3) UNI KOLORY-LAMINÁT CPL:', oblast: [421, 362, 590, 468] },
];

/**
 * Dekory, ktoré v ponuke farieb na s. 33 chýbajú, ale katalóg ich ukazuje dlaždicou
 * v bočnom stĺpci strany. `napis` je text napísaný cez dlaždicu, `pod` text tesne pod ňou.
 */
const DLAZDICE_PRI_MODELOCH = [
  { paleta: 'porta-2-modern', dekor: 'dub Hawana', strana: 31, napis: 'dub Hawana' },
  { paleta: 'porta-2-uni-soft-cpl', dekor: 'grafit matný', strana: 31, napis: 'grafit matný' },
  { paleta: 'porta-sklad-laminat', dekor: 'biela', strana: 10, napis: 'platí pre CPL 1.1', pod: 'biela' },
];

/**
 * Defendoor v Akciovom katalógu nie je – vzorky sú zo vzorkovníka na webe výrobcu
 * (stiahnuté v podklady/z-webov-vyrobcov/defendoor, pozri ZDROJE-OBRAZKOV.md).
 * „dub san remo“ sa farbou aj kresbou zhoduje s krídlom Classic 1 na letáku 3.
 * „dub premium (Grandson)“ na webe výrobcu (Dąb Premium 468) je zreteľne tmavší než
 * krídlo Negra PP na letáku – tá vzorka sa preto berie z letáka (nižšie).
 */
const VZORKY_Z_WEBU = {
  paleta: 'defendoor',
  zdroj: 'web Defendoor',
  subory: {
    'biela': 'defendoor/dekor-bialy-048.png',
    'dub wotan': 'defendoor/dekor-dab-wotan-385.png',
    'colum tmavý': 'defendoor/dekor-ciemny-colium-363.png',
    'dub sonoma': 'defendoor/dekor-dab-sonoma-277.png',
    'dub halifax': 'defendoor/dekor-dab-halifax-466.png',
    'kašmír premium': 'defendoor/dekor-kaszmir-premium-486.png',
    'dub san remo': 'defendoor/dekor-dab-san-remo-306.png',
  },
};

/** Čistá plocha krídla na letáku (bez nálepky, drážok, pásikov a kľučky). Súradnice v bodoch letáka. */
const VZORKY_Z_LETAKOV = [
  // Negra PP: výplň medzi horným priečnikom a prvým svetlým pásikom.
  { paleta: 'defendoor', dekor: 'dub premium (Grandson)', letak: 3, vyrez: { left: 239, top: 433, width: 78, height: 78 } },
  // Auri: druhé pole výplne.
  { paleta: 'dre', dekor: 'dub evoke', letak: 4, vyrez: { left: 667, top: 1283, width: 90, height: 90 } },
  // Binito 20: plocha medzi prvou a druhou drážkou.
  { paleta: 'dre', dekor: 'biely lak', letak: 4, vyrez: { left: 300, top: 1210, width: 90, height: 90 } },
];

/** Svet dverí: vzorky už existujú pri modeli Larisa (`priprav-podklady.mjs` ich vyrezal z Katalógu skladoviek). */
const VZORKY_SVET_DVERI = { paleta: 'svetdveri', model: 'larisa' };

/** Dlaždica s dekorom: malý ležatý obrázok (v ponukách farieb 42,6 × 22,5 bodu, v bočných stĺpcoch do 64 × 34). */
const jeDlazdica = (obr) => {
  const sirka = obr.viditelne.x1 - obr.viditelne.x0;
  const vyska = obr.viditelne.y1 - obr.viditelne.y0;
  return sirka >= 30 && sirka <= 80 && vyska >= 15 && vyska <= 45;
};

/**
 * Štvorcová vzorka z vloženého obrázka dlaždice, okolo stredu jej viditeľnej časti.
 * Berie sa priamo z bodov obrázka – kódy a názvy, ktoré katalóg cez dlaždice píše,
 * v nich nie sú. Strana štvorca je dlhšia strana dlaždice (obrázok pod orezom
 * pokračuje), najviac však toľko, koľko má obrázok sám. Funguje aj pre obrázky,
 * ktoré sú na strane otočené.
 */
async function vzorkaZDlazdice(strana, obr) {
  const p = naBielu(await pixely(strana, obr.id));
  const { viditelne: v, ram: r, m } = obr;
  const OKRAJ = 0.04;
  const sirkaRamu = (r.x1 - r.x0) * (1 - 2 * OKRAJ);
  const vyskaRamu = (r.y1 - r.y0) * (1 - 2 * OKRAJ);
  const s = Math.min(Math.max(v.x1 - v.x0, v.y1 - v.y0), sirkaRamu, vyskaRamu);
  const stredX = (r.x0 + r.x1) / 2;
  const stredY = (r.y0 + r.y1) / 2;
  const cx = zovri((v.x0 + v.x1) / 2, stredX - (sirkaRamu - s) / 2, stredX + (sirkaRamu - s) / 2);
  const cy = zovri((v.y0 + v.y1) / 2, stredY - (vyskaRamu - s) / 2, stredY + (vyskaRamu - s) / 2);

  // Bod strany → bod obrázka (opačná matica; v jednotkovom štvorci obrázka je y zdola).
  const det = m[0] * m[3] - m[1] * m[2];
  const naObrazok = (x, y) => {
    const dx = x - m[4];
    const dy = y - m[5];
    const u = (m[3] * dx - m[2] * dy) / det;
    const w = (-m[1] * dx + m[0] * dy) / det;
    return [u * p.width - 0.5, (1 - w) * p.height - 0.5];
  };
  const N = VZORKA * 2;
  const data = Buffer.alloc(N * N * 3);
  const bod = (x, y, k) => p.data[(zovri(y, 0, p.height - 1) * p.width + zovri(x, 0, p.width - 1)) * 3 + k];
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const [fx, fy] = naObrazok(cx - s / 2 + ((i + 0.5) / N) * s, cy - s / 2 + ((j + 0.5) / N) * s);
      const x0 = Math.floor(fx);
      const y0 = Math.floor(fy);
      const tx = fx - x0;
      const ty = fy - y0;
      for (let k = 0; k < 3; k++) {
        const hore = bod(x0, y0, k) * (1 - tx) + bod(x0 + 1, y0, k) * tx;
        const dole = bod(x0, y0 + 1, k) * (1 - tx) + bod(x0 + 1, y0 + 1, k) * tx;
        data[(j * N + i) * 3 + k] = Math.round(hore * (1 - ty) + dole * ty);
      }
    }
  }
  // Koľko bodov zdroja pripadá na stranu vzorky (malé číslo = vzorka je zväčšená a mäkká).
  const hustota = Math.min(p.width / Math.hypot(m[0], m[1]), p.height / Math.hypot(m[2], m[3]));
  return { obrazok: sharp(data, { raw: { width: N, height: N, channels: 3 } }), zdrojPx: Math.round(s * hustota) };
}

/**
 * Vyrobí vzorky všetkých dekorov všetkých paliet. Vráti zoznam hotových vzoriek
 * [{ paleta, nazov, id, subor, zdroj, zdrojPx }].
 */
async function vzorkyDekorov(subor, hlasenia) {
  await mkdir(CIEL_VZORKY, { recursive: true });
  const nazovKatalogu = subor.zdroje.AK.nazov;
  const hotove = [];
  const dekorPalety = (paleta, nazov) => (subor.palety[paleta] ?? []).find((d) => d.nazov === nazov);

  /** `obrazok` je sharp so štvorcovým (alebo skoro štvorcovým) obrázkom čistej plochy dekoru. */
  const uloz = async (obrazok, paleta, dekor, zdroj, zdrojPx) => {
    const id = dekor.id ?? slug(dekor.nazov);
    const ciel = path.join(CIEL_VZORKY, `${paleta}--${id}.webp`);
    if (hotove.some((h) => h.subor === ciel)) {
      hlasenia.push(`Vzorka ${paleta} / ${dekor.nazov} sa vyrába dvakrát – druhý zdroj (${zdroj}) sa nepoužil.`);
      return;
    }
    await obrazok
      .flatten({ background: '#ffffff' })
      .resize(VZORKA, VZORKA, { fit: 'cover', kernel: 'lanczos3' })
      .webp({ quality: 88 })
      .toFile(ciel);
    hotove.push({ paleta, nazov: dekor.nazov, id, subor: ciel, zdroj, zdrojPx });
  };

  // --- ponuky farieb a bočné stĺpce v katalógu ---
  const pdf = await otvorPdf(KATALOG);
  const strany = new Map();
  const nacitaj = async (cislo) => {
    if (!strany.has(cislo)) {
      const strana = await pdf.getPage(cislo);
      const obrazky = await obrazkyStrany(strana);
      const texty = (await textyStrany(strana)).filter((t) => t.uhol === 0);
      const text = (zoznam) => zoznam.sort((a, b) => a.y - b.y || a.x - b.x).map((t) => t.text);
      const dlazdice = obrazky
        .filter((obr, poradie) => jeDlazdica(obr) && !jePrekryty(obr, obrazky.slice(poradie + 1)))
        .map((obr) => {
          const v = obr.viditelne;
          const nadDlazdicou = (t) => t.x >= v.x0 - 2 && t.x < v.x1 - 2;
          return {
            obr,
            // názov vpravo od dlaždice: prvý riadok je slovenský
            nazov: text(texty.filter((t) => t.x > v.x1 - 2 && t.x < v.x1 + 22 && t.y > v.y0 - 2 && t.y < v.y1 + 8))[0] ?? '',
            napis: text(texty.filter((t) => nadDlazdicou(t) && t.y > v.y0 && t.y < v.y1 + 2)).join(' '),
            pod: text(texty.filter((t) => nadDlazdicou(t) && t.y >= v.y1 + 2 && t.y < v.y1 + 22)).join(' '),
          };
        });
      strany.set(cislo, { strana, texty, dlazdice });
    }
    return strany.get(cislo);
  };

  for (const ponuka of PONUKY_FARIEB) {
    const { strana, texty, dlazdice } = await nacitaj(ponuka.strana);
    const [x0, y0, x1, y1] = ponuka.oblast;
    const vOblasti = (x, y) => x >= x0 && x < x1 && y >= y0 && y < y1;
    if (ponuka.nadpis && !texty.some((t) => kluc(t.text) === kluc(ponuka.nadpis) && vOblasti(t.x, t.y))) {
      hlasenia.push(`s. ${ponuka.strana}: nadpis „${ponuka.nadpis}“ nie je na očakávanom mieste – vzorky palety ${ponuka.paleta} sa nevyrobili.`);
      continue;
    }
    const vSkupine = dlazdice.filter(({ obr: { viditelne: v } }) => vOblasti((v.x0 + v.x1) / 2, (v.y0 + v.y1) / 2));
    const pouzite = new Set();
    for (const dekor of subor.palety[ponuka.paleta] ?? []) {
      // Dekor, ktorý v ponuke farieb chýba, má dlaždicu v bočnom stĺpci inej strany (nižšie).
      if (DLAZDICE_PRI_MODELOCH.some((p) => p.paleta === ponuka.paleta && p.dekor === dekor.nazov)) continue;
      const najdene = vSkupine.filter((d) =>
        ponuka.podlaKodu ? Boolean(dekor.kod) && kluc(d.napis) === kluc(dekor.kod) : kluc(d.nazov) === kluc(dekor.nazov),
      );
      if (najdene.length !== 1) {
        hlasenia.push(`s. ${ponuka.strana}, ${ponuka.paleta}: dekor „${dekor.nazov}“ má v katalógu ${najdene.length} dlaždíc (má byť jedna) – vzorka sa nevyrobila.`);
        continue;
      }
      const dlazdica = najdene[0];
      if (!ponuka.podlaKodu && dekor.kod && kluc(dlazdica.napis) !== kluc(dekor.kod)) {
        hlasenia.push(`s. ${ponuka.strana}, ${ponuka.paleta}: pri dekore „${dekor.nazov}“ je v katalógu kód „${dlazdica.napis}“, v dátach ${dekor.kod} – vzorka sa nevyrobila.`);
        continue;
      }
      pouzite.add(dlazdica);
      const { obrazok, zdrojPx } = await vzorkaZDlazdice(strana, dlazdica.obr);
      await uloz(obrazok, ponuka.paleta, dekor, `${nazovKatalogu}, s. ${ponuka.strana}`, zdrojPx);
    }
    const navyse = vSkupine.filter((d) => !pouzite.has(d)).map((d) => d.nazov);
    if (!ponuka.podlaKodu && navyse.length) {
      hlasenia.push(`s. ${ponuka.strana}, skupina „${ponuka.nadpis}“: katalóg má navyše dekory, ktoré v palete ${ponuka.paleta} nie sú: ${navyse.join(', ')}.`);
    }
  }

  for (const pravidlo of DLAZDICE_PRI_MODELOCH) {
    const { strana, dlazdice } = await nacitaj(pravidlo.strana);
    const dekor = dekorPalety(pravidlo.paleta, pravidlo.dekor);
    const najdene = dlazdice.filter(
      (d) => kluc(d.napis) === kluc(pravidlo.napis) && (!pravidlo.pod || kluc(d.pod) === kluc(pravidlo.pod)),
    );
    if (!dekor || najdene.length !== 1) {
      hlasenia.push(`s. ${pravidlo.strana}: dlaždica „${pravidlo.napis}“ pre ${pravidlo.paleta} / ${pravidlo.dekor} sa nenašla jednoznačne (${najdene.length}) – vzorka sa nevyrobila.`);
      continue;
    }
    const { obrazok, zdrojPx } = await vzorkaZDlazdice(strana, najdene[0].obr);
    await uloz(obrazok, pravidlo.paleta, dekor, `${nazovKatalogu}, s. ${pravidlo.strana}`, zdrojPx);
  }
  await pdf.loadingTask.destroy();

  // --- vzorkovník z webu výrobcu ---
  for (const [nazov, cesta] of Object.entries(VZORKY_Z_WEBU.subory)) {
    const dekor = dekorPalety(VZORKY_Z_WEBU.paleta, nazov);
    const zdroj = path.join(WEBY, cesta);
    if (!dekor || !existsSync(zdroj)) {
      hlasenia.push(`Vzorka ${VZORKY_Z_WEBU.paleta} / ${nazov}: chýba dekor v dátach alebo súbor ${relativne(zdroj)}.`);
      continue;
    }
    const { width, height } = await sharp(zdroj).metadata();
    await uloz(sharp(zdroj), VZORKY_Z_WEBU.paleta, dekor, VZORKY_Z_WEBU.zdroj, Math.min(width, height));
  }

  // --- čistá plocha krídla na letáku ---
  for (const v of VZORKY_Z_LETAKOV) {
    const dekor = dekorPalety(v.paleta, v.dekor);
    if (!dekor) {
      hlasenia.push(`Vzorka ${v.paleta} / ${v.dekor}: dekor v dátach nie je.`);
      continue;
    }
    const vyrezany = await sharp(path.join(LETAKY, `NOva_akcia_${v.letak}.jpg`)).extract(v.vyrez).png().toBuffer();
    await uloz(sharp(vyrezany), v.paleta, dekor, subor.zdroje[`L${v.letak}`].nazov, Math.min(v.vyrez.width, v.vyrez.height));
  }

  // --- Svet dverí: hotové vzorky modelu Larisa ---
  for (const dekor of subor.palety[VZORKY_SVET_DVERI.paleta] ?? []) {
    const zdroj = path.join(KOREN, 'src', 'assets', 'vzorky', `${VZORKY_SVET_DVERI.model}--${dekor.id ?? slug(dekor.nazov)}.webp`);
    if (!existsSync(zdroj)) {
      hlasenia.push(`Vzorka ${VZORKY_SVET_DVERI.paleta} / ${dekor.nazov}: chýba ${relativne(zdroj)}.`);
      continue;
    }
    await uloz(sharp(zdroj), VZORKY_SVET_DVERI.paleta, dekor, `src/assets/vzorky (${VZORKY_SVET_DVERI.model})`, VZORKA);
  }

  return hotove;
}

/** Priemerná farba hotovej vzorky. */
async function farbaVzorky(cesta) {
  const { channels } = await sharp(cesta).removeAlpha().stats();
  return channels.slice(0, 3).map((k) => k.mean);
}

// ============================================================================
//  KONTROLNÉ HÁRKY
// ============================================================================

/** Hárok dlaždíc s dvojriadkovým popisom. `dlazdice`: [{ subor | obrazok, riadok1, riadok2, riadok3 }] */
async function harok(vystup, dlazdice, { vyska, naRiadok, sirkaBunky }) {
  const MEDZERA = 14;
  const POPIS = 50;
  const bunky = [];
  for (const d of dlazdice) {
    const { data, info } = await sharp(d.subor ?? d.obrazok)
      .flatten({ background: '#ff00ff' })
      .resize({ height: vyska, kernel: d.zvacsit ?? 'lanczos3' })
      .png()
      .toBuffer({ resolveWithObject: true });
    bunky.push({ ...d, data, sirka: info.width });
  }
  const riadky = [];
  for (let i = 0; i < bunky.length; i += naRiadok) riadky.push(bunky.slice(i, i + naRiadok));
  const sirka = MEDZERA + naRiadok * (sirkaBunky + MEDZERA);
  const vyskaHarku = MEDZERA + riadky.length * (vyska + POPIS + MEDZERA);
  const vrstvy = [];
  let svg = '';
  riadky.forEach((riadok, r) => {
    const y = MEDZERA + r * (vyska + POPIS + MEDZERA);
    riadok.forEach((b, s) => {
      const x = MEDZERA + s * (sirkaBunky + MEDZERA);
      vrstvy.push({ input: b.data, left: x, top: y });
      svg += `<text x="${x}" y="${y + vyska + 15}" font-family="Arial" font-size="14" font-weight="bold" fill="#000">${doXml(b.riadok1)}</text>`;
      svg += `<text x="${x}" y="${y + vyska + 31}" font-family="Arial" font-size="13" fill="${b.cervene ? '#b00020' : '#000'}">${doXml(b.riadok2)}</text>`;
      if (b.riadok3) svg += `<text x="${x}" y="${y + vyska + 45}" font-family="Arial" font-size="11" fill="#444">${doXml(b.riadok3)}</text>`;
    });
  });
  vrstvy.push({ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${sirka}" height="${vyskaHarku}">${svg}</svg>`), left: 0, top: 0 });
  await mkdir(path.dirname(vystup), { recursive: true });
  await sharp({ create: { width: sirka, height: vyskaHarku, channels: 3, background: '#c9ced4' } })
    .composite(vrstvy)
    .jpeg({ quality: 88 })
    .toFile(vystup);
}

async function harkyModelov(vysledky) {
  const NA_HAROK = 24;
  const subory = [];
  for (let i = 0; i < vysledky.length; i += NA_HAROK) {
    const cast = vysledky.slice(i, i + NA_HAROK);
    const vystup = path.join(CIEL_KONTROLA, `modely-${String(i / NA_HAROK + 1).padStart(2, '0')}.jpg`);
    await harok(
      vystup,
      cast.map((v) => ({
        subor: v.subor,
        riadok1: v.nazov,
        riadok2: v.dekor ?? '(dekor neurčený)',
        cervene: !v.dekor,
        riadok3: `${v.zdroj.replace(/^.*, s\. /, 's. ').replace('Leták Nová akcia', 'leták')} · ${v.zdrojPx}${v.zrkadlene ? ' · zrkadlené' : ''}`,
      })),
      { vyska: 430, naRiadok: 8, sirkaBunky: 215 },
    );
    subory.push(vystup);
  }
  return subory;
}

/** Dvere z letákov ešte raz, veľké – aby bolo vidno miesta po nálepke a cenovke. */
async function harokLetakov(zLetakov) {
  const vystup = path.join(CIEL_KONTROLA, 'letaky.jpg');
  await harok(
    vystup,
    zLetakov.map((v) => ({
      subor: v.subor,
      riadok1: `${v.nazov} – ${v.dekor ?? '(dekor neurčený)'}`,
      riadok2: `${v.zdroj}${v.zrkadlene ? ' · zrkadlené' : ''}`,
      riadok3: `${v.upravy} · ${relativne(v.subor)}`,
    })),
    { vyska: 1000, naRiadok: 6, sirkaBunky: 440 },
  );
  return vystup;
}

async function harkyVzoriek(vzorky) {
  const NA_HAROK = 40;
  const subory = [];
  for (let i = 0; i < vzorky.length; i += NA_HAROK) {
    const vystup = path.join(CIEL_KONTROLA, `vzorky-${String(i / NA_HAROK + 1).padStart(2, '0')}.jpg`);
    await harok(
      vystup,
      vzorky.slice(i, i + NA_HAROK).map((v) => ({
        subor: v.subor,
        riadok1: v.paleta,
        riadok2: v.nazov,
        riadok3: `${v.zdroj.replace(/^.*, s\. /, 's. ').replace('Leták Nová akcia', 'leták')} · zdroj ${v.zdrojPx} px`,
        zvacsit: 'nearest',
      })),
      { vyska: 192, naRiadok: 8, sirkaBunky: 200 },
    );
    subory.push(vystup);
  }
  return subory;
}

// ============================================================================
//  HLAVNÝ BEH
// ============================================================================

export async function katalogDvere() {
  const subor = JSON.parse(await readFile(path.join(KOREN, 'src', 'data', 'dvere.json'), 'utf8'));
  const modely = rozbal(subor);
  const hlasenia = [];

  await rm(CIEL_MODELY, { recursive: true, force: true });
  await rm(CIEL_VZORKY, { recursive: true, force: true });
  await rm(CIEL_KONTROLA, { recursive: true, force: true });

  // Letáky idú prvé: Classic 1 z nich dostane vlastné obrázky po dekoroch v src/assets/modely.
  const zLetakov = await modelyZLetakov(subor, modely, hlasenia);
  const letakoveDoKatalogu = zLetakov.filter((v) => v.ciel === 'katalog');

  // Modely, ktoré majú vlastné obrázky po dekoroch (src/assets/modely/<id>--<dekor>.webp), sa preskočia.
  const vlastne = new Set((await readdir(CIEL_VLASTNE)).filter((s) => s.endsWith('.webp')).map((s) => s.split('--')[0]));
  const potrebne = new Set(modely.filter((m) => !vlastne.has(m.id)).map((m) => m.id));
  const hladatVKatalogu = new Set([...potrebne].filter((id) => !letakoveDoKatalogu.some((v) => v.id === id)));
  const zKatalogu = await modelyZKatalogu(subor, modely, hladatVKatalogu, hlasenia);

  const vzorky = await vzorkyDekorov(subor, hlasenia);
  // V poradí paliet a dekorov z dát (tak sú aj na kontrolných hárkoch).
  const poradiePaliet = Object.keys(subor.palety);
  const miestoVzorky = (v) => poradiePaliet.indexOf(v.paleta) * 1000 + subor.palety[v.paleta].findIndex((d) => d.nazov === v.nazov);
  vzorky.sort((a, b) => miestoVzorky(a) - miestoVzorky(b));

  // Skladová strana 7: dekor dverí nie je napísaný, overí sa farbou – dvere musia byť
  // najbližšie k vzorke toho dekoru, ktorý je zapísaný v `SKLADOVE`.
  for (const v of zKatalogu.filter((z) => z.overPaletou && z.dekor)) {
    const vzdialenosti = [];
    for (const vzorka of vzorky.filter((vz) => vz.paleta === v.overPaletou)) {
      const farba = await farbaVzorky(vzorka.subor);
      vzdialenosti.push({ nazov: vzorka.nazov, d: Math.hypot(...farba.map((h, k) => h - v.farba[k])) });
    }
    vzdialenosti.sort((a, b) => a.d - b.d);
    if (vzdialenosti[0]?.nazov !== v.dekor) {
      hlasenia.push(`${v.nazov} (s. ${v.strana}): farbou sú dvere bližšie k dekoru „${vzdialenosti[0]?.nazov}“ než k zapísanému „${v.dekor}“ – zapísané ako neurčený.`);
      v.dekor = null;
    }
  }

  // Ktorý dekor je na obrázku a odkiaľ obrázok je – v poradí modelov z dát.
  const poradie = new Map(modely.map((m, i) => [m.id, i]));
  const vysledky = [...zKatalogu, ...letakoveDoKatalogu].sort((a, b) => poradie.get(a.id) - poradie.get(b.id));
  const data = {
    _poznamka:
      'Vyrába scripts/kroky/katalog-dvere.mjs – neupravujte ručne. „dekor“ je dekor, v ktorom sú dvere na obrázku src/assets/katalog/modely/<model>.webp; null znamená, že ho zdroj neuvádza alebo že sa v ňom model podľa dát nepredáva.',
    modely: Object.fromEntries(vysledky.map((v) => [v.id, { dekor: v.dekor, zdroj: v.zdroj }])),
  };
  await writeFile(CIEL_DATA, `${JSON.stringify(data, null, 2)}\n`);

  // Kontrolné hárky.
  const vlastneZLetakov = zLetakov.filter((v) => v.ciel === 'vlastne');
  const harky = [
    ...(await harkyModelov([...vysledky, ...vlastneZLetakov])),
    ...(zLetakov.length ? [await harokLetakov(zLetakov)] : []),
    ...(await harkyVzoriek(vzorky)),
  ];

  // Zhrnutie.
  const pocetDekorov = Object.values(subor.palety).reduce((n, paleta) => n + paleta.length, 0);
  const bezVzorky = Object.entries(subor.palety).flatMap(([paleta, dekory]) =>
    dekory
      .filter((d) => !existsSync(path.join(CIEL_VZORKY, `${paleta}--${d.id ?? slug(d.nazov)}.webp`)))
      .map((d) => `${paleta} / ${d.nazov}`),
  );
  const bezObrazka = modely.filter((m) => !vlastne.has(m.id) && !vysledky.some((v) => v.id === m.id));
  const bezDekoru = vysledky.filter((v) => !v.dekor);
  const maleDvere = vysledky.filter((v) => v.vyskaZdroja < 300);
  const maleVzorky = vzorky.filter((v) => v.zdrojPx < 48);

  console.log(`Obrázky modelov: ${vysledky.length} z ${potrebne.size} (z katalógu ${zKatalogu.length}, z letákov ${letakoveDoKatalogu.length}) → ${relativne(CIEL_MODELY)}`);
  if (vlastneZLetakov.length) console.log(`Vlastné obrázky po dekoroch z letákov: ${vlastneZLetakov.map((v) => relativne(v.subor)).join(', ')}`);
  console.log(`Modely bez obrázka (${bezObrazka.length}): ${bezObrazka.map((m) => m.nazov).join(', ') || '–'}`);
  console.log(`Modely s neurčeným dekorom (${bezDekoru.length}): ${bezDekoru.map((v) => v.nazov).join(', ') || '–'}`);
  console.log(`Vzorky dekorov: ${vzorky.length} z ${pocetDekorov} → ${relativne(CIEL_VZORKY)}`);
  console.log(`Dekory bez vzorky (${bezVzorky.length}): ${bezVzorky.join(', ') || '–'}`);
  console.log(`Dvere z malého zdroja (výška pod 300 px, ${maleDvere.length}): ${maleDvere.map((v) => `${v.nazov} ${v.zdrojPx}`).join(', ') || '–'}`);
  console.log(`Vzorky z malého zdroja (pod 48 px, ${maleVzorky.length}): ${maleVzorky.map((v) => `${v.paleta} / ${v.nazov} ${v.zdrojPx} px`).join(', ') || '–'}`);
  console.log(`Zapísané: ${relativne(CIEL_DATA)}`);
  if (hlasenia.length) console.log(`\nHlásenia:\n  ${hlasenia.join('\n  ')}`);
  console.log(`\nKontrolné hárky: ${harky.map(relativne).join(', ')}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await katalogDvere();
}
