/**
 * SKÚŠKA VÝNIMIEK Z OTVÁRACÍCH HODÍN (ZADANIE.md, kapitola 6.8)
 *
 * Vezme vzorové výnimky (scripts/vzorky-vynimiek.mjs) tak, ako ich posiela zázemie,
 * a porovná, čo by web ukázal: vetu v hlavičke, riadok „Mimoriadne“ pod hodinami
 * a oznam navrchu stránky. Pri nezhode skončí chybou.
 *
 * Spustenie:  node scripts/test-vynimky.mjs
 */
import { firma } from '../src/data/firma.ts';
import { stavOtvorenia } from '../src/lib/otvorene.ts';
import { citajHodiny, citajVynimky, jeDatum, najblizsiaVynimka, popisVynimky, vynimkaDna } from '../src/lib/vynimky.ts';
import { VZORKY } from './vzorky-vynimiek.mjs';

const vzorka = (nazov) => citajVynimky(VZORKY[nazov]);
const veta = (kedy, vynimky, hodiny = firma.otvaracieHodiny) => stavOtvorenia(new Date(kedy), hodiny, firma.sviatky, firma.casovePasmo, vynimky).text;
const riadok = (vynimky, dnes) => {
  const v = najblizsiaVynimka(vynimky, dnes);
  if (!v) return '(žiadny)';
  const { kedy, stav } = popisVynimky(v, dnes);
  return `${kedy}: ${stav}`;
};
const oznam = (vynimky, dnes) => vynimkaDna(vynimky, dnes)?.oznam ?? '';

let chyby = 0;
let pocet = 0;
const over = (popis, skutocne, ocakavane) => {
  pocet++;
  const ok = JSON.stringify(skutocne) === JSON.stringify(ocakavane);
  if (!ok) chyby++;
  console.log(`${ok ? 'OK  ' : 'CHYBA'} ${popis}: ${JSON.stringify(skutocne)}${ok ? '' : `  (čakalo sa ${JSON.stringify(ocakavane)})`}`);
};

console.log('\nDovolenka cez prelom roka (23. 12. – 6. 1.) a otvorené na Silvestra dopoludnia');
const dovolenka = vzorka('dovolenka');
over('počet výnimiek', dovolenka.length, 2);
over('deň pred dovolenkou po zatvorení', veta('2026-12-22T16:00:00+01:00', dovolenka), 'Zatvorené, otvárame 31. 12. o 9:00');
over('počas dovolenky, Silvester ešte príde', veta('2026-12-28T11:00:00+01:00', dovolenka), 'Zatvorené, otvárame vo štvrtok o 9:00');
over('Silvester dopoludnia', veta('2026-12-31T10:00:00+01:00', dovolenka), 'Dnes otvorené do 12:00');
over('Silvester popoludní', veta('2026-12-31T13:00:00+01:00', dovolenka), 'Zatvorené, otvárame 7. 1. o 9:00');
over('2. januára (už len dovolenka)', veta('2027-01-02T11:00:00+01:00', dovolenka), 'Zatvorené do 6. januára');
over('po dovolenke', veta('2027-01-07T11:00:00+01:00', dovolenka), 'Dnes otvorené do 15:00');
over('riadok pod hodinami 10. 12.', riadok(dovolenka, '2026-12-10'), '23. 12. 2026 – 6. 1. 2027: zatvorené');
over('riadok pod hodinami 3. 1.', riadok(dovolenka, '2027-01-03'), '23. 12. 2026 – 6. 1. 2027: zatvorené');
over('riadok pod hodinami po dovolenke', riadok(dovolenka, '2027-01-07'), '(žiadny)');
over('oznam počas dovolenky', oznam(dovolenka, '2026-12-28'), 'Do 6. januára máme dovolenku. Dopyty vybavujeme e-mailom.');
over('oznam na Silvestra (platí výnimka bez oznamu)', oznam(dovolenka, '2026-12-31'), '');
over('oznam pred dovolenkou', oznam(dovolenka, '2026-12-22'), '');

console.log('\nOtvorené vo sviatok (Traja králi)');
const sviatok = vzorka('sviatok');
over('sviatok dopoludnia', veta('2027-01-06T10:00:00+01:00', sviatok), 'Dnes otvorené do 12:00');
over('deň pred sviatkom večer', veta('2027-01-05T16:00:00+01:00', sviatok), 'Zatvorené, otvárame zajtra o 9:00');
over('bez výnimky by bolo', veta('2027-01-05T16:00:00+01:00', []), 'Zatvorené, otvárame vo štvrtok o 9:00');
over('riadok pod hodinami', riadok(sviatok, '2027-01-01'), '6. 1.: otvorené 9:00 – 12:00');
over('oznam', oznam(sviatok, '2027-01-06'), 'Na Troch kráľov máme otvorené dopoludnia, do 12:00.');

console.log('\nPrekrývajúce sa výnimky – platí novšia');
const prekryv = vzorka('prekryv');
over('12. 7. otvorené uprostred dovolenky', veta('2027-07-12T11:00:00+02:00', prekryv), 'Dnes otvorené do 13:00');
over('13. 7. – do konca už len zatvorené', veta('2027-07-13T11:00:00+02:00', prekryv), 'Zatvorené do 16. júla');
over('5. 7. (sviatok aj dovolenka, 12. 7. sa otvára)', veta('2027-07-05T11:00:00+02:00', prekryv), 'Zatvorené, otvárame 12. 7. o 10:00');
over('oznam 13. 7.', oznam(prekryv, '2027-07-13'), 'Letná dovolenka');
over('opačné poradie: 12. 7. vyhrá dovolenka', veta('2027-07-12T11:00:00+02:00', vzorka('prekryvNaopak')), 'Zatvorené do 16. júla');

console.log('\nChybné záznamy sa preskočia, platné ostanú');
over('ostane len platný', vzorka('chybne').map((v) => `${v.od} ${v.otvorene ? 'otvorené' : 'zatvorené'} ${v.oznam}`), ['2027-03-19 zatvorené Platný riadok']);
for (const nezmysel of [undefined, null, '', '<!doctype html>', 7, {}, []]) over(`nezmyselná odpoveď ${JSON.stringify(nezmysel)} = žiadne výnimky`, citajVynimky(nezmysel), []);
over('bežná veta bez výnimiek', veta('2026-12-09T11:30:00+01:00', []), 'Dnes otvorené do 15:00');
over('predlhý oznam sa skráti', citajVynimky([{ od: '2027-01-01', do: '2027-01-01', otvorene: false, oznam: 'x'.repeat(500) }])[0].oznam.length, 240);

console.log('\nBežné hodiny zo správy webu');
const hodiny = { ...firma.otvaracieHodiny, sobota: { od: '8:30', do: '12:00' } };
over('platné hodiny', citajHodiny(hodiny), hodiny);
over('veta podľa nich (sobota)', veta('2026-12-12T10:00:00+01:00', [], citajHodiny(hodiny)), 'Dnes otvorené do 12:00');
over('chýba deň = neplatné', citajHodiny({ ...hodiny, streda: undefined }), null);
over('čas naopak = neplatné', citajHodiny({ ...hodiny, streda: { od: '15:00', do: '9:00' } }), null);
for (const nezmysel of [undefined, null, 'ahoj', 5, []]) over(`nezmysel ${JSON.stringify(nezmysel)}`, citajHodiny(nezmysel), null);

console.log('\nDátumy');
over('2026-12-23', jeDatum('2026-12-23'), true);
over('31. február', jeDatum('2027-02-31'), false);
over('slovenský zápis', jeDatum('23. 12. 2026'), false);

console.log(chyby === 0 ? `\nVšetko sedí (${pocet} kontrol).` : `\nNezhody: ${chyby} z ${pocet}.`);
process.exit(chyby === 0 ? 0 : 1);
