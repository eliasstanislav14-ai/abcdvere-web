/**
 * DENNÁ KONTROLA ZÁZEMIA (ZADANIE.md, kapitola 6.9)
 *
 * Raz denne ju spúšťa GitHub (.github/workflows/denna-kontrola.yml). Zavolá databázu,
 * aby ju bezplatná služba po týždni nečinnosti nepozastavila; databáza pri tom zmaže
 * údaje, ktorým uplynula lehota. Keď sa zázemie neozve ani na štvrtýkrát, skončí chybou
 * a GitHub pošle e-mail správcovi repozitára.
 *
 * Kým v src/data/firma.ts nie je adresa zázemia, nerobí nič.
 * Skúška:  ABC_ZAZEMIE='{"adresa":"…","verejnyKluc":"…"}' node scripts/denna-kontrola.mjs
 */
import { firma } from '../src/data/firma.ts';

const POKUSY = 4;
const PAUZA_MS = Number(process.env.ABC_PAUZA_MS ?? 20_000);
const { adresa, verejnyKluc } = process.env.ABC_ZAZEMIE ? JSON.parse(process.env.ABC_ZAZEMIE) : firma.zazemie;

async function zavolaj() {
  const odpoved = await fetch(`${adresa.replace(/\/$/, '')}/rest/v1/rpc/denna_kontrola`, {
    method: 'POST',
    headers: { apikey: verejnyKluc, 'Content-Type': 'application/json' },
    body: '{}',
    signal: AbortSignal.timeout(30_000),
  });
  if (!odpoved.ok) throw new Error(`zázemie odpovedalo ${odpoved.status}`);
  const { vysledok } = await odpoved.json();
  if (vysledok !== 'ok') throw new Error(`nečakaná odpoveď: ${vysledok}`);
}

if (!adresa || !verejnyKluc) {
  console.log('Zázemie ešte nie je pripojené, niet čo kontrolovať.');
} else {
  for (let pokus = 1; ; pokus++) {
    try {
      await zavolaj();
      console.log('Zázemie je v poriadku.');
      break;
    } catch (chyba) {
      console.log(`Pokus ${pokus} z ${POKUSY}: ${chyba.message}`);
      if (pokus === POKUSY) {
        console.error('Zázemie neodpovedá. Pozrite sa v Supabase, či projekt nie je pozastavený.');
        process.exitCode = 1;
        break;
      }
      await new Promise((hotovo) => setTimeout(hotovo, PAUZA_MS));
    }
  }
}
