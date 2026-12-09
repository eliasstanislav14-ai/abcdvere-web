/**
 * SKÚŠKA ŽIVÉHO STAVU OTVORENIA
 *
 * Prejde vybrané dni a hodiny a porovná vetu, ktorú by web ukázal v hlavičke,
 * s očakávanou. Pri nezhode skončí chybou.
 *
 * Spustenie:  node scripts/test-otvorene.mjs
 */
import { firma } from '../src/data/firma.ts';
import { stavOtvorenia, strucneHodiny, velkonocnaNedela } from '../src/lib/otvorene.ts';

/** Čas zadávame tak, ako ho vidia hodiny v Prešove; posun je zimný (+01:00) alebo letný (+02:00). */
const pripady = [
  ['2026-12-09T11:30:00+01:00', 'Dnes otvorené do 15:00', 'streda cez deň'],
  ['2026-12-09T08:10:00+01:00', 'Zatvorené, otvárame dnes o 9:00', 'streda ráno'],
  ['2026-12-09T15:00:00+01:00', 'Zatvorené, otvárame zajtra o 9:00', 'streda presne o 15:00'],
  ['2026-12-07T09:30:00+01:00', 'Zatvorené, otvárame dnes o 10:00', 'pondelok pred desiatou'],
  ['2026-12-07T10:00:00+01:00', 'Dnes otvorené do 15:00', 'pondelok presne o 10:00'],
  ['2026-12-11T16:00:00+01:00', 'Zatvorené, otvárame v pondelok o 10:00', 'piatok po zatvorení'],
  ['2026-12-12T12:00:00+01:00', 'Zatvorené, otvárame v pondelok o 10:00', 'sobota'],
  ['2026-12-13T12:00:00+01:00', 'Zatvorené, otvárame zajtra o 10:00', 'nedeľa'],
  ['2026-12-23T16:00:00+01:00', 'Zatvorené, otvárame v pondelok o 10:00', 'streda pred Vianocami'],
  ['2026-12-24T11:00:00+01:00', 'Zatvorené, otvárame v pondelok o 10:00', 'Štedrý deň'],
  ['2026-12-31T16:00:00+01:00', 'Zatvorené, otvárame v pondelok o 10:00', 'Silvester po zatvorení (1. 1. je piatok)'],
  ['2027-01-05T16:00:00+01:00', 'Zatvorené, otvárame vo štvrtok o 9:00', 'utorok pred Troma kráľmi'],
  ['2027-03-25T16:00:00+01:00', 'Zatvorené, otvárame v utorok o 9:00', 'štvrtok pred Veľkou nocou 2027'],
  ['2027-03-29T11:00:00+02:00', 'Zatvorené, otvárame zajtra o 9:00', 'Veľkonočný pondelok 2027 (už letný čas)'],
  ['2027-07-02T11:00:00+02:00', 'Dnes otvorené do 15:00', 'piatok v lete'],
  ['2027-07-02T16:00:00+02:00', 'Zatvorené, otvárame v utorok o 9:00', 'piatok pred 5. júlom (pondelok sviatok)'],
  ['2027-09-15T11:00:00+02:00', 'Zatvorené, otvárame zajtra o 9:00', '15. september 2027 (streda, sviatok)'],
  ['2027-11-17T11:00:00+01:00', 'Dnes otvorené do 15:00', '17. november (pracovný deň)'],
  // Zariadenie v inom pásme: v New Yorku je ešte utorok večer, v Prešove už streda ráno.
  ['2026-12-08T22:30:00-05:00', 'Zatvorené, otvárame dnes o 9:00', 'návštevník v inom časovom pásme'],
];

let chyby = 0;
for (const [kedy, ocakavane, popis] of pripady) {
  const { text } = stavOtvorenia(new Date(kedy), firma.otvaracieHodiny, firma.sviatky, firma.casovePasmo);
  const ok = text === ocakavane;
  if (!ok) chyby++;
  console.log(`${ok ? 'OK ' : 'ZLE'}  ${popis}: „${text}“${ok ? '' : `  (čakal som „${ocakavane}“)`}`);
}

const velkaNoc = [
  [2027, 3, 28],
  [2028, 4, 16],
  [2029, 4, 1],
];
for (const [rok, mesiac, den] of velkaNoc) {
  const v = velkonocnaNedela(rok);
  const ok = v.mesiac === mesiac && v.den === den;
  if (!ok) chyby++;
  console.log(`${ok ? 'OK ' : 'ZLE'}  Veľkonočná nedeľa ${rok}: ${v.den}. ${v.mesiac}.`);
}

const kratko = strucneHodiny(firma.otvaracieHodiny);
const okKratko = kratko === 'Po 10–15, Ut–Pi 9–15';
if (!okKratko) chyby++;
console.log(`${okKratko ? 'OK ' : 'ZLE'}  krátky zápis hodín: „${kratko}“`);

if (chyby > 0) {
  console.error(`\nNezhôd: ${chyby}`);
  process.exit(1);
}
console.log('\nVšetko sedí.');
