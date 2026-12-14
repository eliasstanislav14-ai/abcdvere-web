/**
 * SPOJENIE OBRÁZKOV JPEG DO JEDNÉHO PDF – každý obrázok na vlastnú stranu A4, bez orezania.
 * Obrázky sa neprepočítavajú, vložia sa tak, ako sú. Netreba na to prehliadač ani knižnicu.
 */
const A4 = [595.28, 841.89];

/** obrazky: [{ data: Buffer, sirka, vyska, sivy }], nazov = titulok dokumentu. */
export function obrazkyDoPdf(obrazky, nazov) {
  const kusy = [Buffer.from('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n', 'latin1')];
  const zaciatky = [];
  let dlzka = kusy[0].length;
  const pridaj = (kus) => {
    kusy.push(kus);
    dlzka += kus.length;
  };
  const objekt = (cislo, telo, prud) => {
    zaciatky[cislo] = dlzka;
    pridaj(Buffer.from(`${cislo} 0 obj\n${telo}\n`, 'latin1'));
    if (prud) {
      pridaj(Buffer.from('stream\n'));
      pridaj(prud);
      pridaj(Buffer.from('\nendstream\n'));
    }
    pridaj(Buffer.from('endobj\n'));
  };
  const strana = (i) => 4 + i * 3;

  // Titulok v UTF-16, aby v ňom mohla byť diakritika.
  const titulok = Buffer.from(`﻿${nazov}`, 'utf16le').swap16().toString('hex').toUpperCase();
  objekt(1, '<< /Type /Catalog /Pages 2 0 R /Lang (sk) /ViewerPreferences << /DisplayDocTitle true >> >>');
  objekt(2, `<< /Type /Pages /Count ${obrazky.length} /Kids [${obrazky.map((_, i) => `${strana(i)} 0 R`).join(' ')}] >>`);
  objekt(3, `<< /Title <${titulok}> >>`);
  for (const [i, { data, sirka, vyska, sivy }] of obrazky.entries()) {
    const c = strana(i);
    const mierka = Math.min(A4[0] / sirka, A4[1] / vyska);
    const [s, v] = [sirka * mierka, vyska * mierka];
    const kresba = Buffer.from(`q ${s.toFixed(2)} 0 0 ${v.toFixed(2)} ${((A4[0] - s) / 2).toFixed(2)} ${((A4[1] - v) / 2).toFixed(2)} cm /O Do Q`);
    objekt(c, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${A4.join(' ')}] /Resources << /XObject << /O ${c + 2} 0 R >> >> /Contents ${c + 1} 0 R >>`);
    objekt(c + 1, `<< /Length ${kresba.length} >>`, kresba);
    objekt(c + 2, `<< /Type /XObject /Subtype /Image /Width ${sirka} /Height ${vyska} /ColorSpace /${sivy ? 'DeviceGray' : 'DeviceRGB'} /BitsPerComponent 8 /Filter /DCTDecode /Length ${data.length} >>`, data);
  }

  const tabulka = dlzka;
  const riadky = zaciatky.slice(1).map((z) => `${String(z).padStart(10, '0')} 00000 n \n`).join('');
  pridaj(Buffer.from(`xref\n0 ${zaciatky.length}\n0000000000 65535 f \n${riadky}trailer\n<< /Size ${zaciatky.length} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${tabulka}\n%%EOF\n`));
  return Buffer.concat(kusy);
}
