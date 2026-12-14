/**
 * RODINY MODELOV (ZADANIE.md, kapitola 6.7) – Laurencia 1 až 6 je jedna karta s prepínaním typu.
 *
 * Ktoré kolekcie tvoria rodinu, určuje zoznam „rodiny“ v src/data/dvere.json. Všetko ostatné
 * má vlastnú kartu. Cena, dekory aj dostupnosť patria vždy konkrétnemu typu, nie rodine.
 *
 * Čistý TypeScript bez Astra – to isté zoskupenie používa web, správa aj skúšky.
 */
import { slug, type ModelDveri, type Subor } from './dvere-rozbal.ts';

export interface Rodina<T = ModelDveri> {
  id: string;
  /** „Laurencia“; pri modeli bez rodiny názov modelu. */
  nazov: string;
  znacka: string;
  /** Typy podľa čísla: Laurencia 1, 2, 3… */
  typy: T[];
}

/** Rozdelí modely do rodín. Poradie rodín je podľa ich prvého modelu v zozname. */
export function doRodin<T extends Pick<ModelDveri, 'id' | 'nazov' | 'znacka' | 'kolekcia'>>(pravidla: Subor['rodiny'], modely: T[]): Rodina<T>[] {
  const rodiny = new Map<string, Rodina<T>>();
  for (const model of modely) {
    const pravidlo = pravidla.kolekcie.find((r) => r.znacka === model.znacka && r.kolekcia === model.kolekcia);
    const id = pravidlo ? slug(`${pravidlo.znacka} ${pravidlo.kolekcia}`) : model.id;
    const rodina = rodiny.get(id);
    if (rodina) rodina.typy.push(model);
    else rodiny.set(id, { id, nazov: pravidlo ? (pravidlo.nazov ?? pravidlo.kolekcia) : model.nazov, znacka: model.znacka, typy: [model] });
  }
  for (const rodina of rodiny.values()) rodina.typy.sort((a, b) => a.nazov.localeCompare(b.nazov, 'sk', { numeric: true }));
  return [...rodiny.values()];
}
