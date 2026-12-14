/**
 * ZVÄČŠENIE DVERÍ (ZADANIE.md, kapitola 6.7) – skript okna s veľkým náhľadom.
 *
 * Okno je v komponente ZvacsenieDveri.astro. Karty (vyhľadávač na /skladom/
 * a najpredávanejšie modely na hlavnej stránke) mu cez `PolozkaOkna` povedia,
 * čo ukázať a ako na karte prepnúť typ alebo dekor. Okno samo nič nepočíta.
 *
 * - Krídlo je čo najväčšie, ale nikdy väčšie než skutočný obrázok (radšej menšie a ostré).
 * - Otvorí sa plynulým zväčšením z karty, zavrie krížikom, klávesom Esc aj ťuknutím mimo.
 * - Šípky (aj na klávesnici) prepínajú na ďalšiu kartu v poradí, v akom sú na stránke;
 *   typy jednej rodiny (Laurencia 1 – 6) sa prepínajú v rade miniatúr ako na karte.
 * - Pri „obmedziť pohyb“ (prefers-reduced-motion) sa nič nehýbe.
 */
import { JE_V_DOPYTE, PRIDAT } from './do-dopytu';
import { pripravRad, type RadTypov } from './rad-typov';
import { zoznam as zoznamDopytu } from './zoznam-dopytu';

export interface UdajeOkna {
  nazov: string;
  /** „Defendoor · presklené“ */
  popisok: string;
  /** „Skladom, do 7 pracovných dní“ / „Na objednávku, 5 až 8 týždňov“ */
  stav: string;
  skladom: boolean;
  /** Štítok z katalógu („Novinka“…), prázdne = žiadny. */
  stitok: string;
  obrazok: { src: string; srcset: string; sirka: number; vyska: number; alt: string };
  /** Obrázok, ktorý už prehliadač má (z karty) – ukáže sa hneď, kým sa načíta veľký. */
  nahlad: string;
  /** Dekor, v ktorom sú dvere na obrázku (zvislý nápis vedľa krídla). */
  naObrazku: string;
  /** Veľká vzorka pri dverách, keď je obrázok v inom dekore, než je zvolený. */
  velkaVzorka: { src: string; nazov: string } | null;
  /** Rad typov z karty (RadTypov.astro) – okno ukáže jeho kópiu; `null` = karta má jeden typ. */
  rad: HTMLElement | null;
  /** SOFIA má namiesto dekorov farby. */
  slovo: 'Dekor' | 'Farba';
  dekory: { nazov: string; vzorka: string }[];
  vybrany: number;
  cenovka: { popis: string; cena: string };
  riadky: [string, string][];
  poznamky: string[];
}

export interface PolozkaOkna {
  udaje(): UdajeOkna;
  /** Prepne typ aj na karte. */
  vyberTyp(id: string): void;
  /** Prepne dekor aj na karte – po zatvorení okna na nej ostane zvolený. */
  vyberDekor(index: number): void;
  /** Krídlo na karte: odtiaľ sa okno plynulo zväčší a tam sa vráti. */
  kridlo(): HTMLElement | null;
  /** Kam sa vráti fokus po zatvorení (lupa na karte). */
  spat(): HTMLElement | null;
  /** Tlačidlo „Pridať do dopytu“ na karte (platí pre zvolený dekor). */
  doDopytu(): HTMLElement | null;
}

const TRVANIE_OTVORENIA = 420;
const TRVANIE_ZATVORENIA = 300;
const PLYNULO = 'cubic-bezier(0.2, 0.7, 0.2, 1)';

/**
 * Pripraví okno. `zoznam` vráti položky v poradí, v akom ich návštevník vidí
 * (vo vyhľadávači len tie, ktoré prešli filtrom). Bez okna na stránke vráti null.
 */
export function pripravZvacsenie(zoznam: () => PolozkaOkna[]) {
  const okno = document.querySelector<HTMLDialogElement>('[data-zvacsenie]');
  if (!okno) return null;
  const dialog = okno;

  const najdi = <T extends HTMLElement = HTMLElement>(kluc: string) => dialog.querySelector<T>(`[data-zv-${kluc}]`)!;
  const vsetky = (kluc: string) => [...dialog.querySelectorAll<HTMLElement>(`[data-zv-${kluc}]`)];
  const panel = najdi('okno');
  const telo = najdi('telo');
  const javisko = najdi('javisko');
  const dvere = najdi('dvere');
  const kridlo = najdi('kridlo');
  const vzorka = najdi('vzorka');
  const oznam = najdi('oznam');
  const bezPohybu = window.matchMedia('(prefers-reduced-motion: reduce)');

  let polozky: PolozkaOkna[] = [];
  let aktualna: PolozkaOkna | null = null;
  let udaje: UdajeOkna | null = null;
  let zatvara = false;
  let rad: RadTypov | null = null;

  const pohyb = () => !bezPohybu.matches;

  // ---------- obsah ----------

  const text = (kluc: string, hodnota: string) => {
    for (const prvok of vsetky(kluc)) if (prvok.textContent !== hodnota) prvok.textContent = hodnota;
  };

  /** Kópia radu typov z karty; pri ďalšom type tej istej rodiny sa len preznačí. */
  function vykresliRad(u: UdajeOkna, novy: boolean) {
    const miesto = najdi('typy');
    miesto.hidden = !u.rad;
    if (novy) {
      const kopia = u.rad?.cloneNode(true) as HTMLElement | undefined;
      miesto.replaceChildren(...(kopia ? [kopia] : []));
      rad = kopia ? pripravRad(kopia) : null;
    }
    const typ = (tlacidlo: HTMLElement) => tlacidlo.dataset.prepniTyp!;
    const zvoleny = u.rad?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (zvoleny) rad?.oznac(typ(zvoleny), new Set([...u.rad!.querySelectorAll<HTMLElement>('[data-mimo]')].map(typ)));
  }

  function vykresliDekory(u: UdajeOkna) {
    const miesto = najdi('dekory');
    miesto.setAttribute('aria-label', `${u.slovo} modelu ${u.nazov}`);
    miesto.replaceChildren(
      ...u.dekory.map((dekor, i) => {
        const tlacidlo = document.createElement('button');
        tlacidlo.type = 'button';
        tlacidlo.className = 'zv__dekor';
        tlacidlo.dataset.zvDekor = String(i);
        tlacidlo.setAttribute('aria-pressed', String(i === u.vybrany));
        const obrazok = document.createElement(dekor.vzorka ? 'img' : 'span');
        if (obrazok instanceof HTMLImageElement) {
          obrazok.src = dekor.vzorka;
          obrazok.alt = '';
          obrazok.width = 96;
          obrazok.height = 96;
          obrazok.decoding = 'async';
        } else obrazok.className = 'zv__dekor-bez';
        const nazov = document.createElement('span');
        nazov.textContent = dekor.nazov;
        tlacidlo.append(obrazok, nazov);
        return tlacidlo;
      }),
    );
  }

  function vykresliText(u: UdajeOkna) {
    text('nazov', u.nazov);
    text('popisok', u.popisok);
    const stav = najdi('stav');
    stav.textContent = u.stav;
    stav.dataset.skladom = u.skladom ? '1' : '0';
    const stitok = najdi('stitok');
    stitok.textContent = u.stitok;
    stitok.hidden = u.stitok === '';
    text('zvislo', u.naObrazku);
    text('cenovka-popis', u.cenovka.popis);
    text('cenovka-cena', u.cenovka.cena);
    najdi('riadky').replaceChildren(
      ...u.riadky.map(([nazov, hodnota]) => {
        const riadok = document.createElement('div');
        const dt = document.createElement('dt');
        const dd = document.createElement('dd');
        dt.textContent = nazov;
        dd.textContent = hodnota;
        riadok.append(dt, dd);
        return riadok;
      }),
    );
    najdi('poznamky').replaceChildren(
      ...u.poznamky.map((veta) => {
        const polozka = document.createElement('li');
        polozka.textContent = veta;
        return polozka;
      }),
    );
    for (const tlacidlo of dialog.querySelectorAll<HTMLElement>('[data-zv-dekor]')) {
      tlacidlo.setAttribute('aria-pressed', String(Number(tlacidlo.dataset.zvDekor) === u.vybrany));
    }
    const index = polozky.indexOf(aktualna!);
    text('poradie', `${index + 1} / ${polozky.length}`);
    for (const sipka of vsetky('spat').concat(vsetky('dalej'))) (sipka as HTMLButtonElement).disabled = polozky.length < 2;
    vykresliPridat();
  }

  /** Veľká vzorka pri dverách (len keď je obrázok v inom dekore). */
  function vykresliVzorku(u: UdajeOkna) {
    const obrazok = najdi<HTMLImageElement>('vzorka-obrazok');
    if (!u.velkaVzorka) {
      vzorka.hidden = true;
      return;
    }
    if (obrazok.getAttribute('src') !== u.velkaVzorka.src) obrazok.src = u.velkaVzorka.src;
    text('vzorka-nazov', u.velkaVzorka.nazov);
    const novaVzorka = vzorka.hidden;
    vzorka.hidden = false;
    if (novaVzorka && pohyb()) {
      vzorka.animate(
        [
          { opacity: 0, transform: 'translateX(50%) translateY(0.75rem) scale(0.7) rotate(4deg)' },
          { opacity: 1, transform: 'translateX(50%) rotate(-3deg)' },
        ],
        { duration: 360, easing: 'cubic-bezier(0.34, 1.4, 0.64, 1)' },
      );
    }
  }

  /**
   * Krídlo v okne: obrázok, ktorý prehliadač už má, sa ukáže hneď; veľký sa
   * načíta a prelne cez neho. `ponechat` = starý obrázok ostane pod novým (zmena dekoru).
   */
  function nastavObrazok(u: UdajeOkna, ponechat: boolean) {
    const posledny = kridlo.querySelector<HTMLImageElement>('img:last-child');
    if (posledny && posledny.dataset.zdroj === u.obrazok.src) return;
    if (!ponechat) {
      kridlo.replaceChildren();
      if (u.nahlad) {
        const nahlad = document.createElement('img');
        nahlad.src = u.nahlad;
        nahlad.alt = '';
        nahlad.className = 'zv__nahlad';
        kridlo.append(nahlad);
      }
    }
    const velky = document.createElement('img');
    velky.alt = u.obrazok.alt;
    velky.dataset.zdroj = u.obrazok.src;
    velky.sizes = `${Math.ceil(kridlo.getBoundingClientRect().width) || 400}px`;
    velky.srcset = u.obrazok.srcset;
    velky.src = u.obrazok.src;
    velky.className = 'zv__obrazok';
    velky.decoding = 'async';
    const stare = [...kridlo.querySelectorAll('img')];
    const hotovo = () => {
      velky.classList.add('je-nacitany');
      const uprac = () => {
        for (const stary of stare) if (stary.isConnected) stary.remove();
      };
      if (pohyb()) window.setTimeout(uprac, 260);
      else uprac();
    };
    kridlo.append(velky);
    if (velky.complete && velky.naturalWidth > 0) hotovo();
    else {
      velky.addEventListener('load', hotovo, { once: true });
      velky.addEventListener('error', hotovo, { once: true });
    }
  }

  /** Veľkosť krídla: čo najväčšie v javisku, nie väčšie ako skutočný obrázok. */
  function prisposob() {
    if (!udaje) return;
    const styl = getComputedStyle(javisko);
    const sirka = javisko.clientWidth - parseFloat(styl.paddingLeft) - parseFloat(styl.paddingRight);
    const vyska = javisko.clientHeight - parseFloat(styl.paddingTop) - parseFloat(styl.paddingBottom);
    const { sirka: s, vyska: v } = udaje.obrazok;
    if (sirka <= 0 || vyska <= 0 || !s || !v) return;
    // Vedľa širokého obrázka (detail dverí) nie je miesto, cenovka musí ostať v ňom.
    dvere.toggleAttribute('data-siroke', s / v > 0.7);
    const pomer = Math.min(1, sirka / s, vyska / v);
    const w = Math.floor(s * pomer);
    const h = Math.floor(v * pomer);
    dvere.style.width = `${w}px`;
    dvere.style.height = `${h}px`;
    for (const obrazok of kridlo.querySelectorAll<HTMLImageElement>('img.zv__obrazok')) obrazok.sizes = `${w}px`;
  }

  function vykresli(polozka: PolozkaOkna, ponechatObrazok: boolean) {
    aktualna = polozka;
    udaje = polozka.udaje();
    vykresliText(udaje);
    vykresliRad(udaje, true);
    vykresliDekory(udaje);
    vykresliVzorku(udaje);
    prisposob();
    nastavObrazok(udaje, ponechatObrazok);
  }

  // ---------- pohyb ----------

  const viditelny = (prvok: Element | null) => {
    if (!prvok) return null;
    const r = prvok.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return null;
    if (r.bottom < 0 || r.top > window.innerHeight || r.right < 0 || r.left > window.innerWidth) return null;
    return r;
  };

  /** Detail (SOFIA Retro) má v okne iný tvar než krídlo na karte – prelet by ho roztiahol. */
  const rovnakyTvar = (a: DOMRect, b: DOMRect) => Math.abs(a.width / a.height / (b.width / b.height) - 1) < 0.2;

  /** Kópia krídla preletí medzi kartou a oknom (smer podľa `doOkna`). */
  async function prelet(z: DOMRect, cielovy: DOMRect, zdroj: string, doOkna: boolean, trvanie: number) {
    const letiaci = document.createElement('img');
    letiaci.src = zdroj;
    letiaci.alt = '';
    letiaci.className = 'zv__letiaci';
    const konecny = doOkna ? cielovy : z;
    const zaciatok = doOkna ? z : cielovy;
    Object.assign(letiaci.style, {
      left: `${konecny.left}px`,
      top: `${konecny.top}px`,
      width: `${konecny.width}px`,
      height: `${konecny.height}px`,
    });
    dialog.append(letiaci);
    const posun = `translate(${zaciatok.left - konecny.left}px, ${zaciatok.top - konecny.top}px) scale(${zaciatok.width / konecny.width}, ${zaciatok.height / konecny.height})`;
    const animacia = letiaci.animate([{ transform: posun }, { transform: 'none' }], { duration: trvanie, easing: PLYNULO });
    try {
      await animacia.finished;
    } catch {
      // Animáciu zrušilo zatvorenie okna – nič sa nedeje.
    }
    return letiaci;
  }

  function animujPozadie(od: number, po: number, trvanie: number) {
    try {
      dialog.animate([{ opacity: od }, { opacity: po }], { duration: trvanie, easing: 'ease-out', pseudoElement: '::backdrop', fill: 'forwards' });
    } catch {
      // Prehliadač bez animácie pozadia – pozadie sa ukáže hneď.
    }
  }

  // ---------- otvorenie, prepínanie, zatvorenie ----------

  function otvor(polozka: PolozkaOkna) {
    if (dialog.open) return;
    polozky = zoznam();
    if (!polozky.includes(polozka)) polozky = [polozka];
    zatvara = false;
    dialog.showModal();
    telo.scrollTop = 0;
    vykresli(polozka, false);
    najdi('zavriet').focus({ preventScroll: true });
    oznam.textContent = '';

    const zKarty = viditelny(polozka.kridlo());
    if (!pohyb()) return;
    animujPozadie(0, 1, 250);
    panel.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240, easing: 'ease-out' });
    if (!zKarty || !udaje || !rovnakyTvar(zKarty, kridlo.getBoundingClientRect())) return;
    dvere.style.visibility = 'hidden';
    void prelet(zKarty, kridlo.getBoundingClientRect(), udaje.nahlad || udaje.obrazok.src, true, TRVANIE_OTVORENIA).then((letiaci) => {
      dvere.style.visibility = '';
      letiaci.remove();
    });
  }

  function posun(smer: 1 | -1) {
    if (!aktualna || polozky.length < 2) return;
    const index = polozky.indexOf(aktualna);
    const dalsia = polozky[(index + smer + polozky.length) % polozky.length]!;
    vykresli(dalsia, false);
    telo.scrollTop = 0;
    oznam.textContent = `${udaje!.nazov}, ${polozky.indexOf(dalsia) + 1} z ${polozky.length}`;
    if (pohyb()) {
      telo.animate(
        [
          { opacity: 0, transform: `translateX(${smer * 1.5}rem)` },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 240, easing: PLYNULO },
      );
    }
  }

  function vyberTyp(id: string) {
    if (!aktualna) return;
    aktualna.vyberTyp(id);
    udaje = aktualna.udaje();
    vykresliText(udaje);
    vykresliRad(udaje, false);
    vykresliDekory(udaje);
    vykresliVzorku(udaje);
    prisposob();
    nastavObrazok(udaje, false);
  }

  function vyberDekor(index: number) {
    if (!aktualna || !udaje || index === udaje.vybrany) return;
    aktualna.vyberDekor(index);
    udaje = aktualna.udaje();
    vykresliText(udaje);
    vykresliVzorku(udaje);
    prisposob();
    nastavObrazok(udaje, true);
    najdi(`dekor="${index}"`).focus();
  }

  const jeVDopyte = () => aktualna?.doDopytu()?.hasAttribute('data-je') ?? false;

  function vykresliPridat() {
    const je = jeVDopyte();
    for (const tlacidlo of vsetky('pridat')) {
      tlacidlo.textContent = je ? JE_V_DOPYTE : PRIDAT;
      tlacidlo.toggleAttribute('data-je', je);
    }
  }

  /**
   * Pridáva tlačidlo na karte – má model aj práve zvolený dekor. Prvé dvere (a tie, ktoré
   * v dopyte už sú) dopyt otvoria, pri ďalších si človek prezerá dvere v okne ďalej.
   */
  function pridajDoDopytu() {
    const tlacidlo = aktualna?.doDopytu();
    if (!tlacidlo) return;
    if (jeVDopyte() || zoznamDopytu().length === 0) {
      dokonciZatvorenie();
      tlacidlo.click();
      return;
    }
    tlacidlo.click();
    vykresliPridat();
    oznam.textContent = jeVDopyte() ? `Pridané do dopytu: ${udaje!.nazov}` : 'Dopyt je plný.';
  }

  function dokonciZatvorenie() {
    for (const letiaci of dialog.querySelectorAll('.zv__letiaci')) letiaci.remove();
    dvere.style.visibility = '';
    panel.style.opacity = '';
    if (dialog.open) dialog.close();
  }

  function zavri() {
    if (!dialog.open || zatvara) return;
    zatvara = true;
    const polozka = aktualna;
    // Karta posledného prezeraného modelu sa (bez pohybu) posunie na obrazovku – tam sa okno vráti.
    const naKarte = polozka?.kridlo() ?? null;
    if (naKarte && !viditelny(naKarte)) naKarte.scrollIntoView({ block: 'center', behavior: 'instant' });
    const doKarty = viditelny(naKarte);
    const zOkna = kridlo.getBoundingClientRect();
    if (!pohyb() || !doKarty || !udaje || !rovnakyTvar(doKarty, zOkna)) {
      dokonciZatvorenie();
      return;
    }
    const zdroj = kridlo.querySelector<HTMLImageElement>('img:last-child')?.currentSrc || udaje.nahlad;
    dvere.style.visibility = 'hidden';
    panel.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, easing: 'ease-in', fill: 'forwards' });
    animujPozadie(1, 0, TRVANIE_ZATVORENIA);
    void prelet(doKarty, zOkna, zdroj, false, TRVANIE_ZATVORENIA).then(() => {
      for (const animacia of panel.getAnimations()) animacia.cancel();
      for (const animacia of dialog.getAnimations({ subtree: false })) animacia.cancel();
      dokonciZatvorenie();
    });
  }

  dialog.addEventListener('close', () => {
    for (const letiaci of dialog.querySelectorAll('.zv__letiaci')) letiaci.remove();
    dvere.style.visibility = '';
    for (const animacia of panel.getAnimations()) animacia.cancel();
    for (const animacia of dialog.getAnimations({ subtree: false })) animacia.cancel();
    zatvara = false;
    aktualna?.spat()?.focus({ preventScroll: true });
  });

  // Esc: zatvoriť s pohybom. Ak prehliadač zatvorenie nedovolí zastaviť, okno sa zavrie hneď.
  dialog.addEventListener('cancel', (udalost) => {
    if (!udalost.cancelable) return;
    udalost.preventDefault();
    zavri();
  });

  dialog.addEventListener('keydown', (udalost) => {
    if (udalost.key === 'Escape') {
      udalost.preventDefault();
      zavri();
    } else if (udalost.key === 'ArrowRight' || udalost.key === 'ArrowLeft') {
      if (udalost.altKey || udalost.ctrlKey || udalost.metaKey) return;
      udalost.preventDefault();
      posun(udalost.key === 'ArrowRight' ? 1 : -1);
    }
  });

  dialog.addEventListener('click', (udalost) => {
    const ciel = udalost.target as Element;
    if (ciel.closest('[data-zv-zavriet]')) return zavri();
    if (ciel.closest('[data-zv-spat]')) return posun(-1);
    if (ciel.closest('[data-zv-dalej]')) return posun(1);
    const typ = ciel.closest<HTMLElement>('[data-prepni-typ]');
    if (typ) return vyberTyp(typ.dataset.prepniTyp!);
    const dekor = ciel.closest<HTMLElement>('[data-zv-dekor]');
    if (dekor) return vyberDekor(Number(dekor.dataset.zvDekor));
    if (ciel.closest('[data-zv-pridat]')) return pridajDoDopytu();
    // Ťuknutie mimo okna (na tmavú plochu) okno zavrie.
    if (ciel === dialog || ciel.hasAttribute('data-zv-mimo')) zavri();
  });

  new ResizeObserver(() => {
    if (dialog.open) prisposob();
  }).observe(javisko);

  return { otvor };
}
