/**
 * KONTROLA PRE VYHĽADÁVAČE A AI NÁSTROJE (ZADANIE.md, kapitola 7)
 *
 * Web sa zostaví dvakrát – pre skúšobnú adresu aj pre abcdvere.com – a číta sa s vypnutými
 * skriptami, tak ako ho vidia roboty. Overuje titulky, popisy, indexovanie, mapu stránok,
 * robots.txt, presmerovania starých adries, stránku 404, štruktúrované dáta (či sedia
 * s tým, čo je na stránke vidieť) a ceny všetkých typov dverí. Nič sa neodosiela.
 *
 * Spustenie:  npm run kontrola-vyhladavace
 * Výstup:     snímky `vyhladavace-*.png` v test-vystupy/snimky/
 */
import { chromium, webkit } from 'playwright';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { firma } from '../src/data/firma.ts';
import { presmerovania } from '../src/data/presmerovania.ts';
import { skupiny } from '../src/data/skupiny.ts';
import { zostavBezZazemia } from './lib/bez-zazemia.mjs';
import { kontrolaRozlozenia } from './lib/rozlozenie.mjs';
import { spustServer } from './lib/server-dist.mjs';
import { SOFIA, TYPY } from './lib/typy-webu.mjs';

const KOREN = fileURLToPath(new URL('..', import.meta.url));
const SNIMKY = path.join(KOREN, 'test-vystupy', 'snimky');
const REZIMY = {
  github: { site: 'https://eliasstanislav14-ai.github.io', base: '/abcdvere-web/', indexovat: false },
  domena: { site: 'https://abcdvere.com', base: '/', indexovat: true },
};
/** Cena typu na karte: najnižšia za dekor, dvere skladom majú prednosť pred objednávkou. */
function cenyTypu(typ, lenSkladom) {
  const skladom = typ.varianty.filter((v) => v.skladom);
  const podlaDekoru = new Map();
  for (const v of lenSkladom || skladom.length > 0 ? skladom : typ.varianty) podlaDekoru.set(v.dekor, Math.min(v.cena, podlaDekoru.get(v.dekor) ?? Infinity));
  return [...podlaDekoru.values()];
}
const cisty = (text) => (text ?? '').replace(/[\s ⁠]+/g, ' ').trim();

let vPoriadku = 0;
const problemy = [];
function over(podmienka, popis, podrobnosti = '') {
  const detail = typeof podrobnosti === 'string' ? podrobnosti : JSON.stringify(podrobnosti);
  if (podmienka) vPoriadku++;
  else problemy.push(`${popis}${detail ? ` – ${detail}` : ''}`);
  console.log(`  ${podmienka ? '✓' : '!'} ${popis}${!podmienka && detail ? ` – ${detail}` : ''}`);
}

const prehliadac = await chromium.launch({ channel: 'chrome' });

async function skontrolujRezim(rezim) {
  const { site, base, indexovat } = REZIMY[rezim];
  console.log(`\n${site}${base}`);
  const DIST = zostavBezZazemia(rezim);
  const { server, adresa } = await spustServer(DIST, base);
  const kontext = await prehliadac.newContext({ javaScriptEnabled: false, locale: 'sk-SK' });
  const s = await kontext.newPage();
  const html = (cesta) => readFileSync(path.join(DIST, cesta, cesta.endsWith('.html') ? '' : 'index.html'), 'utf8');

  const mapa = readFileSync(path.join(DIST, 'sitemap.xml'), 'utf8');
  const stranky = [...mapa.matchAll(/<loc>(.*?)<\/loc>/g)].map(([, a]) => a);
  const vsetky = readdirSync(DIST, { recursive: true }).filter((f) => path.basename(f) === 'index.html').map((f) => path.dirname(f).replace(/^\.$/, ''));
  const maBytVMape = vsetky.filter((a) => !a.startsWith('sprava') && !presmerovania.some(({ stara }) => stara === a)).map((a) => `${site}${base}${a && `${a}/`}`);
  over(stranky.length === maBytVMape.length && maBytVMape.every((a) => stranky.includes(a)), `v mape stránok je všetkých ${maBytVMape.length} stránok a nič navyše`, { stranky, maBytVMape });
  const robots = readFileSync(path.join(DIST, 'robots.txt'), 'utf8');
  over(robots === `User-agent: *\nDisallow: ${base}sprava/\n\nSitemap: ${site}${base}sitemap.xml\n`, 'robots.txt zakazuje len správu a žiadneho robota neblokuje', robots);

  const titulky = [];
  const popisy = [];
  for (const url of stranky) {
    const cesta = url.slice(site.length + base.length);
    const nazov = cesta || 'úvod';
    await s.goto(adresa + cesta);
    const p = await s.evaluate(() => {
      const meta = (n) => document.querySelector(`meta[name="${n}"], meta[property="${n}"]`)?.content ?? '';
      return {
        titulok: document.title,
        popis: meta('description'),
        robots: meta('robots'),
        kanonicka: document.querySelector('link[rel=canonical]')?.href ?? '',
        og: ['og:title', 'og:description', 'og:url', 'og:image', 'og:site_name'].map(meta),
        h1: [...document.querySelectorAll('h1')].filter((h) => !h.closest('dialog')).length,
        bezAlt: [...document.images].filter((o) => !o.hasAttribute('alt')).length,
        ld: [...document.querySelectorAll('script[type="application/ld+json"]')].map((x) => x.textContent),
        text: document.body.innerText,
        paticka: document.querySelector('footer').innerText,
        omrvinky: document.querySelector('.omrvinky')?.innerText ?? '',
      };
    });
    titulky.push(p.titulok);
    popisy.push(p.popis);
    over(p.titulok.includes(`${firma.nazov}, Čapajevova`) && p.titulok.length <= 65, `${nazov}: titulok má celé meno firmy a nie je pridlhý`, `${p.titulok.length}: ${p.titulok}`);
    over(p.popis.includes(firma.nazov) && p.popis.includes(firma.telefon.text) && p.popis.length <= 165, `${nazov}: popis má meno, adresu a telefón`, `${p.popis.length}: ${p.popis}`);
    over(indexovat ? p.robots === '' && p.kanonicka === url : p.robots.includes('noindex') && p.kanonicka === '', `${nazov}: ${indexovat ? 'smie do vyhľadávačov, hlavná adresa je na doméne' : 'do vyhľadávačov nesmie'}`, p);
    over(p.og[0] === p.titulok && p.og[2] === url && p.og[3] === `${site}${base}zdielanie.jpg` && p.og[4] === firma.nazov, `${nazov}: údaje pri zdieľaní`, p.og);
    over(p.h1 === 1 && p.bezAlt === 0, `${nazov}: jeden hlavný nadpis, každý obrázok má popis`, { h1: p.h1, bezAlt: p.bezAlt });
    const paticka = cisty(p.paticka);
    over([firma.nazov, firma.adresa.sucasna.ulica, firma.telefon.text].every((t) => paticka.includes(t)), `${nazov}: v pätičke je meno, adresa a telefón`);

    // --- štruktúrované dáta musia sedieť s tým, čo je na stránke vidieť
    const uzly = p.ld.flatMap((t) => { const u = JSON.parse(t); return u['@graph'] ?? [u]; });
    const uzol = (typ) => uzly.find((u) => [u['@type']].flat().includes(typ));
    const f = uzol('LocalBusiness');
    const hodiny = f.openingHoursSpecification.map((h) => `${h.dayOfWeek.split('/').at(-1)} ${h.opens}-${h.closes}`).join();
    over(f.name === firma.nazov && f.telephone === '+421918729707' && paticka.includes(f.address.streetAddress) && paticka.includes(f.email) && f.geo && hodiny === 'Monday 10:00-15:00,Tuesday 09:00-15:00,Wednesday 09:00-15:00,Thursday 09:00-15:00,Friday 09:00-15:00' && paticka.includes('10:00 – 15:00') && paticka.includes('9:00 – 15:00'), `${nazov}: údaje o firme sedia s pätičkou`, f);
    over(!/aggregateRating|reviewRating/.test(p.ld.join()), `${nazov}: hodnotenie z Google v údajoch nie je`);
    const text = cisty(p.text);
    if (cesta) {
      const c = uzol('BreadcrumbList');
      over(cisty(p.omrvinky) === `Úvod / ${c?.itemListElement[1].name}` && c.itemListElement[1].item === url, `${nazov}: riadok „Úvod / …“ sedí s údajmi`, { vidno: p.omrvinky, c });
    } else {
      const otazky = uzol('FAQPage').mainEntity;
      const celyText = cisty(html('').replace(/<(script|style)[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, ' '));
      over(otazky.length === 6 && otazky.every((o) => celyText.includes(cisty(o.name)) && celyText.includes(cisty(o.acceptedAnswer.text))), 'úvod: otázky a odpovede sú v stránke aj v údajoch');
      over(uzol('WebSite').name === firma.nazov, 'úvod: názov webu je celé meno firmy');
    }
    if (cesta === 'bezpecnostne-dvere/') {
      const ceny = SOFIA.typy.flatMap((t) => t.riadky.flatMap((r) => r.ceny.map(([, c]) => c)));
      const { offers } = uzol('Product');
      over(offers.lowPrice === Math.min(...ceny) && offers.highPrice === Math.max(...ceny) && offers.offers.map((o) => o.price).join() === ceny.join() && offers.priceCurrency === 'EUR', 'SOFIA: v údajoch je celý cenník', offers);
      over(offers.offers.every((o) => text.includes(`${o.price} €`)), 'SOFIA: každá cena z údajov je na stránke vidieť');
    }
    if (cesta === 'skladom/') {
      const naSklade = TYPY.filter((t) => t.varianty.some((v) => v.skladom));
      const polozky = uzol('ItemList').itemListElement.map((x) => x.item);
      const zle = naSklade.filter((t) => {
        const ceny = cenyTypu(t, true);
        const d = polozky.find((x) => x.name.endsWith(` ${t.nazov}`));
        return !d || d.offers.lowPrice !== Math.min(...ceny) || d.offers.highPrice !== Math.max(...ceny);
      });
      over(polozky.length === naSklade.length && zle.length === 0, `skladom: v údajoch je všetkých ${naSklade.length} dverí skladom so správnymi cenami`, zle.map((t) => t.nazov));
      over(polozky.every((x) => !x.image || existsSync(path.join(DIST, x.image.slice(site.length + base.length)))), 'skladom: obrázky v údajoch existujú');
      const celyText = cisty(html(cesta).replace(/<(script|style)[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, ' '));
      const bezCeny = TYPY.filter((t) => t.id.startsWith('sofia-') === false).filter((t) => {
        const od = Math.min(...cenyTypu(t, false));
        // Typ z rodiny má cenu v názve miniatúry, model bez rodiny na karte pred názvom.
        return !celyText.includes(`${t.nazov}, ${{ plne: 'plné', presklene: 'presklené', vchodove: 'vchodové dvere do bytu' }[t.typ]}, od ${od} € s DPH`) && !new RegExp(`${od} € s DPH [^€]{0,60}${t.nazov.replace(/[.()]/g, '\\$&')} `).test(celyText);
      });
      over(bezCeny.length === 0, `skladom: robot bez skriptov nájde názov aj cenu všetkých ${TYPY.length} typov`, bezCeny.map((t) => t.nazov));
    }
  }
  over(new Set(titulky).size === titulky.length && new Set(popisy).size === popisy.length, 'každá stránka má vlastný titulok aj popis');

  // --- staré adresy
  const zle = presmerovania.filter(({ stara, ciel }) => {
    const obsah = html(stara);
    const [kam, kotva] = ciel.split('#');
    const cielStranky = html(kam);
    return !obsah.includes(`content="0; url=${base}${ciel}"`) || !obsah.includes(`href="${base}${ciel}"`) || (kotva && !cielStranky.includes(`id="${kotva}"`)) || obsah.includes('noindex') === indexovat;
  });
  over(presmerovania.length === 33 && zle.length === 0, 'všetkých 33 starých adries vedie na existujúce miesto nového webu', zle);
  const zive = await (await prehliadac.newContext()).newPage();
  const mimo = [];
  for (const { stara, ciel } of presmerovania) {
    await zive.goto(adresa + stara, { waitUntil: 'commit' });
    await zive.waitForURL((u) => !u.pathname.includes(`/${stara}`) || u.hash !== '', { timeout: 8000 }).catch(() => {});
    if (zive.url() !== adresa + ciel) mimo.push(`${stara} → ${zive.url()}`);
  }
  await zive.context().close();
  over(mimo.length === 0, 'v prehliadači sa zo starých adries naozaj prejde na nové', mimo);
  for (const rovnaka of ['', 'katalogy', 'ochrana-osobnych-udajov']) over(existsSync(path.join(DIST, rovnaka, 'index.html')), `stará adresa /${rovnaka} ostala rovnaká`);

  // --- 404
  const odpoved = await s.goto(`${adresa}nieco/co-tu/nie-je`);
  over(odpoved.status() === 404 && (await s.locator('h1').innerText()).includes('Tieto dvere nikam nevedú') && (await s.locator('meta[name=robots]').getAttribute('content')).includes('noindex'), 'neznáma adresa ukáže stránku 404');
  const odkazy = await s.locator('.uvod__dvere a').evaluateAll((a) => a.map((x) => new URL(x.href).pathname));
  over(odkazy.length === 4 && odkazy.every((a) => a.startsWith(base) && existsSync(path.join(DIST, a.slice(base.length), 'index.html'))), '404: štvoro dverí vedie na existujúce stránky', odkazy);
  await kontext.close();
  return { server, adresa };
}

const weby = [];
for (const rezim of Object.keys(REZIMY)) weby.push(await skontrolujRezim(rezim));

console.log('\nVzhľad stránky 404, riadku nad nadpisom a stránok skupín');
for (const [meno, jadro] of [['Chrome', prehliadac], ['Safari', await webkit.launch()]]) {
  for (const sirka of [360, 390, 768, 1440]) {
    const kontext = await jadro.newContext({ viewport: { width: sirka, height: sirka < 700 ? 780 : 900 }, deviceScaleFactor: sirka < 700 ? 2 : 1, locale: 'sk-SK', timezoneId: 'Europe/Bratislava' });
    for (const [cesta, nazov, koren] of [['nie-je', '404', 'main'], ['katalogy/', 'katalogy', 'main'], ['skladom/', 'skladom', '.omrvinky'], ['realizacie/', 'realizacie', 'main'], ['ochrana-osobnych-udajov/', 'ochrana', 'main'], ['', 'paticka', 'footer'], ...Object.entries(skupiny).map(([id, { stranka }]) => [stranka, id, 'main'])]) {
      const s = await kontext.newPage();
      const chyby = [];
      s.on('console', (m) => m.type() === 'error' && !/404/.test(m.text()) && chyby.push(m.text()));
      s.on('pageerror', (e) => chyby.push(e.message));
      await s.goto(weby[0].adresa + cesta, { waitUntil: 'networkidle' });
      if (nazov === 'paticka') await s.locator('footer').scrollIntoViewIfNeeded();
      await s.waitForTimeout(1300);
      const r = await s.evaluate(kontrolaRozlozenia, { koren });
      const sirsia = await s.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      over(r.length === 0 && sirsia <= 0 && chyby.length === 0, `${meno} ${sirka} ${nazov}: nič sa neprekrýva, žiadna chyba`, { r: r.slice(0, 3), sirsia, chyby });
      if (meno === 'Chrome') await (nazov === 'paticka' ? s.locator('footer') : s).screenshot({ path: path.join(SNIMKY, `vyhladavace-${nazov}-${sirka}.png`) });
      await s.close();
    }
    await kontext.close();
  }
  await jadro.close();
}
for (const { server } of weby) server.close();

console.log(`\nV poriadku: ${vPoriadku}, problémy: ${problemy.length}`);
for (const p of problemy) console.log(`  ! ${p.slice(0, 900)}`);
process.exitCode = problemy.length > 0 ? 1 : 0;
