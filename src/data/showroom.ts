/**
 * ŽLTÝ PÁS O SHOWROOME (ZADANIE.md, kapitola 5.4).
 *
 * Texty pre štyri obdobia. Ktoré obdobie práve platí, určí web sám podľa
 * dátumu sťahovania v src/data/firma.ts (`datumStahovania`).
 * `{datum}` sa nahradí dátumom sťahovania („1. marca 2027“).
 */
import type { FazaShowroomu } from '../lib/showroom';

export const textyPasu: Record<FazaShowroomu, { nadpis: string; text: string }> = {
  // dátum sťahovania ešte nie je známy
  pripravujeme: {
    nadpis: 'Pripravujeme pre vás nový showroom.',
    text: 'Čoskoro nás nájdete o pár metrov vedľa, na Čapajevovej 15 – s bezplatným a oveľa priestrannejším parkovaním. Dovtedy sme pre vás na Čapajevovej 9.',
  },
  // dátum je známy, ale ešte nenastal
  planovane: {
    nadpis: 'Pripravujeme pre vás nový showroom.',
    text: 'Od {datum} nás nájdete o pár metrov vedľa, na Čapajevovej 15 – s bezplatným a oveľa priestrannejším parkovaním. Dovtedy sme pre vás na Čapajevovej 9.',
  },
  // prvé tri mesiace po presťahovaní
  nove: {
    nadpis: 'Sme v novom.',
    text: 'Moderný showroom nájdete na Čapajevovej 15 v Prešove, len pár metrov od pôvodnej predajne. Parkovanie je bezplatné a oveľa priestrannejšie.',
  },
  // neskôr – predstavenie showroomu bez zmienky o sťahovaní
  bezne: {
    nadpis: 'Showroom na Čapajevovej 15.',
    text: 'Moderný showroom nájdete na Čapajevovej 15 v Prešove. Parkovanie je bezplatné a priestranné.',
  },
};

/** Veta o parkovaní – zobrazuje sa len pri adrese, ktorá ju má v firma.ts zapnutú (číslo 15). */
export const parkovanieText = 'Bezplatné a priestranné parkovanie';

/**
 * Fotky nového showroomu. Zatiaľ žiadne – pás je navrhnutý tak, aby vyzeral
 * dobre aj bez nich. Keď fotky budú: uložte ich do src/assets/showroom/
 * a sem dopíšte názov súboru a krátky popis, napr.
 *   { subor: 'showroom-1.jpg', popis: 'Vystavené dvere v novom showroome' }
 */
export const fotkyShowroomu: { subor: string; popis: string }[] = [];

/**
 * Fotka alebo nákres parkovacích miest pri novom showroome (číslo 15) – ukáže sa
 * vedľa mapy, len pri novej adrese. Zatiaľ žiadna. Keď bude: uložte ju do
 * src/assets/showroom/ a sem dopíšte názov súboru a popis, napr.
 *   { subor: 'parkovanie.jpg', popis: 'Parkovisko pred showroomom na Čapajevovej 15' }
 */
export const nakresParkovania: { subor: string; popis: string } = { subor: '', popis: '' };
