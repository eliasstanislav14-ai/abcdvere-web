/**
 * ZOSTAVENIE WEBU BEZ DATABÁZY – pre kontroly vzhľadu, vyhľadávača, galérie a výnimiek.
 *
 * Web v priečinku dist/ je napojený na skutočnú databázu, kam skúšky nesmú nič zapísať.
 * Preto si tieto kontroly zostavia ten istý web bez nej (formuláre sú v skúšobnom režime).
 * Rezerváciu, dopyt a správu skúša kontrola-etapa5.mjs na skúšobnej databáze v počítači.
 */
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KOREN = fileURLToPath(new URL('../../', import.meta.url));
export const BEZ_ZAZEMIA = { zazemie: { adresa: '', verejnyKluc: '' } };

/** Zostaví web bez databázy a vráti priečinok s výsledkom (nikdy sa nenasadzuje). `rezim` = adresa webu z nasadenie.config.mjs. */
export function zostavBezZazemia(rezim = 'github') {
  const kam = `test-vystupy/dist-bez-databazy${rezim === 'github' ? '' : `-${rezim}`}`;
  console.log('Zostavujem web bez databázy…');
  const vysledok = spawnSync(`npx astro build --outDir ${kam}`, {
    cwd: KOREN,
    shell: true,
    encoding: 'utf8',
    env: { ...process.env, ABC_SKUSKA: JSON.stringify(BEZ_ZAZEMIA), ABC_REZIM: rezim },
  });
  if (vysledok.status !== 0) throw new Error(`Zostavenie zlyhalo:\n${vysledok.stdout}\n${vysledok.stderr}`);
  return path.join(KOREN, ...kam.split('/'));
}
