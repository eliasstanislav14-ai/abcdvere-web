/**
 * Ktoré zverejnenie cien je v tomto webe. Správa a nočná kontrola podľa toho zistia, či je na
 * internete už to posledné. Súbor je zároveň zálohou zverejnených cien mimo databázy (bez mien).
 */
import { firma } from '../../data/firma';
import { tyzdenneHodiny } from '../../lib/hodiny-zostavenia';
import { stavShowroomu } from '../../lib/showroom';
import { zverejneneCeny } from '../../lib/zverejnene-ceny';

export const GET = () => {
  const { cislo, kedy, upravy } = zverejneneCeny;
  // Hodiny a adresa, s ktorými je web zostavený – nočná kontrola ich porovná so správou a s dátumom sťahovania.
  return Response.json({ cislo, kedy, upravy, hodiny: tyzdenneHodiny, prestahovane: stavShowroomu(new Date(), firma).prestahovane });
};
