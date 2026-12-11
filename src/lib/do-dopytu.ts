/**
 * TLAČIDLO „PRIDAŤ DO DOPYTU“ pri dverách (ZADANIE.md, kapitola 6.2).
 *
 * Tlačidlo má `data-pridat` a `data-dekor`, model je na karte okolo neho (`data-model`).
 * Pridávanie je v DopytOkno.astro; tu sa tlačidlu len nastaví, či už dvere v dopyte sú.
 */
import { jeVZozname } from './zoznam-dopytu';

export const PRIDAT = 'Pridať do dopytu';
export const JE_V_DOPYTE = 'V dopyte';

export function oznacTlacidlo(tlacidlo: HTMLElement) {
  const model = tlacidlo.closest<HTMLElement>('[data-model]')?.dataset.model ?? '';
  const je = jeVZozname(model, tlacidlo.dataset.dekor ?? '');
  if (tlacidlo.hasAttribute('data-je') === je) return;
  tlacidlo.toggleAttribute('data-je', je);
  const napis = tlacidlo.querySelector('[data-pridat-text]');
  if (napis) napis.textContent = je ? JE_V_DOPYTE : PRIDAT;
}

/** Karta prepla dekor – tlačidlo platí pre novú kombináciu. */
export function nastavDekor(tlacidlo: HTMLElement | null | undefined, dekor: string) {
  if (!tlacidlo) return;
  tlacidlo.dataset.dekor = dekor;
  oznacTlacidlo(tlacidlo);
}
