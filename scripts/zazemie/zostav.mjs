/**
 * SKÚŠOBNÉ ZOSTAVENIE webu napojené na skúšobné zázemie (server.mjs).
 * Výsledok je v test-vystupy/dist-zazemie a nikdy sa nenasadzuje.
 */
import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PORT, VEREJNY_KLUC } from './server.mjs';

export const KOREN = fileURLToPath(new URL('../../', import.meta.url));
export const DIST = path.join(KOREN, 'test-vystupy', 'dist-zazemie');

/** Ceny sú v teste tie z dvere.json; iné sa dajú podať ako { cislo, kedy, upravy }. */
export function zostavSoZazemim(ceny = { cislo: 0, kedy: null, upravy: {} }) {
  const vysledok = spawnSync('npx astro build --outDir test-vystupy/dist-zazemie', {
    cwd: KOREN,
    shell: true,
    encoding: 'utf8',
    env: { ...process.env, ABC_SKUSKA: JSON.stringify({ zazemie: { adresa: `http://127.0.0.1:${PORT}`, verejnyKluc: VEREJNY_KLUC }, ceny }), ABC_REZIM: 'github' },
  });
  if (vysledok.status !== 0) throw new Error(`Skúšobné zostavenie zlyhalo:\n${vysledok.stdout}\n${vysledok.stderr}`);
}

/**
 * Zostaví web tak ako GitHub: ceny si pri tom vypýta od bežiaceho skúšobného zázemia.
 * Vráti { ok, vystup } – zlyhanie je pri niektorých skúškach správny výsledok.
 */
export function zostavZDatabazy(kam) {
  return new Promise((hotovo) => {
    const beh = spawn(`npx astro build --outDir "${path.relative(KOREN, kam).replaceAll('\\', '/')}"`, {
      cwd: KOREN,
      shell: true,
      env: { ...process.env, ABC_SKUSKA: JSON.stringify({ zazemie: { adresa: `http://127.0.0.1:${PORT}`, verejnyKluc: VEREJNY_KLUC } }), ABC_REZIM: 'github' },
    });
    let vystup = '';
    beh.stdout.on('data', (d) => (vystup += d));
    beh.stderr.on('data', (d) => (vystup += d));
    beh.on('close', (kod) => hotovo({ ok: kod === 0, vystup }));
  });
}
