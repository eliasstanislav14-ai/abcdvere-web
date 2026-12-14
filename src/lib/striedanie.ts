/**
 * STRIEDANIE – pokojné prelínanie snímok, jedna po druhej: recenzie z Google a dvere SOFIA
 * na hlavnej stránke. Značky, ktoré hľadá, sú v StriedanieOvladanie.astro a pri snímkach
 * (`data-strieda`, `data-strieda-javisko`, `data-snimok`).
 *
 * Zastaví sa pod kurzorom a pri fokuse; po dotyku, čiarke, šípke alebo tlačidle „Zastaviť“
 * natrvalo. Beží, len keď je na obrazovke. Pri prefers-reduced-motion sa samo nestrieda.
 * Ako dlho je snímka na rade, hovorí `data-trvanie` (v milisekundách).
 */
export function pripravStriedanie(koren: HTMLElement, priZmene: (index: number) => void = () => {}) {
  const najdi = <T extends HTMLElement = HTMLElement>(znacka: string) => koren.querySelector<T>(`[data-strieda-${znacka}]`)!;
  const javisko = najdi('javisko');
  const snimky = [...koren.querySelectorAll<HTMLElement>('[data-snimok]')];
  const ciarky = [...koren.querySelectorAll<HTMLButtonElement>('[data-ciarka]')];
  const pauza = najdi<HTMLButtonElement>('pauza');
  const pauzaText = najdi('pauza-text');
  const bezPohybu = window.matchMedia('(prefers-reduced-motion: reduce)');
  const pocet = snimky.length;

  /** Natrvalo zastavené (dotyk, čiarka, šípka, tlačidlo) – samo sa už nerozbehne. */
  let zastavene = bezPohybu.matches;
  /** Dočasne zastavené – kurzor nad snímkou alebo fokus v nej. */
  let podKurzorom = false;
  let fokus = false;
  let naObrazovke = false;
  let aktivna = 0;
  let casovac = 0;

  function aktualizujOvladanie() {
    pauza.hidden = bezPohybu.matches;
    pauza.dataset.stav = zastavene ? 'zastavene' : 'bezi';
    pauzaText.textContent = zastavene ? 'Spustiť striedanie' : 'Zastaviť striedanie';
    pauza.setAttribute('aria-pressed', zastavene ? 'true' : 'false');
    // Čítačka ohlási novú snímku, len keď ju prepol návštevník (nie samé striedanie).
    javisko.setAttribute('aria-live', zastavene ? 'polite' : 'off');
  }

  function ukaz(index: number, { fokusNaOdkaz = false } = {}) {
    aktivna = (index + pocet) % pocet;
    snimky.forEach((snimka, i) => snimka.toggleAttribute('data-aktivny', i === aktivna));
    ciarky.forEach((ciarka, i) => ciarka.setAttribute('aria-pressed', String(i === aktivna)));
    if (fokusNaOdkaz) snimky[aktivna]!.querySelector<HTMLElement>('a')?.focus({ preventScroll: true });
    priZmene(aktivna);
    nastavCasovac();
  }

  /** Časovač beží, len keď sa snímky smú striedať a nikto si práve žiadnu neprezerá. */
  function nastavCasovac() {
    window.clearTimeout(casovac);
    casovac = 0;
    const moze = !zastavene && !podKurzorom && !fokus && naObrazovke && !document.hidden && pocet > 1;
    if (moze) casovac = window.setTimeout(() => ukaz(aktivna + 1), Number(snimky[aktivna]!.dataset.trvanie) || 7000);
  }

  function zastavNatrvalo() {
    zastavene = true;
    aktualizujOvladanie();
    nastavCasovac();
  }

  ciarky.forEach((ciarka, i) =>
    ciarka.addEventListener('click', () => {
      zastavNatrvalo();
      ukaz(i);
    }),
  );
  najdi('spat').addEventListener('click', () => {
    zastavNatrvalo();
    ukaz(aktivna - 1);
  });
  najdi('dalej').addEventListener('click', () => {
    zastavNatrvalo();
    ukaz(aktivna + 1);
  });
  pauza.addEventListener('click', () => {
    zastavene = !zastavene;
    aktualizujOvladanie();
    nastavCasovac();
  });

  // Šípky na klávesnici, keď je fokus na snímke.
  javisko.addEventListener('keydown', (udalost) => {
    if (udalost.key !== 'ArrowRight' && udalost.key !== 'ArrowLeft') return;
    udalost.preventDefault();
    zastavNatrvalo();
    ukaz(aktivna + (udalost.key === 'ArrowRight' ? 1 : -1), { fokusNaOdkaz: true });
  });

  // Prst: dotyk striedanie zastaví, potiahnutie do strany prepne snímku.
  let start: { x: number; y: number } | null = null;
  let potiahnute = false;
  javisko.addEventListener('pointerdown', (udalost) => {
    if (udalost.pointerType === 'mouse') return;
    start = { x: udalost.clientX, y: udalost.clientY };
    potiahnute = false;
    zastavNatrvalo();
  });
  javisko.addEventListener('pointerup', (udalost) => {
    if (!start) return;
    const dx = udalost.clientX - start.x;
    const dy = udalost.clientY - start.y;
    start = null;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      potiahnute = true;
      ukaz(aktivna + (dx < 0 ? 1 : -1));
    }
  });
  javisko.addEventListener('pointercancel', () => (start = null));
  // Potiahnutie prstom nie je ťuknutie na odkaz.
  javisko.addEventListener('click', (udalost) => {
    if (potiahnute) {
      udalost.preventDefault();
      potiahnute = false;
    }
  });

  javisko.addEventListener('pointerenter', (udalost) => {
    if (udalost.pointerType !== 'mouse') return;
    podKurzorom = true;
    nastavCasovac();
  });
  javisko.addEventListener('pointerleave', () => {
    podKurzorom = false;
    nastavCasovac();
  });
  javisko.addEventListener('focusin', () => {
    fokus = true;
    nastavCasovac();
  });
  javisko.addEventListener('focusout', (udalost) => {
    if (javisko.contains(udalost.relatedTarget as Node | null)) return;
    fokus = false;
    nastavCasovac();
  });

  new IntersectionObserver(
    ([zaznam]) => {
      naObrazovke = !!zaznam?.isIntersecting;
      nastavCasovac();
    },
    { threshold: 0.6 },
  ).observe(javisko);
  document.addEventListener('visibilitychange', nastavCasovac);
  bezPohybu.addEventListener('change', () => {
    if (bezPohybu.matches) zastavene = true;
    aktualizujOvladanie();
    nastavCasovac();
  });

  if (pocet > 1) {
    najdi('ciarky').hidden = false;
    najdi('ovladanie').hidden = false;
  }
  aktualizujOvladanie();
  koren.dataset.pripravene = '';
}
