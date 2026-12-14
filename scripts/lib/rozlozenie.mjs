/**
 * KONTROLA ROZLOŽENIA – spoločná pre kontrolu v Chrome aj v Safari (WebKit).
 *
 * Funkcia `kontrolaRozlozenia` sa spúšťa priamo v stránke (page.evaluate) a sama
 * odhalí, čo by človek na telefóne videl ako chybu:
 *   • dva texty, dve tlačidlá alebo text a tlačidlo ležia cez seba,
 *   • obrázok leží cez text, ktorý k nemu nepatrí (napr. obálka cez riadok pod ňou),
 *   • text, tlačidlo alebo obrázok vyteká zo svojej karty,
 *   • niečo pretŕča za pravý alebo ľavý okraj obrazovky.
 *
 * Text sa meria po riadkoch (presne tam, kde sú písmená), nie podľa rámčeka prvku.
 * Kraje riadkov sa pri porovnaní mierne zúžia, aby sa za chybu nepovažovali
 * tesne položené riadky veľkého nadpisu.
 *
 * Zámerné prekrytie sa v kóde webu označí:
 *   • `data-na-obrazku` – nálepka s vlastným podkladom (cenovka, štítok „Novinka“)
 *     smie ležať cez obrázok; s iným textom či tlačidlom sa prekrývať nesmie,
 *   • `data-prekryv-zamerny` – prvok sa neporovnáva vôbec.
 *
 * Neporovnáva sa ani to, čo človek nevidí: obsah zatvorenej otázky (<details>)
 * a časť obsahu odrolovaná mimo posuvnej oblasti (napr. filtre pod spodnou lištou
 * panela). Porovnáva sa len viditeľný kus každého prvku.
 */

/**
 * Spúšťa sa v prehliadači. `koren` = CSS výber časti stránky, ktorá sa kontroluje
 * (napr. 'dialog[open]'); bez neho celá stránka mimo zatvorených okien.
 * Vráti zoznam problémov (vety po slovensky).
 */
export function kontrolaRozlozenia({ koren = null, najviac = 12 } = {}) {
  const zaklad = koren ? document.querySelector(koren) : document.body;
  if (!zaklad) return [`chýba časť stránky „${koren}“`];
  const sirka = window.innerWidth;
  const PRAH = 2; // px – menšie prekrytie je zaokrúhlenie, nie chyba
  const KARTY = 'article, [data-karta]';
  const OVLADACE = 'a, button, input, select, textarea, summary, label';

  // --- viditeľnosť (s pamäťou, stránka má tisíce prvkov) ---
  const pamat = new Map();
  function viditelny(prvok) {
    if (!prvok || prvok === document.documentElement) return true;
    if (pamat.has(prvok)) return pamat.get(prvok);
    const s = getComputedStyle(prvok);
    let vysledok =
      !prvok.hidden &&
      s.display !== 'none' &&
      s.visibility !== 'hidden' &&
      s.visibility !== 'collapse' &&
      Number(s.opacity) > 0.05 &&
      !(prvok.tagName === 'DIALOG' && !prvok.open) &&
      // text len pre čítačky (orezaný na 1 px)
      !(s.clipPath && s.clipPath.startsWith('inset(50%')) &&
      !prvok.hasAttribute('data-prekryv-zamerny') &&
      // obsah zatvorenej otázky (okrem jej nadpisu)
      !(prvok.parentElement?.tagName === 'DETAILS' && !prvok.parentElement.open && prvok.tagName !== 'SUMMARY');
    if (vysledok) vysledok = viditelny(prvok.parentElement);
    pamat.set(prvok, vysledok);
    return vysledok;
  }

  const zuz = (r, x, y) => ({ left: r.left + x, right: r.right - x, top: r.top + y, bottom: r.bottom - y });
  const prekryv = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > PRAH && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > PRAH;
  const kratko = (text, n = 38) => {
    const t = text.replace(/\s+/g, ' ').trim();
    return t.length > n ? `${t.slice(0, n - 1)}…` : t;
  };
  // --- viditeľná oblasť: prienik rámčekov predkov, ktoré obsah orezávajú alebo rolujú ---
  const prienik = (a, b) => ({
    left: Math.max(a.left, b.left),
    right: Math.min(a.right, b.right),
    top: Math.max(a.top, b.top),
    bottom: Math.min(a.bottom, b.bottom),
  });
  const plocha = (r) => Math.max(0, r.right - r.left) * Math.max(0, r.bottom - r.top);
  const NEKONECNO = { left: -1e7, right: 1e7, top: -1e7, bottom: 1e7 };
  const pamatOrezu = new Map();
  function orez(prvok) {
    if (!prvok || prvok === document.body || prvok === document.documentElement) return NEKONECNO;
    if (pamatOrezu.has(prvok)) return pamatOrezu.get(prvok);
    const s = getComputedStyle(prvok);
    // Okno (dialog) leží nad stránkou – orezy stránky preň neplatia.
    let vysledok = prvok.tagName === 'DIALOG' ? NEKONECNO : orez(prvok.parentElement);
    if (s.overflowX !== 'visible' || s.overflowY !== 'visible') vysledok = prienik(vysledok, prvok.getBoundingClientRect());
    pamatOrezu.set(prvok, vysledok);
    return vysledok;
  }
  /** Viditeľný kus rámčeka r (prvok = najbližší predok); null, ak ho skoro nevidno. */
  const viditelnyKus = (r, prvok) => {
    const kus = prienik(r, orez(prvok.parentElement));
    return plocha(kus) >= 0.25 * plocha(r) ? kus : null;
  };

  const posuvny = (prvok) => {
    for (let e = prvok.parentElement; e && e !== document.body; e = e.parentElement) {
      const s = getComputedStyle(e);
      if (['auto', 'scroll', 'hidden', 'clip'].includes(s.overflowX)) return true;
    }
    return false;
  };

  // --- texty po riadkoch ---
  const polozky = [];
  const chodec = document.createTreeWalker(zaklad, NodeFilter.SHOW_TEXT);
  for (let uzol = chodec.nextNode(); uzol; uzol = chodec.nextNode()) {
    if (!uzol.textContent.trim()) continue;
    const rodic = uzol.parentElement;
    if (!rodic || !viditelny(rodic) || rodic.closest('dialog:not([open]), script, style, noscript, svg')) continue;
    if (!koren && rodic.closest('dialog')) continue;
    const s = getComputedStyle(rodic);
    // neviditeľný text (napr. len obrys veľkého čísla domu)
    if (/rgba\(.*,\s*0\)$/.test(s.color) || s.color === 'transparent') continue;
    const rozsah = document.createRange();
    rozsah.selectNodeContents(uzol);
    const riadky = [...rozsah.getClientRects()].filter((r) => r.width > 1 && r.height > 1);
    for (const r of riadky) {
      // (uzol, nie rodič: text orezáva aj jeho vlastný prvok, napr. „najviac dva riadky“)
      const kus = viditelnyKus(zuz(r, 1, r.height * 0.28), uzol);
      if (!kus) continue;
      polozky.push({
        druh: 'text',
        uzol,
        prvok: rodic,
        ovladac: rodic.closest(OVLADACE),
        karta: rodic.closest(KARTY),
        r: kus,
        cely: r,
        popis: `„${kratko(uzol.textContent)}“`,
      });
    }
  }

  // --- tlačidlá a odkazy s vlastným rámčekom (nie odkazy v texte) ---
  for (const prvok of zaklad.querySelectorAll(OVLADACE)) {
    if (!viditelny(prvok) || (!koren && prvok.closest('dialog'))) continue;
    const s = getComputedStyle(prvok);
    if (s.display === 'inline' || s.display === 'contents') continue;
    if (prvok.matches('input[type="hidden"]')) continue;
    const r = prvok.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) continue;
    const kus = viditelnyKus(zuz(r, 1, 1), prvok);
    if (!kus) continue;
    const meno = kratko(prvok.innerText || prvok.getAttribute('aria-label') || prvok.value || prvok.name || '', 30);
    polozky.push({
      druh: 'ovladac',
      prvok,
      ovladac: prvok,
      karta: prvok.closest(KARTY),
      r: kus,
      cely: r,
      popis: `${prvok.tagName === 'A' ? 'odkaz' : prvok.tagName === 'BUTTON' ? 'tlačidlo' : 'pole'} „${meno}“`,
    });
  }

  // --- obrázky ---
  for (const prvok of zaklad.querySelectorAll('img')) {
    if (!viditelny(prvok) || (!koren && prvok.closest('dialog'))) continue;
    const r = prvok.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) continue;
    const kus = viditelnyKus(zuz(r, 1, 1), prvok);
    if (!kus) continue;
    const meno = prvok.alt || (prvok.currentSrc || prvok.src).split('/').pop()?.split('?')[0] || '';
    polozky.push({
      druh: 'obrazok',
      prvok,
      ovladac: prvok.closest(OVLADACE),
      karta: prvok.closest(KARTY),
      r: kus,
      cely: r,
      popis: `obrázok „${kratko(meno, 30)}“`,
    });
  }

  const problemy = [];
  const uz = new Set();
  const pridaj = (text) => {
    if (uz.has(text)) return;
    uz.add(text);
    problemy.push(text);
  };
  const kde = (r) => `${Math.round(r.top + window.scrollY)} px od vrchu`;

  // --- prekrývanie (zoradené podľa výšky, porovnávajú sa len susedia) ---
  const zoradene = polozky.filter((p) => p.r.bottom > p.r.top && p.r.right > p.r.left && p.cely.bottom > 0).sort((a, b) => a.r.top - b.r.top);
  for (let i = 0; i < zoradene.length; i += 1) {
    const a = zoradene[i];
    for (let j = i + 1; j < zoradene.length; j += 1) {
      const b = zoradene[j];
      if (b.r.top >= a.r.bottom) break;
      if (!prekryv(a.r, b.r)) continue;
      if (a.druh === 'text' && b.druh === 'text' && a.uzol === b.uzol) continue;
      // Prvok vnútri iného (text v tlačidle, obrázok v odkaze) nie je chyba.
      if (a.prvok.contains(b.prvok) || b.prvok.contains(a.prvok)) continue;
      if (a.ovladac && a.ovladac === b.ovladac) continue;
      if (a.druh === 'obrazok' && b.druh === 'obrazok') continue;
      if ((a.druh === 'obrazok' && b.prvok.closest('[data-na-obrazku]')) || (b.druh === 'obrazok' && a.prvok.closest('[data-na-obrazku]'))) continue;
      const dvojica = [a, b].sort((x, y) => x.popis.localeCompare(y.popis));
      pridaj(`prekrýva sa ${dvojica[0].popis} a ${dvojica[1].popis} (${kde(a.cely)})`);
    }
  }

  // --- vytekanie z karty ---
  /** Rad, ktorý sa v karte posúva do strán (typy dverí) – časť za jeho krajom nevidno, z karty teda nevyteká. */
  const vPosuvnomRade = (prvok, karta) => {
    for (let e = prvok.parentElement; e && e !== karta; e = e.parentElement) if (['auto', 'scroll'].includes(getComputedStyle(e).overflowX)) return true;
    return false;
  };
  for (const p of polozky) {
    if (!p.karta || !viditelny(p.karta) || vPosuvnomRade(p.prvok, p.karta)) continue;
    const k = p.karta.getBoundingClientRect();
    const r = p.cely;
    const presah = Math.max(k.left - r.left, r.right - k.right, k.top - r.top, r.bottom - k.bottom);
    if (presah > 1.5) {
      const nazov = p.karta.querySelector('h2, h3')?.textContent ?? p.karta.dataset.model ?? '';
      pridaj(`z karty „${kratko(nazov, 30)}“ vyteká ${p.popis} o ${Math.round(presah)} px`);
    }
  }

  // --- pretŕčanie za okraj obrazovky ---
  if (!koren && document.documentElement.scrollWidth > sirka + 1) {
    pridaj(`stránka je širšia ako obrazovka (${document.documentElement.scrollWidth} px na ${sirka} px)`);
  }
  for (const p of polozky) {
    if (p.druh === 'obrazok') continue;
    if ((p.cely.right > sirka + 1 || p.cely.left < -1) && !posuvny(p.prvok)) {
      pridaj(`za okraj obrazovky pretŕča ${p.popis} (${kde(p.cely)})`);
    }
  }

  const pocet = problemy.length;
  return pocet > najviac ? [...problemy.slice(0, najviac), `… a ďalších ${pocet - najviac}`] : problemy;
}

/**
 * Spúšťa sa v prehliadači po odoslaní formulára s chybou. Overí, že pole s kurzorom
 * aj jeho nadpis sú celé na obrazovke a nič ich neprekrýva (lepkavá hlavička stránky,
 * hlavička okna). Vráti prázdny text, ak je všetko v poriadku, inak vetu s problémom.
 */
export function kontrolaFokusu() {
  const pole = document.activeElement;
  if (!pole || pole === document.body) return 'kurzor nie je v žiadnom poli';
  const nadpis = pole.labels?.[0] ?? pole.closest('fieldset')?.querySelector('legend') ?? null;
  const meno = (nadpis?.textContent ?? pole.getAttribute('name') ?? '').replace(/\s+/g, ' ').trim();
  for (const [prvok, coJe] of [
    [nadpis, 'nadpis poľa'],
    [pole, 'pole'],
  ]) {
    if (!prvok) continue;
    const r = prvok.getBoundingClientRect();
    if (r.top < 0 || r.bottom > window.innerHeight) return `${coJe} „${meno}“ nie je celé na obrazovke`;
    const x = r.left + Math.min(r.width / 2, 12);
    for (const y of [r.top + r.height * 0.25, r.bottom - r.height * 0.25]) {
      const zasah = document.elementFromPoint(x, y);
      if (!zasah || !(prvok === zasah || prvok.contains(zasah))) {
        const co = zasah ? `${zasah.tagName.toLowerCase()}${zasah.className ? `.${String(zasah.className).split(' ')[0]}` : ''}` : 'nič';
        return `${coJe} „${meno}“ je zakryté (${co})`;
      }
    }
  }
  return '';
}
