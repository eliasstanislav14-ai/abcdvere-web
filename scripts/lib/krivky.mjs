/**
 * OBKRESLENIE OBRÁZKA DO KRIVIEK (SVG)
 *
 * Z jednofarebného obrázka s priehľadným pozadím urobí jeden obrys v krivkách.
 * Používa sa na logo: majiteľ ho má len ako obrázok PNG (ZADANIE.md, kapitola 7).
 *
 * Postup: obrázok sa najprv dvakrát zväčší (vyhladené hrany tak určia polohu
 * okraja presnejšie než na celý bod), až potom sa obkreslí a obrys sa zmenší späť.
 */
import potrace from 'potrace';
import sharp from 'sharp';

const ZVACSENIE = 2;

/**
 * @param {string} zdroj cesta k PNG s priehľadným pozadím
 * @param {{ rohy?: number }} [volby] rohy: 0 = samé rohy, 1,3 = samé oblúky (predvolene 1)
 * @returns {Promise<{ sirka: number, vyska: number, cesta: string }>} rozmery a obrys (atribút „d“)
 */
export async function obkresli(zdroj, { rohy = 1, zvacsenie = ZVACSENIE, tolerancia = 0.4 } = {}) {
  const { width: sirka, height: vyska } = await sharp(zdroj).metadata();
  const { data, info } = await sharp(zdroj)
    .ensureAlpha()
    .extractChannel('alpha')
    .resize(sirka * zvacsenie, vyska * zvacsenie, { kernel: 'lanczos3' })
    .raw()
    .toBuffer({ resolveWithObject: true });

  // Tvar čierny na bielom: čím menej priehľadný bod, tým tmavší.
  const sede = Buffer.alloc(data.length);
  for (let i = 0; i < data.length; i++) sede[i] = 255 - data[i];
  const png = await sharp(sede, { raw: { width: info.width, height: info.height, channels: 1 } }).png().toBuffer();

  const obrys = await new Promise((hotovo, chyba) => {
    const kreslic = new potrace.Potrace({
      threshold: 128,
      turdSize: 20 * zvacsenie * zvacsenie, // škvrnky menšie ako 20 bodov nie sú súčasť loga
      alphaMax: rohy,
      optCurve: true,
      optTolerance: tolerancia,
    });
    kreslic.loadImage(png, (err) => (err ? chyba(err) : hotovo(kreslic.getPathTag())));
  });

  const surova = obrys.match(/\sd="([^"]+)"/)?.[1];
  if (!surova) throw new Error('Obkreslenie zlyhalo – vo výsledku chýba obrys.');

  // Obrys má len veľké písmená príkazov (M, L, C = presné súradnice), takže ho
  // stačí celý vydeliť zväčšením. Zaokrúhlenie na stotinu bodu.
  if (/[a-zHhVvSsQqTtAa]/.test(surova.replace(/[MLCZ]/g, ''))) {
    throw new Error('Obrys obsahuje nečakané príkazy – zmenšenie by ho pokazilo.');
  }
  const cesta = surova
    .replace(/-?\d+(\.\d+)?/g, (cislo) => String(Math.round((Number(cislo) / zvacsenie) * 100) / 100))
    .replace(/\s*,\s*/g, ' ')
    .replace(/\s*([MLCZ])\s*/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();

  return { sirka, vyska, cesta };
}

/** Hotový súbor SVG v jednej farbe (logo sa na webe vkladá ako obrázok). */
export function svgSubor({ sirka, vyska, cesta }, farba) {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${sirka}" height="${vyska}" viewBox="0 0 ${sirka} ${vyska}">` +
    `<path fill="${farba}" fill-rule="evenodd" d="${cesta}"/></svg>\n`
  );
}
