/**
 * Dvere pre správu webu: pôvodné ceny z dátového súboru a obrázky. Úpravy majiteľa k nim
 * pridá správa sama (src/lib/upravy.ts). Nič tajné tu nie je – je to to isté, čo vidí zákazník.
 */
import udaje from '../../data/dvere.json';
import type { Subor } from '../../lib/dvere-rozbal';
import { obrazkyPreSpravu } from '../../lib/hladac';
import { sofiaPreSpravu } from '../../lib/sofia';

export async function GET() {
  const { palety, bloky, lehoty, hlavnaStranka, farebneSkupiny, rodiny, aktualizovane, vydanieKatalogu, vetaPodCenami, zdroje } = udaje as unknown as Subor;
  const subor = {
    palety, bloky, lehoty, hlavnaStranka, farebneSkupiny, rodiny, aktualizovane, vydanieKatalogu, vetaPodCenami,
    zdroje: Object.fromEntries(Object.entries(zdroje).map(([kod, { nazov }]) => [kod, { nazov, subor: '' }])),
  } satisfies Subor;
  return Response.json({ subor, obrazky: await obrazkyPreSpravu(), sofia: await sofiaPreSpravu() });
}
