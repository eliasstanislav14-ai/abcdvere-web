/**
 * DENNÁ KONTROLA ZÁZEMIA (ZADANIE.md, kapitola 6.9)
 *
 * Raz denne ju spúšťa GitHub (.github/workflows/denna-kontrola.yml). Zavolá databázu,
 * aby ju bezplatná služba po týždni nečinnosti nepozastavila; databáza pri tom zmaže
 * údaje, ktorým uplynula lehota. Keď sa zázemie neozve ani na štvrtýkrát, skončí chybou
 * a GitHub pošle e-mail správcovi repozitára.
 *
 * Potom pozrie, či sú na webe posledné zverejnené ceny. Keď nie (zostavenie po zverejnení
 * sa nepodarilo spustiť), povie GitHubu, aby web zostavil (výstup „zostavit=ano“).
 *
 * Kým v src/data/firma.ts nie je adresa zázemia, nerobí nič.
 * Skúška:  ABC_ZAZEMIE='{"adresa":"…","verejnyKluc":"…"}' ABC_WEB='http://…/' node scripts/denna-kontrola.mjs
 */
import { appendFileSync } from 'node:fs';
import { nasadenie } from '../nasadenie.config.mjs';
import { firma } from '../src/data/firma.ts';

const POKUSY = 4;
const PAUZA_MS = Number(process.env.ABC_PAUZA_MS ?? 20_000);
const { adresa, verejnyKluc } = process.env.ABC_ZAZEMIE ? JSON.parse(process.env.ABC_ZAZEMIE) : firma.zazemie;

const WEB = process.env.ABC_WEB ?? `${nasadenie.site}${nasadenie.base.replace(/\/?$/, '/')}`;

async function zavolaj(funkcia) {
  const odpoved = await fetch(`${adresa.replace(/\/$/, '')}/rest/v1/rpc/${funkcia}`, {
    method: 'POST',
    headers: { apikey: verejnyKluc, 'Content-Type': 'application/json' },
    body: '{}',
    signal: AbortSignal.timeout(30_000),
  });
  if (!odpoved.ok) throw new Error(`zázemie odpovedalo ${odpoved.status}`);
  const obsah = await odpoved.json();
  if (obsah.vysledok !== 'ok') throw new Error(`nečakaná odpoveď: ${obsah.vysledok}`);
  return obsah;
}

/** Sú na webe posledné zverejnené ceny? */
async function porovnajCeny() {
  const { cislo } = await zavolaj('verejne_ceny');
  const odpoved = await fetch(`${WEB}sprava/verzia.json?${Date.now()}`, { signal: AbortSignal.timeout(30_000) });
  if (!odpoved.ok) throw new Error(`web odpovedal ${odpoved.status}`);
  const naWebe = (await odpoved.json()).cislo;
  if (naWebe >= cislo) return console.log(`Ceny na webe sú aktuálne (zverejnenie č. ${cislo}).`);
  console.log(`Na webe je zverejnenie č. ${naWebe}, v databáze už č. ${cislo} – web sa zostaví znova.`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, 'zostavit=ano\n');
}

if (!adresa || !verejnyKluc) {
  console.log('Zázemie ešte nie je pripojené, niet čo kontrolovať.');
} else {
  for (let pokus = 1; ; pokus++) {
    try {
      await zavolaj('denna_kontrola');
      console.log('Zázemie je v poriadku.');
      await porovnajCeny();
      break;
    } catch (chyba) {
      console.log(`Pokus ${pokus} z ${POKUSY}: ${chyba.message}`);
      if (pokus === POKUSY) {
        console.error('Zázemie alebo web neodpovedá. Pozrite sa v Supabase, či projekt nie je pozastavený.');
        process.exitCode = 1;
        break;
      }
      await new Promise((hotovo) => setTimeout(hotovo, PAUZA_MS));
    }
  }
}
