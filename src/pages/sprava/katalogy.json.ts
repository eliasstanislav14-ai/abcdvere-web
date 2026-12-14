/**
 * Katalógy a letáky pre správu webu: pôvodný zoznam z kódu webu a obrázky. Úpravy majiteľa k nim
 * pridá správa sama (src/lib/katalogy-upravy.ts). Nič tajné tu nie je.
 */
import { udajePdf } from 'virtual:zo-spravy';
import udaje from '../../data/katalogy-subory.json';
import zoznam from '../../data/katalogy.json';
import type { ZoznamKatalogov } from '../../lib/katalogy-upravy';
import { obrazkyPreSpravu } from '../../lib/katalogy';

export async function GET() {
  const { letaky, skupiny } = zoznam as ZoznamKatalogov;
  const pre: ZoznamKatalogov = {
    letaky: { ...letaky, obrazky: letaky.obrazky.map(({ nazov, kod }) => ({ nazov, kod })) },
    skupiny: skupiny.map((skupina) => ({
      id: skupina.id,
      nazov: skupina.nazov,
      katalogy: skupina.katalogy.map(({ id, nazov, rok, popis, subor, zverejnit, bezDveri }) => ({ id, nazov, rok, popis, subor, zverejnit, bezDveri })),
    })),
  };
  return Response.json({ zoznam: pre, udaje: { ...udaje, ...udajePdf }, obrazky: await obrazkyPreSpravu() });
}
