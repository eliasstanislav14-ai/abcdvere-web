/**
 * SKÚŠKA ÚPRAV CIEN – pravidlá, podľa ktorých správa aj zostavenie webu menia ceny,
 * popis zmien slovom a kontrola preklepov; tak isto pravidlá pre katalógy a letáky.
 * Beží na skutočných dátach (dvere.json, katalogy.json), nič nikam neposiela.
 *
 * Spustenie:  npm run test-ceny
 */
import { readFileSync } from 'node:fs';
import { dekoryRiadka, rozbal, slug } from '../src/lib/dvere-rozbal.ts';
import { coPotvrdit, upravKatalogy, velkostText, zdrojJeNaWebe } from '../src/lib/katalogy-upravy.ts';
import { opisZmienKatalogov } from '../src/lib/zmeny-katalogov.ts';
import { cenyPolozky, KLUC_MONTAZ, KLUC_OD, opisZmienSofie, podozriveSofia, polozkySofie, upravaSofie, upravSofiu } from '../src/lib/sofia-ceny.ts';
import { doRodin } from '../src/lib/rodiny.ts';
import { cenyRiadka, dostupnostRiadka, klucModelu, OBJEDNAVKA, riadkyPodlaKluca, uprav } from '../src/lib/upravy.ts';
import { citajCenu, hodnotyRiadka, opisZmien, podozriveCeny, popisZmien, rozdielyOdLetakov, rovnake, skratMena, spojUpravy, upravaZHodnot } from '../src/lib/zmeny-cien.ts';

const subor = JSON.parse(readFileSync(new URL('../src/data/dvere.json', import.meta.url), 'utf8'));
let chyby = 0;
let pocet = 0;
const citatelne = (x) => JSON.stringify(x)?.replaceAll('\u00a0', ' ').replaceAll('\u2060', '');
const over = (popis, skutocne, ocakavane = true) => {
  pocet++;
  if (citatelne(skutocne) === citatelne(ocakavane)) return;
  chyby++;
  console.log(`CHYBA ${popis}: ${citatelne(skutocne)}  (čakalo sa ${citatelne(ocakavane)})`);
};

const miesta = riadkyPodlaKluca(subor);
const KLEOPATRA = [...miesta.keys()].filter((k) => miesta.get(k).blok.modely[0].nazov === 'Kleopatra');
const LETAK2 = KLEOPATRA.find((k) => k.startsWith('riadok:l2-'));
const LAURENCIA = [...miesta.keys()].find((k) => miesta.get(k).blok.modely[0].nazov === 'Laurencia 1');
const SPOLOCNA = [...miesta.keys()].find((k) => miesta.get(k).blok.modely.length === 6 && k.includes('laurencia-1'));
const cena = (kluc, ktora, nova) => ({ [kluc]: { ceny: { [ktora]: [cenyRiadka(miesta.get(kluc).riadok).find((c) => c.kluc === ktora).cena, nova] } } });
const model = (upravy, nazov) => rozbal(uprav(subor, upravy).subor).find((m) => m.id === slug(nazov));
const zaklad = JSON.stringify(subor);

// --- Kľúče -------------------------------------------------------------------------------
over('každá ponuka má vlastný kľúč', miesta.size, subor.bloky.reduce((n, b) => n + b.riadky.length, 0));
over('kľúče prejdú kontrolou databázy', [...miesta.keys()].filter((k) => !/^riadok:[a-z0-9-]{1,160}$/.test(k)), []);
over('aj kľúče modelov', subor.bloky.flatMap((b) => b.modely).filter((m) => !/^model:[a-z0-9-]{1,160}$/.test(klucModelu(slug(m.nazov)))), []);
over('dekory prejdú kontrolou databázy', [...miesta.values()].flatMap(({ blok, riadok }) => dekoryRiadka(subor, riadok, blok.zdroj)).filter((d) => !/^[a-z0-9-]{1,60}$/.test(d.id)), []);

// --- Použitie úprav ------------------------------------------------------------------------
over('bez úprav sa nič nezmení', rozbal(uprav(subor, {}).subor), rozbal(subor));
over('zmena ceny', model(cena(LETAK2, 'ceny.0', 179), 'Kleopatra').cenaOd, 179);
over('cena spoločná pre rámček platí pre všetky modely', ['Laurencia 1', 'Laurencia 6'].map((n) => Math.min(...model(cena(SPOLOCNA, 'falcove.0', 111), n).ponuky.flatMap((p) => p.ceny.map((c) => c.cena)))), [111, 111]);
over('úprava zo starého katalógu sa nepoužije', (() => { const v = uprav(subor, { [LETAK2]: { ceny: { 'ceny.0': [1, 179] } } }); return [v.neplatne, rozbal(v.subor).find((m) => m.id === 'kleopatra').cenaOd]; })(), [[`${LETAK2} ceny.0`], 175]);
over('neznáma ponuka a model sa ohlásia', uprav(subor, { 'riadok:nic': {}, 'model:nic': { skryty: true } }).neplatne, ['riadok:nic', 'model:nic']);
over('skrytý model zmizne z ponuky aj z hlavnej stránky', (() => { const s = uprav(subor, { 'model:kleopatra': { skryty: true } }).subor; return [rozbal(s).some((m) => m.id === 'kleopatra'), s.hlavnaStranka.map((p) => p.model).includes('Kleopatra'), s.hlavnaStranka.filter((p) => p.velkost === 'velky').map((p) => p.model)]; })(), [false, false, ['Negra pokoj', 'Enzo pokoj', 'Patras']]);
over('skrytie jedného modelu z rámčeka nechá ostatné', [model({ 'model:laurencia-2': { skryty: true } }, 'Laurencia 2'), model({ 'model:laurencia-2': { skryty: true } }, 'Laurencia 3')?.nazov], [undefined, 'Laurencia 3']);
const dekoryL2 = dekoryRiadka(subor, miesta.get(LETAK2).riadok, 'x').map((d) => d.id);
over('skrytý dekor', model({ [LETAK2]: { skryte: [dekoryL2[0]] } }, 'Kleopatra').ponuky.flatMap((p) => p.dekory.map((d) => d.id)).includes(dekoryL2[0]), false);
over('ponuka bez dekorov zmizne celá', model({ [LETAK2]: { skryte: dekoryL2 } }, 'Kleopatra').ponuky.length, model({}, 'Kleopatra').ponuky.length - 1);
const naObjednavku = Object.fromEntries(KLEOPATRA.map((k) => [k, { dostupnost: OBJEDNAVKA }]));
over('presun na objednávku vyradí model z hlavnej stránky', [model(naObjednavku, 'Kleopatra').cenaOdSkladom, uprav(subor, naObjednavku).subor.hlavnaStranka.some((p) => p.model === 'Kleopatra')], [undefined, false]);
const OBJEDNAVKOVY = [...miesta].find(([, m]) => m.blok.dostupnost === 'objednavka');
over('presun na sklad', dostupnostRiadka({ blok: OBJEDNAVKOVY[1].blok, riadok: uprav(subor, { [OBJEDNAVKOVY[0]]: { dostupnost: 'do 7 pracovných dní' } }).subor.bloky.flatMap((b) => b.riadky).find((r) => r.dostupnost) }), 'do 7 pracovných dní');
over('skryť sa dá aj všetko', rozbal(uprav(subor, Object.fromEntries(subor.bloky.flatMap((b) => b.modely).map((m) => [klucModelu(slug(m.nazov)), { skryty: true }]))).subor), []);
over('pôvodné dáta sa pri tom nezmenili', JSON.stringify(subor) === zaklad);

// --- Rodiny modelov ------------------------------------------------------------------------------
const rodiny = (upravy) => doRodin(subor.rodiny, rozbal(uprav(subor, upravy).subor));
over('165 modelov je v 42 kartách, 28 z nich sú rodiny', [rodiny({}).flatMap((r) => r.typy).length, rodiny({}).length, rodiny({}).filter((r) => r.typy.length > 1).length], [165, 42, 28]);
over('každé pravidlo má v cenníku aspoň dva modely', subor.rodiny.kolekcie.filter((p) => rozbal(subor).filter((m) => m.znacka === p.znacka && m.kolekcia === p.kolekcia).length < 2), []);
over('karty majú rôzne id', new Set(rodiny({}).map((r) => r.id)).size, rodiny({}).length);
over('typy sú podľa čísla', rodiny({}).find((r) => r.id === 'erkado-nemezia').typy.map((t) => t.nazov.replace('Nemézia ', '')).join(), '4,6,7,8,9,10,11,12,14,15,16');
over('sporné dvojice ostávajú oddelené', ['Negra pokoj', 'Negra PP', 'Altamura 1', 'Altamura Lux', 'Decorato', 'Belgatto', 'Verte Home G', 'Verte Home H', 'Verte Premium E', 'Verte Premium A'].filter((n) => !rodiny({}).some((r) => r.nazov === n)), []);
over('skrytý typ z rodiny zmizne, rodina ostane', rodiny({ 'model:laurencia-2': { skryty: true } }).find((r) => r.id === 'erkado-laurencia').typy.length, 5);

// --- Formulár tam a späť ------------------------------------------------------------------------
over('nezmenený formulár = žiadna úprava (všetky ponuky)', [...miesta].filter(([k, m]) => upravaZHodnot(m, hodnotyRiadka(subor, k, m, {})) !== null).map(([k]) => k), []);
const vsetkoNaraz = { [LETAK2]: { ceny: { 'ceny.0': [175, 179] }, stitok: miesta.get(LETAK2).riadok.stitok === undefined, dostupnost: OBJEDNAVKA, skryte: [dekoryL2[1]] } };
over('úprava prejde formulárom bez straty', rovnake(upravaZHodnot(miesta.get(LETAK2), hodnotyRiadka(subor, LETAK2, miesta.get(LETAK2), vsetkoNaraz)), vsetkoNaraz[LETAK2]));
over('spojenie návrhu so zverejneným', spojUpravy({ a: { skryty: true }, b: { skryty: true } }, { a: null, c: { skryty: true } }), { b: { skryty: true }, c: { skryty: true } });
over('rovnaký obsah v inom poradí', [rovnake({ a: 1, b: [1, 2] }, { b: [1, 2], a: 1 }), rovnake({ a: 1 }, { a: 1, b: 2 }), rovnake([1], { 0: 1 }), rovnake(null, {})], [true, false, false, false]);

// --- Slovom ----------------------------------------------------------------------------------------
over('mená skrátene', [skratMena(['Laurencia 1', 'Laurencia 2', 'Laurencia 3', 'Laurencia 4']), skratMena(['Baldur 1', 'Baldur 3']), skratMena(['Roma 1', 'Roma 2']), skratMena(['Decorato 1', 'Decorato 2', 'Decorato 4', 'Decorato 5', 'Decorato 6']), skratMena(['Vector E', 'Vector U']), skratMena(['Kleopatra'])],
  ['Laurencia 1 až 4', 'Baldur 1 a 3', 'Roma 1 a 2', 'Decorato 1, 2 a 4 až 6', 'Vector E a Vector U', 'Kleopatra']);
const nove = { ...cena(LETAK2, 'ceny.0', 179), 'model:binito-20': { skryty: true }, ...cena(LAURENCIA, 'ceny.1', 400) };
const zmeny = opisZmien(subor, {}, nove);
over('tri zmeny', zmeny.map((z) => [z.nazov, z.riadky]), [
  ['Kleopatra', [{ bolo: '175 €', bude: '179 €' }]],
  ['Laurencia 1', [{ co: `Cena kompletu, múr ${miesta.get(LAURENCIA).riadok.ceny?.[1][0]}`, bolo: `${miesta.get(LAURENCIA).riadok.ceny?.[1][1]} €`, bude: '400 €' }]],
  ['Binito 20', [{ bude: 'Skryje sa z webu' }]],
]);
over('do histórie', popisZmien(zmeny), 'Kleopatra: 179 €, Laurencia 1: 400 €, Binito 20: skryté');
over('spoločná cena má skrátený názov', opisZmien(subor, {}, cena(SPOLOCNA, 'falcove.0', 333))[0].kratko, 'Laurencia 1 až 6: 333 €');
over('dlhý popis sa skráti', popisZmien(zmeny, 20), 'Kleopatra: 179 € a ďalšie 2');
over('návrat späť sa popíše opačne', opisZmien(subor, nove, {}).map((z) => z.riadky.at(-1).bude), ['175 €', `${miesta.get(LAURENCIA).riadok.ceny?.[1][1]} €`, 'Znova sa ukáže na webe']);
over('rovnaký stav = žiadna zmena', opisZmien(subor, nove, structuredClone(nove)), []);
over('skrytie z hlavnej stránky sa povie', opisZmien(subor, {}, { 'model:kleopatra': { skryty: true } })[0].riadky[0].bude, 'Skryje sa z webu aj z hlavnej stránky');
over('ostatné úpravy slovom', opisZmien(subor, {}, { [LETAK2]: { stitok: true, dostupnost: OBJEDNAVKA, skryte: [dekoryL2[0]] } })[0].riadky, [
  { bolo: 'Skladom, do 7 pracovných dní', bude: 'Na objednávku, 5 až 8 týždňov' }, { bude: 'Pribudne štítok „Novinka“' }, { bude: `Skryje sa dekor ${dekoryRiadka(subor, miesta.get(LETAK2).riadok, 'x')[0].nazov}` },
]);
over('zmiznutá ponuka sa dá zahodiť', opisZmien(subor, {}, { 'riadok:nic': { stitok: true } })[0].riadky[0].bude, 'Na webe sa nič nezmení');
over('leták s inou cenou', rozdielyOdLetakov(subor, zmeny, nove), [
  { zdroj: 'Leták Nová akcia 2', jeLetak: true, veci: [{ nazov: 'Kleopatra', naLetaku: '175 €', naWebe: '179 €' }] },
  { zdroj: 'Akciový katalóg 2026/10', jeLetak: false, veci: [{ nazov: 'Laurencia 1', naLetaku: `${miesta.get(LAURENCIA).riadok.ceny?.[1][1]} €`, naWebe: '400 €' }] },
]);
over('návrat na cenu z letáku upozornenie nedá', rozdielyOdLetakov(subor, opisZmien(subor, nove, {}), {}), []);

// --- Preklepy ---------------------------------------------------------------------------------------
over('čítanie ceny', ['180', ' 180 € ', '1 790', '1\u00a0790 €', '180,-', '180,00', '1.790', '20', '20000'].map(citajCenu), [180, 180, 1790, 1790, 180, 180, 1790, 20, 20000]);
over('čo cena nie je', ['', '18o', '-5', '0', '19', '20001', '179,50', 'a', '1e3', '99999999999'].map((t) => typeof citajCenu(t)), Array(10).fill('string'));
const KRIDLO = [...miesta].find(([, m]) => m.riadok.kridlo && m.riadok.ceny?.length === 1 && m.blok.vCene.startsWith('set'));
const dnes = (kluc) => hodnotyRiadka(subor, kluc, miesta.get(kluc), {}).ceny;
const otazka = (kluc, zmena) => [...podozriveCeny(miesta.get(kluc), dnes(kluc), { ...dnes(kluc), ...zmena })].map(([k, o]) => `${k}: ${o.nadpis} ${o.text}`);
over('dnešné ceny sa na nič nepýtajú', [...miesta.keys()].flatMap((k) => otazka(k, {})), []);
over('desaťnásobok', otazka(LETAK2, { 'ceny.0': 1790 }), ['ceny.0: Nie je to preklep? 1 790 € je asi desaťkrát viac než dnešných 175 €.']);
over('o pol lacnejšie', otazka(LETAK2, { 'ceny.0': 87 }), ['ceny.0: Nie je to preklep? 87 € je o 50 % menej než dnešných 175 €.']);
over('o 30 % sa ešte nepýta', [otazka(LETAK2, { 'ceny.0': 227 }), otazka(LETAK2, { 'ceny.0': 229 }).length], [[], 1]);
over('krídlo drahšie než set', (() => { const { 'ceny.0': set, kridlo } = dnes(KRIDLO[0]); return [podozriveCeny(KRIDLO[1], { 'ceny.0': set, kridlo: set }, { 'ceny.0': set, kridlo: set + 10 }).get('kridlo')?.nadpis, kridlo < set]; })(), ['Skontrolujte krídlo.', true]);
over('preklep aj krídlo drahšie než set naraz', otazka(KRIDLO[0], { kridlo: dnes(KRIDLO[0])['ceny.0'] * 2 }).map((o) => [o.includes('preklep'), o.includes('drahšie než celý set')]), [[true, true]]);
const [prva, druha] = miesta.get(LAURENCIA).riadok.ceny.map((c) => c[1]);
over('hrubší múr lacnejší', otazka(LAURENCIA, { 'ceny.0': druha + 5 }).map((o) => o.split(' Pre')[0]), ['ceny.1: Skontrolujte hrubší múr.']);
over('rovnaká cena pre oba múry nevadí', otazka(LAURENCIA, { 'ceny.1': prva }), []);

// --- Cenník SOFIA --------------------------------------------------------------------------------------
const SOFIA = JSON.parse(readFileSync(new URL('../src/data/sofia.json', import.meta.url), 'utf8'));
const polozky = polozkySofie(SOFIA);
const STYLE_BIELA = 'riadok:sofia-style-biela';
const zo = (kluc) => polozky.find((p) => p.kluc === kluc);
const cenySofie = (upravy) => new Map(polozky.map((p) => [p.kluc, cenyPolozky(p, upravy)]));
const otazkySofie = (kluc, upravy, stare = {}) => [...podozriveSofia(polozky, zo(kluc), cenySofie(stare), cenySofie(upravy))].map(([k, o]) => `${k}: ${o.nadpis} ${o.text}`);
const noveSofia = { [KLUC_OD]: { ceny: { 'ceny.0': [479, 489] } }, [STYLE_BIELA]: { ceny: { 'ceny.1': [628, 640] } }, [KLUC_MONTAZ]: { ceny: { 'ceny.0': [245, 260] } } };
const sofiaPo = upravSofiu(SOFIA, noveSofia);
over('SOFIA: každá položka má vlastný kľúč, ktorý databáza prijme', [new Set(polozky.map((p) => p.kluc)).size, polozky.every((p) => /^riadok:[a-z0-9-]{1,160}$/.test(p.kluc) && p.ceny.every((c) => /^ceny\.[0-9]$/.test(c.kluc)))], [11, true]);
over('SOFIA: kľúče sa neprekrývajú s ostatnými dverami', polozky.some((p) => miesta.has(p.kluc)), false);
over('SOFIA: majiteľ mení každú cenu z cenníka', polozky.flatMap((p) => p.ceny.map((c) => c.cena)), [SOFIA.cenaOd, ...SOFIA.typy.flatMap((t) => t.riadky.flatMap((r) => r.ceny.map((c) => c[1]))), SOFIA.montaz.cenaBezDph]);
over('SOFIA: nové ceny sa použijú', [sofiaPo.sofia.cenaOd, sofiaPo.sofia.typy.find((t) => t.id === 'style').riadky[1].ceny, sofiaPo.sofia.montaz.cenaBezDph, sofiaPo.zmenene, sofiaPo.neplatne], [489, [['100 mm', 576], ['170 mm', 640]], 260, true, []]);
over('SOFIA: cena „od“ sa nepočíta z cien typov', upravSofiu(SOFIA, { 'riadok:sofia-gray-farby': { ceny: { 'ceny.0': [479, 450] } } }).sofia.cenaOd, 479);
over('SOFIA: pôvodný súbor sa nemení', [SOFIA.cenaOd, upravSofiu(SOFIA, {}).zmenene], [479, false]);
over('SOFIA: stará úprava po zmene súboru sa nepoužije', (({ neplatne, zmenene }) => [neplatne, zmenene])(upravSofiu(SOFIA, { [KLUC_OD]: { ceny: { 'ceny.0': [400, 420] } }, 'riadok:sofia-nic-farby': { ceny: { 'ceny.0': [1, 100] } } })), [[`${KLUC_OD} ceny.0`, 'riadok:sofia-nic-farby'], false]);
over('SOFIA: úprava SOFIE sa nehlási pri ostatných dverách', [uprav(subor, noveSofia).neplatne, opisZmien(subor, {}, noveSofia)], [[], []]);
over('SOFIA: formulár tam a späť', [upravaSofie(zo(STYLE_BIELA), cenyPolozky(zo(STYLE_BIELA), noveSofia)), upravaSofie(zo(STYLE_BIELA), cenyPolozky(zo(STYLE_BIELA), {}))], [noveSofia[STYLE_BIELA], null]);
over('SOFIA: zmeny slovom', opisZmienSofie(SOFIA, {}, noveSofia).map((z) => [z.nazov, z.popis, ...z.riadky.map((r) => [r.co, r.bolo, r.bude].filter(Boolean).join(' ')), z.kratko]), [
  ['SOFIA, cena „od“', 'na hlavnej stránke a v úvode stránky SOFIA', '479 € 489 €', 'SOFIA, cena „od“: 489 €'],
  ['SOFIA Style', 'Biela', 'Zárubňa 170 mm 628 € 640 €', 'SOFIA Style biela: 640 €'],
  ['SOFIA, montáž', 'cena bez DPH', '245 € 260 €', 'SOFIA, montáž: 260 €'],
]);
over('SOFIA: preklep', otazkySofie(STYLE_BIELA, { [STYLE_BIELA]: { ceny: { 'ceny.0': [576, 5760] } } }), [
  'ceny.0: Nie je to preklep? 5 760 € je asi desaťkrát viac než dnešných 576 €.', 'ceny.1: Skontrolujte širšiu zárubňu. Zárubňa 170 mm (628 €) je lacnejšia než zárubňa 100 mm (5 760 €).',
]);
over('SOFIA: cena „od“, ktorá nesedí s cenníkom', [otazkySofie(KLUC_OD, {}), otazkySofie(KLUC_OD, noveSofia), otazkySofie(KLUC_OD, { 'riadok:sofia-gray-farby': { ceny: { 'ceny.0': [479, 459] } } }), otazkySofie(KLUC_OD, noveSofia, noveSofia)], [
  [], ['ceny.0: Cena „od“ nesedí s cenníkom. Najnižšia cena dverí v cenníku je 479 €, na hlavnej stránke bude „od 489 €“.'],
  ['ceny.0: Cena „od“ nesedí s cenníkom. Najnižšia cena dverí v cenníku je 459 €, na hlavnej stránke bude „od 479 €“.'], [],
]);

// --- Katalógy a letáky ------------------------------------------------------------------------------
const [ZOZNAM, UDAJE] = ['katalogy', 'katalogy-subory'].map((n) => JSON.parse(readFileSync(new URL(`../src/data/${n}.json`, import.meta.url), 'utf8')));
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const pdf = (n) => ({ cesta: `katalog/${uuid(n)}`, strany: 10, bajty: 3_000_000 });
const katalog = (upravy, id) => upravKatalogy(ZOZNAM, UDAJE, upravy).skupiny.flatMap((s) => s.katalogy).find((k) => k.id === id);
const poradie = (upravy, skupina) => upravKatalogy(ZOZNAM, UDAJE, upravy).skupiny.find((s) => s.id === skupina).katalogy.map((k) => k.id);
const slovom = (stare, upravy) => opisZmienKatalogov(ZOZNAM, UDAJE, stare, upravy).map((z) => [z.nazov, ...z.riadky.map((r) => r.bude)]);
const bezZmeny = upravKatalogy(ZOZNAM, UDAJE, {});
over('bez úprav sú mená PDF pôvodné', bezZmeny.skupiny.flatMap((s) => s.katalogy).map((k) => k.pdf), ZOZNAM.skupiny.flatMap((s) => s.katalogy).map((k) => k.subor));
over('nové PDF má názov podľa vydania', katalog({ 'katalog:akciovy-katalog': { rok: '2027/03', subor: pdf(1) } }, 'akciovy-katalog').pdf, 'akciovy-katalog-2027-03.pdf');
over('zmena roka bez súboru názov PDF nemení', katalog({ 'katalog:akciovy-katalog': { rok: '2027' } }, 'akciovy-katalog').pdf, 'akciovy-katalog-2026-10.pdf');
over('dva rovnaké názvy PDF sa rozlíšia', new Set(upravKatalogy(ZOZNAM, UDAJE, {
  'katalog:a': { novy: { skupina: 'interierove', dvere: true }, nazov: 'A', rok: 'b', subor: pdf(1) }, 'katalog:a-b': { novy: { skupina: 'interierove', dvere: true }, nazov: 'A b', subor: pdf(2) },
}).skupiny.flatMap((s) => s.katalogy).map((k) => k.pdf)).size, 12);
const invado = (u) => (({ skryty, zamknuty, pozor }) => [skryty, zamknuty, pozor])(katalog({ 'katalog:invado': u }, 'invado'));
const suhlas = { ...pdf(1), pozor: ['suhlas'] };
over('Invado bez súboru na webe nie je, s nahratým áno', [invado(null), invado({ nazov: 'X' }), invado({ subor: suhlas }), invado({ subor: suhlas, skryty: true })], [[true, true, []], [true, true, []], [false, false, ['suhlas']], [true, false, ['suhlas']]]);
const Z = (n, navyse = {}) => ({ subor: { ...pdf(n), pozor: ['zlote'] }, ...navyse });
const potvrdit = (stare, nove) => coPotvrdit(stare, nove).map(({ kluc, pozor }) => `${kluc} ${pozor}`);
over('potvrdzuje sa len to, čo zákazník ešte nevidí', [
  potvrdit({}, { 'katalog:a': Z(1), 'katalog:invado': { subor: suhlas }, 'katalog:b': { subor: pdf(2) }, 'riadok:x': { stitok: true } }),
  potvrdit({ 'katalog:a': Z(1) }, { 'katalog:a': Z(1, { rok: '2027' }) }), potvrdit({ 'katalog:a': Z(1) }, { 'katalog:a': Z(2) }), potvrdit({}, { 'katalog:a': Z(1, { skryty: true }) }),
  potvrdit({ 'katalog:a': Z(1, { skryty: true }) }, { 'katalog:a': Z(1) }), potvrdit({ 'katalog:a': Z(1) }, {}),
], [['katalog:a zlote', 'katalog:invado suhlas'], [], ['katalog:a zlote'], [], ['katalog:a zlote'], []]);
over('Invado slovom', [slovom({}, { 'katalog:invado': { subor: suhlas } }), slovom({ 'katalog:invado': { subor: suhlas } }, {}), slovom({}, { 'katalog:invado': { nazov: 'X' } })], [[['Invado', 'Pribudne na webe']], [['Invado', 'Zmizne z webu']], [['Katalóg, ktorý už na webe nie je', 'Na webe sa nič nezmení']]]);
over('veľkosť po zmenšení', (() => {
  const u = { 'katalog:akciovy-katalog': { subor: pdf(1) } };
  return [upravKatalogy(ZOZNAM, UDAJE, u), upravKatalogy(ZOZNAM, { ...UDAJE, [pdf(1).cesta]: { strany: 10, bajty: 1_500_000 } }, u)].map((s) => s.skupiny[0].katalogy.find((k) => k.id === 'akciovy-katalog').bajty);
})(), [3_000_000, 1_500_000]);
over('nový katalóg bez súboru sa nepoužije', upravKatalogy(ZOZNAM, UDAJE, { 'katalog:x': { novy: { skupina: 'interierove', dvere: true }, nazov: 'X' } }).neplatne, ['katalog:x']);
over('poradie s neznámym a chýbajúcim katalógom', poradie({ 'poradie:najpredavanejsie': { ids: ['nic', 'katalog-skladoviek'] } }, 'najpredavanejsie'), ['katalog-skladoviek', 'akciovy-katalog']);
over('skrytý leták už nie je zdroj ceny', [zdrojJeNaWebe('L2', {}), zdrojJeNaWebe('L2', { 'letak:l2': { skryty: true } }), zdrojJeNaWebe('AK', { 'katalog:akciovy-katalog': { subor: pdf(1) } })], [true, false, false]);
over('skrytý leták upozornenie na starú cenu nedá', rozdielyOdLetakov(subor, zmeny, { ...nove, 'letak:l2': { skryty: true } }).map((r) => r.zdroj), ['Akciový katalóg 2026/10']);
over('zmeny slovom', slovom({}, { 'katalog:akciovy-katalog': { rok: '2027/03', subor: pdf(1) }, 'letak:l1': { skryty: true }, 'letak:n-1': { novy: true, nazov: 'Zima', subor: { cesta: `letak/${uuid(3)}` } } }), [
  ['Leták Nová akcia 1', 'Skryje sa z webu'], ['Leták Zima', 'Pribudne na webe'], ['Akciový katalóg', 'Nové PDF', '2027/03'],
]);
const VLASTNY = { novy: { skupina: 'interierove', dvere: true }, nazov: 'Zimný', subor: pdf(3) };
over('zmazanie vlastného slovom', [
  slovom({ 'katalog:zimny': VLASTNY }, {}), slovom({ 'katalog:zimny': { ...VLASTNY, skryty: true } }, {}), slovom({ 'letak:n-1': { novy: true, nazov: 'Zima', subor: { cesta: `letak/${uuid(2)}` } } }, {}),
].map(([[nazov, bude]]) => [nazov, bude]), [['Zimný', 'Zmizne z webu'], ['Zimný', 'Odoberie sa, na webe už skrytý bol'], ['Leták Zima', 'Zmizne z webu']]);
over('návrat slovom', slovom({ 'katalog:akciovy-katalog': { rok: '2027/03', subor: pdf(1) } }, {}), [['Akciový katalóg', 'Vráti sa pôvodné PDF', '2026/10']]);
over('veľkosti', [36584843, 3412070, 52428800].map(velkostText), ['35 MB', '3,3 MB', '50 MB']);

console.log(chyby === 0 ? `VŠETKO V PORIADKU – ${pocet} skúšok.` : `${chyby} chýb z ${pocet}.`);
process.exitCode = chyby === 0 ? 0 : 1;
