/**
 * CELÁ GALÉRIA REALIZÁCIÍ (ZADANIE.md, kapitola 6.6).
 * Zoznam fotiek zapisuje skript scripts/kroky/galeria.mjs do src/data/galeria.json;
 * fotky sú v src/assets/galeria/ (orezané 3 : 4, bez metadát).
 */
import type { ImageMetadata } from 'astro';
import zoznam from '../data/galeria.json';

const subory = import.meta.glob<{ default: ImageMetadata }>('../assets/galeria/*.jpg', { eager: true });

/** Tri skupiny podľa priečinkov v podkladoch – filter na stránke /realizacie/. */
export const skupinyGalerie = [
  { id: 'interierove', nazov: 'Interiérové dvere' },
  { id: 'vchodove', nazov: 'Vchodové dvere do bytu' },
  { id: 'okna', nazov: 'Okná a exteriér' },
] as const;

export const fotkyGalerie = zoznam.fotky.map((fotka) => {
  const obrazok = subory[`../assets/galeria/${fotka.subor}`]?.default;
  if (!obrazok) throw new Error(`Chýba fotka ${fotka.subor} – spustite „npm run priprav-podklady -- galeria“.`);
  if (!skupinyGalerie.some((skupina) => skupina.id === fotka.skupina)) {
    throw new Error(`Fotka ${fotka.subor} má neznámu skupinu „${fotka.skupina}“.`);
  }
  return { obrazok, popis: fotka.popis, skupina: fotka.skupina };
});
