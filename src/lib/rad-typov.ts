/**
 * RAD TYPOV – posúvanie a označenie zvoleného typu (značky a vzhľad sú v RadTypov.astro).
 * Používa ho karta vo vyhľadávači, karta na hlavnej stránke aj okno so zväčšením dverí.
 */
export interface RadTypov {
  prvok: HTMLElement;
  /** Označí zvolený typ a posunie rad tak, aby ho bolo vidno. `mimo` = typy, ktoré nevyhovujú filtrom. */
  oznac(id: string, mimo?: ReadonlySet<string>): void;
}

/** Koľko bodov od kraja sa zvolený typ ešte berie ako zakrytý prechodom do bielej. */
const KRAJ = 24;

export function pripravRad(prvok: HTMLElement): RadTypov {
  const rad = prvok.querySelector<HTMLElement>('.typy__rad')!;
  const tlacidla = [...rad.querySelectorAll<HTMLElement>('[data-prepni-typ]')];
  const pohyb = (): ScrollBehavior => (window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth');

  const okraje = () => {
    prvok.toggleAttribute('data-spat', rad.scrollLeft > 4);
    prvok.toggleAttribute('data-dalej', rad.scrollLeft + rad.clientWidth < rad.scrollWidth - 4);
  };

  function ukazZvoleny(behavior: ScrollBehavior) {
    const zvoleny = tlacidla.find((t) => t.getAttribute('aria-pressed') === 'true');
    if (!zvoleny || rad.scrollWidth <= rad.clientWidth) return;
    const [r, z] = [rad.getBoundingClientRect(), zvoleny.getBoundingClientRect()];
    if (z.left >= r.left + KRAJ && z.right <= r.right - KRAJ) return;
    rad.scrollTo({ left: rad.scrollLeft + z.left - r.left - (r.width - z.width) / 2, behavior });
  }

  rad.addEventListener('scroll', okraje, { passive: true });
  // Aj prvé zobrazenie a zmena šírky okna: zvolený typ musí byť vidno.
  new ResizeObserver(() => {
    ukazZvoleny('instant');
    okraje();
  }).observe(rad);
  prvok.addEventListener('click', (udalost) => {
    const sipka = (udalost.target as Element).closest<HTMLElement>('[data-typy-posun]');
    if (sipka) rad.scrollBy({ left: Number(sipka.dataset.typyPosun) * rad.clientWidth * 0.75, behavior: pohyb() });
  });

  return {
    prvok,
    oznac(id, mimo) {
      for (const tlacidlo of tlacidla) {
        const typ = tlacidlo.dataset.prepniTyp!;
        tlacidlo.setAttribute('aria-pressed', String(typ === id));
        tlacidlo.toggleAttribute('data-mimo', mimo?.has(typ) ?? false);
      }
      ukazZvoleny(pohyb());
    },
  };
}
