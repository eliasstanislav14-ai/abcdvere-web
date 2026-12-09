/**
 * SKÚŠKA VÝNIMIEK Z OTVÁRACÍCH HODÍN (ZADANIE.md, kapitola 6.8)
 *
 * Prečíta vzorové tabuľky zo scripts/vzorky-vynimiek/ (tak, ako ich pošle Google)
 * a porovná, čo by web ukázal: vetu v hlavičke, riadok „Mimoriadne“ pod hodinami
 * a oznam navrchu stránky. Pri nezhode skončí chybou.
 *
 * Spustenie:  node scripts/test-vynimky.mjs
 */
import { readFileSync } from 'node:fs';
import { firma } from '../src/data/firma.ts';
import { stavOtvorenia } from '../src/lib/otvorene.ts';
import { adresaCsv, citajCas, citajDatum, citajVynimky, najblizsiaVynimka, popisVynimky, vynimkaDna } from '../src/lib/vynimky.ts';

const vzorka = (nazov) => citajVynimky(readFileSync(new URL(`./vzorky-vynimiek/${nazov}.csv`, import.meta.url), 'utf8'));
const veta = (kedy, vynimky) => stavOtvorenia(new Date(kedy), firma.otvaracieHodiny, firma.sviatky, firma.casovePasmo, vynimky).text;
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
over('počet riadkov', dovolenka.length, 2);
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
over('oznam na Silvestra (platí riadok bez oznamu)', oznam(dovolenka, '2026-12-31'), '');
over('oznam pred dovolenkou', oznam(dovolenka, '2026-12-22'), '');

console.log('\nOtvorené vo sviatok (Traja králi), zápis 6. 1. 2027 a 9.00');
const sviatok = vzorka('sviatok');
over('sviatok dopoludnia', veta('2027-01-06T10:00:00+01:00', sviatok), 'Dnes otvorené do 12:00');
over('deň pred sviatkom večer', veta('2027-01-05T16:00:00+01:00', sviatok), 'Zatvorené, otvárame zajtra o 9:00');
over('bez tabuľky by bolo', veta('2027-01-05T16:00:00+01:00', []), 'Zatvorené, otvárame vo štvrtok o 9:00');
over('riadok pod hodinami', riadok(sviatok, '2027-01-01'), '6. 1.: otvorené 9:00 – 12:00');
over('oznam s čiarkou v úvodzovkách', oznam(sviatok, '2027-01-06'), 'Na Troch kráľov máme otvorené dopoludnia, do 12:00.');

console.log('\nPrekrývajúce sa riadky – platí ten nižšie');
const prekryv = vzorka('prekryv');
over('12. 7. otvorené uprostred dovolenky', veta('2027-07-12T11:00:00+02:00', prekryv), 'Dnes otvorené do 13:00');
over('13. 7. – do konca už len zatvorené', veta('2027-07-13T11:00:00+02:00', prekryv), 'Zatvorené do 16. júla');
over('5. 7. (sviatok aj dovolenka, 12. 7. sa otvára)', veta('2027-07-05T11:00:00+02:00', prekryv), 'Zatvorené, otvárame 12. 7. o 10:00');
over('oznam 13. 7.', oznam(prekryv, '2027-07-13'), 'Letná dovolenka');
const naopak = vzorka('prekryv-naopak');
over('opačné poradie: 12. 7. vyhrá dovolenka', veta('2027-07-12T11:00:00+02:00', naopak), 'Zatvorené do 16. júla');

console.log('\nChybné riadky sa preskočia, platné ostanú');
const chybne = vzorka('chybne');
over('ostane len platný riadok', chybne.map((v) => `${v.od} ${v.otvorene ? 'otvorené' : 'zatvorené'} ${v.oznam}`), ['2027-03-19 zatvorené Platný riadok']);

console.log('\nIné poradie stĺpcov, veľké písmená, dátum z anglickej tabuľky (mesiac/deň/rok)');
const ina = vzorka('ina-hlavicka');
over('riadok prečítaný', ina.map((v) => [v.od, v.do, v.otvorene, v.oznam]), [['2027-01-04', '2027-01-05', false, 'Inventúra']]);
over('pondelok 4. 1. zatvorené', veta('2027-01-04T11:00:00+01:00', ina), 'Zatvorené do 5. januára');

console.log('\nPrázdna alebo nečitateľná tabuľka = bežné hodiny');
over('len hlavička', vzorka('prazdna'), []);
over('úplne prázdny text', citajVynimky(''), []);
over('prihlasovacia stránka Google namiesto CSV', citajVynimky('<!doctype html><html><body>Prihlásiť sa</body></html>'), []);
over('bežná veta bez tabuľky', veta('2026-12-09T11:30:00+01:00', citajVynimky('')), 'Dnes otvorené do 15:00');

console.log('\nZápisy dátumu a času');
over('23.12.2026', citajDatum('23.12.2026'), '2026-12-23');
over('23. 12. 2026', citajDatum('23. 12. 2026'), '2026-12-23');
over('2026-12-23', citajDatum('2026-12-23'), '2026-12-23');
over('12/23/2026', citajDatum('12/23/2026'), '2026-12-23');
over('31. 2. 2027 (neplatný)', citajDatum('31. 2. 2027'), null);
over('9:00', citajCas('9:00'), '9:00');
over('9.00', citajCas('9.00'), '9:00');
over('09:30:00', citajCas('09:30:00'), '9:30');
over('25:00 (neplatný)', citajCas('25:00'), null);

console.log('\nOdkaz od majiteľa → adresa CSV');
const id = '1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-abc';
over('bežný odkaz na tabuľku', adresaCsv(`https://docs.google.com/spreadsheets/d/${id}/edit?usp=sharing`), `https://docs.google.com/spreadsheets/d/${id}/export?format=csv`);
over('odkaz s hárkom', adresaCsv(`https://docs.google.com/spreadsheets/d/${id}/edit#gid=123`), `https://docs.google.com/spreadsheets/d/${id}/export?format=csv&gid=123`);
const zverejnena = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vXyz/pub?output=csv';
over('odkaz zo „Zverejniť na webe“ ostane', adresaCsv(zverejnena), zverejnena);

console.log(chyby === 0 ? `\nVšetko sedí (${pocet} kontrol).` : `\nNezhody: ${chyby} z ${pocet}.`);
process.exit(chyby === 0 ? 0 : 1);
