/**
 * Ktoré zverejnenie cien je v tomto webe. Správa a nočná kontrola podľa toho zistia, či je na
 * internete už to posledné. Súbor je zároveň zálohou zverejnených cien mimo databázy (bez mien).
 */
import { zverejneneCeny } from '../../lib/zverejnene-ceny';

export const GET = () => {
  const { cislo, kedy, upravy } = zverejneneCeny;
  return Response.json({ cislo, kedy, upravy });
};
