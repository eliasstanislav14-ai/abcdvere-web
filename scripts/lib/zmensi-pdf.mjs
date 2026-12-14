/**
 * ZMENŠENIE PDF KATALÓGU bez viditeľnej straty kvality.
 *
 * Písmo, ceny, čiary a tabuľky sa nemenia vôbec. Menia sa len fotky: v katalógoch bývajú uložené
 * takmer bez kompresie. Rozlíšenie im ostáva, len sa uložia ako kvalitný JPEG (bez zmiešavania farieb).
 * Každá zmenšená fotka sa porovná s pôvodnou; keď sa líši viac, než je dovolené, skúsi sa vyššia
 * kvalita a keď nestačí ani tá, ostane pôvodná.
 *
 * Nakoniec sa overí, že nové PDF má rovnaký počet strán a na každej strane presne ten istý text.
 * Keď čokoľvek nesedí, vráti sa pôvodné PDF a dôvod.
 */
import { availableParallelism } from 'node:os';
import { deflateSync, inflateSync } from 'node:zlib';
import { decodePDFRawStream, PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFNumber, PDFRawStream, PDFRef, PDFString } from 'pdf-lib';
import sharp from 'sharp';
import { otvorPdf } from './pdf.mjs';

const M = (nazov) => PDFName.of(nazov);
/**
 * Kvality JPEG od najmenšieho súboru; použije sa prvá, ktorá prejde porovnaním. Pri 88 nebol 14. 12. 2026
 * na najťažších fotkách z katalógov (kresba dreva, jemný vzor fólie) rozdiel vidieť ani pri 4-násobnom zväčšení.
 */
const KVALITY = [88, 92, 95];
/**
 * Podobnosť jasu s pôvodnou fotkou (SSIM, 1 = rovnaká): v priemere a v najhorších miestach (1 % okienok).
 * Fotka, ktorá už je JPEG, sa ukladá znova, len keď je zbytočne veľká, a meria sa prísnejšie.
 */
const DOVOLENE = {
  surovy: { priemer: 0.93, najhorsie: 0.82, menejNez: 0.9 },
  jpeg: { priemer: 0.96, najhorsie: 0.88, menejNez: 0.85 },
};
const JPEG_BITOV_NA_BOD = 1.5;

/** Koľko zložiek má farba, alebo null, keď takému obrázku nerozumieme a necháme ho tak. */
function farba(context, hodnota) {
  const f = context.lookup(hodnota);
  if (f === M('DeviceRGB')) return { zloziek: 3 };
  if (f === M('DeviceGray')) return { zloziek: 1 };
  if (!(f instanceof PDFArray)) return null;
  const druh = context.lookup(f.get(0));
  if (druh === M('CalRGB')) return { zloziek: 3 };
  if (druh === M('CalGray')) return { zloziek: 1 };
  if (druh === M('ICCBased')) {
    const n = context.lookup(f.get(1))?.dict?.lookup(M('N'))?.asNumber();
    return n === 3 || n === 1 ? { zloziek: n } : null;
  }
  if (druh !== M('Indexed')) return null;
  const zaklad = farba(context, f.get(1));
  if (!zaklad || zaklad.paleta) return null;
  const tabulka = context.lookup(f.get(3));
  const paleta = tabulka instanceof PDFRawStream ? decodePDFRawStream(tabulka).decode()
    : tabulka instanceof PDFString || tabulka instanceof PDFHexString ? tabulka.asBytes() : null;
  return paleta && { zloziek: zaklad.zloziek, paleta, zaklad: f.get(1) };
}

const filter = (context, dict) => {
  const f = context.lookup(dict.get(M('Filter')));
  return f instanceof PDFArray ? (f.size() === 1 ? context.lookup(f.get(0)) : null) : f;
};

/** Obyčajné rozbalenie Flate aj s „predictorom“ (PNG filtre), ktorý PDF programy používajú. */
function rozbal(context, stream, sirkaRiadka, naBod) {
  const data = inflateSync(stream.contents);
  let p = context.lookup(stream.dict.get(M('DecodeParms')));
  if (p instanceof PDFArray) p = context.lookup(p.get(0));
  const predictor = p instanceof PDFDict ? (p.lookup(M('Predictor'))?.asNumber?.() ?? 1) : 1;
  if (predictor === 1) return data;
  if (predictor < 10) return null;
  const riadkov = Math.floor(data.length / (sirkaRiadka + 1));
  const von = Buffer.alloc(riadkov * sirkaRiadka);
  for (let r = 0; r < riadkov; r++) {
    const typ = data[r * (sirkaRiadka + 1)];
    for (let i = 0; i < sirkaRiadka; i++) {
      const x = data[r * (sirkaRiadka + 1) + 1 + i];
      const a = i >= naBod ? von[r * sirkaRiadka + i - naBod] : 0;
      const b = r > 0 ? von[(r - 1) * sirkaRiadka + i] : 0;
      const c = r > 0 && i >= naBod ? von[(r - 1) * sirkaRiadka + i - naBod] : 0;
      let k = 0;
      if (typ === 1) k = a;
      else if (typ === 2) k = b;
      else if (typ === 3) k = (a + b) >> 1;
      else if (typ === 4) {
        const q = a + b - c;
        const [pa, pb, pc] = [Math.abs(q - a), Math.abs(q - b), Math.abs(q - c)];
        k = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      von[r * sirkaRiadka + i] = x + k;
    }
  }
  return von;
}

/** Body obrázka tak, ako sú v PDF, alebo null, keď sa ho nemáme dotknúť. */
export async function body(context, stream) {
  const { dict } = stream;
  const cislo = (meno) => context.lookup(dict.get(M(meno)))?.asNumber?.();
  const [sirka, vyska] = [cislo('Width'), cislo('Height')];
  if (dict.get(M('ImageMask')) || cislo('BitsPerComponent') !== 8 || !sirka || !vyska || sirka * vyska < 4096) return null;
  // Priehľadnosť podľa presnej farby by JPEG pokazil.
  if (context.lookup(dict.get(M('Mask'))) instanceof PDFArray) return null;
  const f = farba(context, dict.get(M('ColorSpace')));
  const druh = filter(context, dict);
  if (!f) return null;
  const decode = context.lookup(dict.get(M('Decode')));
  if (decode && decode.asArray().some((n, i) => context.lookup(n).asNumber() !== (i % 2 ? (f.paleta ? 255 : 1) : 0))) return null;

  if (druh === M('DCTDecode') && !f.paleta) {
    if ((stream.contents.length * 8) / (sirka * vyska) < JPEG_BITOV_NA_BOD) return null;
    const obraz = sharp(stream.contents, { ignoreIcc: true, failOn: 'error' });
    const m = await obraz.metadata();
    if (m.width !== sirka || m.height !== vyska || m.channels !== f.zloziek) return null;
    return { ...f, sirka, vyska, jpeg: true, data: await obraz.toColourspace(f.zloziek === 1 ? 'b-w' : 'srgb').raw().toBuffer() };
  }
  if (druh !== M('FlateDecode')) return null;
  const naBod = f.paleta ? 1 : f.zloziek;
  let data = rozbal(context, stream, sirka * naBod, naBod);
  if (!data || data.length < sirka * vyska * naBod) return null;
  if (f.paleta) {
    const plne = Buffer.alloc(sirka * vyska * f.zloziek);
    for (let i = 0; i < sirka * vyska; i++) for (let z = 0; z < f.zloziek; z++) plne[i * f.zloziek + z] = f.paleta[data[i] * f.zloziek + z] ?? 0;
    data = plne;
  }
  return { ...f, sirka, vyska, jpeg: false, data: data.subarray(0, sirka * vyska * f.zloziek) };
}

/** Jas bodov – oko vníma kresbu a písmo podľa neho. */
function jas(data, zloziek) {
  if (zloziek === 1) return data;
  const von = Buffer.alloc(data.length / 3);
  for (let i = 0; i < von.length; i++) von[i] = (data[i * 3] * 77 + data[i * 3 + 1] * 150 + data[i * 3 + 2] * 29) >> 8;
  return von;
}

/** Podobnosť dvoch jednofarebných obrázkov (SSIM) po okienkach 8 × 8. */
export function podobnost(a, b, sirka, vyska) {
  const okna = [];
  for (let y = 0; y + 8 <= vyska; y += 8) {
    for (let x = 0; x + 8 <= sirka; x += 8) {
      let [sa, sb, saa, sbb, sab] = [0, 0, 0, 0, 0];
      for (let j = 0; j < 8; j++) {
        for (let i = (y + j) * sirka + x, k = 0; k < 8; k++, i++) {
          const p = a[i];
          const q = b[i];
          sa += p; sb += q; saa += p * p; sbb += q * q; sab += p * q;
        }
      }
      const [ma, mb] = [sa / 64, sb / 64];
      const [va, vb, kov] = [saa / 64 - ma * ma, sbb / 64 - mb * mb, sab / 64 - ma * mb];
      okna.push(((2 * ma * mb + 6.5) * (2 * kov + 58.5)) / ((ma * ma + mb * mb + 6.5) * (va + vb + 58.5)));
    }
  }
  if (okna.length === 0) return { priemer: 1, najhorsie: 1 };
  okna.sort((p, q) => p - q);
  return { priemer: okna.reduce((s, x) => s + x, 0) / okna.length, najhorsie: okna[Math.floor(okna.length / 100)] };
}

/** Skúsi fotku uložiť úspornejšie. Vráti JPEG, alebo null, keď má ostať pôvodná. */
async function zmensiObrazok(context, stream) {
  const o = await body(context, stream);
  if (!o) return null;
  const raw = { raw: { width: o.sirka, height: o.vyska, channels: o.zloziek } };
  const pravidlo = o.jpeg ? DOVOLENE.jpeg : DOVOLENE.surovy;
  const povodnyJas = jas(o.data, o.zloziek);
  for (const quality of KVALITY) {
    const jpeg = await sharp(o.data, raw).jpeg({ quality, mozjpeg: true, chromaSubsampling: '4:4:4' }).toBuffer();
    if (jpeg.length > stream.contents.length * pravidlo.menejNez) return null;
    const po = await sharp(jpeg).toColourspace(o.zloziek === 1 ? 'b-w' : 'srgb').raw().toBuffer();
    const p = podobnost(povodnyJas, jas(po, o.zloziek), o.sirka, o.vyska);
    if (p.priemer >= pravidlo.priemer && p.najhorsie >= pravidlo.najhorsie) return { jpeg, zaklad: o.zaklad, quality };
  }
  return null;
}

/** Úlohy naraz, ale len toľko, koľko má počítač jadier. */
async function naraz(ulohy, praca) {
  const rad = [...ulohy];
  await Promise.all(Array.from({ length: availableParallelism() }, async () => {
    for (let u = rad.shift(); u !== undefined; u = rad.shift()) await praca(u);
  }));
}

const textStran = async (bajty) => {
  const pdf = await otvorPdf(new Uint8Array(bajty));
  const strany = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const strana = await pdf.getPage(i);
    strany.push(JSON.stringify((await strana.getTextContent()).items.map((t) => [t.str, t.transform])));
    strana.cleanup();
  }
  await pdf.loadingTask?.destroy?.();
  return strany;
};

/**
 * Zmenší PDF. Vráti { bajty, zmensene, obrazkov, dovod } – keď sa zmenšiť nedá alebo sa to neoplatí,
 * `bajty` sú pôvodné a `dovod` hovorí prečo.
 */
export async function zmensiPdf(povodne) {
  const nechaj = (dovod) => ({ bajty: povodne, zmensene: false, obrazkov: 0, dovod });
  try {
    const pdf = await PDFDocument.load(povodne, { updateMetadata: false });
    const { context } = pdf;
    const metadataDokumentu = pdf.catalog.get(M('Metadata'));
    const streamy = context.enumerateIndirectObjects().filter(([, o]) => o instanceof PDFRawStream);
    // Masky určujú, kde je fotka priehľadná. Nechávajú sa presné, inak by okolo dverí vznikol okraj.
    const masky = new Set(streamy.flatMap(([, o]) => [o.dict.get(M('SMask')), o.dict.get(M('Mask'))]).filter((x) => x instanceof PDFRef));
    let obrazkov = 0;
    await naraz(streamy, async ([ref, stream]) => {
      const { dict } = stream;
      if (dict.get(M('Subtype')) === M('Image') && !masky.has(ref)) {
        const nove = await zmensiObrazok(context, stream).catch(() => null);
        if (nove) {
          const d = dict.clone(context);
          for (const meno of ['DecodeParms', 'Decode', 'Length']) d.delete(M(meno));
          d.set(M('Filter'), M('DCTDecode'));
          if (nove.zaklad) d.set(M('ColorSpace'), nove.zaklad);
          context.assign(ref, PDFRawStream.of(d, nove.jpeg));
          obrazkov++;
          return;
        }
      }
      // Zvyšok sa len zabalí tesnejšie, obsah ostáva bit po bite rovnaký.
      if (filter(context, dict) === M('FlateDecode')) {
        const tesne = (() => { try { return deflateSync(inflateSync(stream.contents), { level: 9 }); } catch { return null; } })();
        if (tesne && tesne.length < stream.contents.length) {
          const d = dict.clone(context);
          d.set(M('Length'), PDFNumber.of(tesne.length));
          context.assign(ref, PDFRawStream.of(d, tesne));
        }
      }
    });
    // Poznámky grafického programu pri jednotlivých obrázkoch a stranách (nie je ich vidno).
    for (const [, objekt] of context.enumerateIndirectObjects()) {
      const d = objekt instanceof PDFDict ? objekt : objekt instanceof PDFRawStream ? objekt.dict : null;
      const ref = d?.get(M('Metadata'));
      if (d === pdf.catalog || !(ref instanceof PDFRef) || ref === metadataDokumentu) continue;
      d.delete(M('Metadata'));
      context.delete(ref);
    }
    const bajty = Buffer.from(await pdf.save({ useObjectStreams: true, addDefaultPage: false, updateFieldAppearances: false }));
    if (bajty.length > povodne.length * 0.95) return nechaj('Úspora by bola menšia než 5 %.');
    const [pred, po] = [await textStran(povodne), await textStran(bajty)];
    if (pred.length !== po.length || pred.some((t, i) => t !== po[i])) return nechaj('Text v zmenšenom PDF nesedel s pôvodným.');
    return { bajty, zmensene: true, obrazkov, dovod: null };
  } catch (chyba) {
    return nechaj(`PDF sa nedalo spracovať (${chyba.message}).`);
  }
}
