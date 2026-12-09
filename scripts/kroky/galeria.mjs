/**
 * GALÉRIA REALIZÁCIÍ
 *
 * Z fotiek hotových prác v priečinku `podklady/` (ten sa nikdy nezverejňuje)
 * vyrobí fotky pre podstránku s celou galériou a zoznam pre web.
 *
 * Spustenie:
 *   node scripts/kroky/galeria.mjs
 *
 * Čo vznikne:
 *   src/assets/galeria/<skupina>-NN.jpg          fotky na výšku 3 : 4, bez metadát
 *   src/data/galeria.json                        zoznam fotiek, skupín a popisov
 *   test-vystupy/galeria/harok-<skupina>-N.jpg   kontrolné hárky na pozretie (nezverejňujú sa)
 *
 * Výber fotiek je v tabuľke GALERIA nižšie. Zdôvodnenie pri každej zdrojovej
 * fotke (zaradená / vyradená a prečo) je v `test-vystupy/galeria/VYBER.md`.
 *
 * SÚKROMIE: na zverejnenej fotke nesmú byť ľudia, mená na zvončekoch, čísla bytov
 * a domov, ŠPZ áut ani čitateľné štítky. Pri každej novej fotke si pozri výsledok
 * na kontrolnom hárku – po oreze 3 : 4 sa do záberu môže dostať niečo iné, než čakáš.
 */
import sharp from 'sharp';
import { mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KOREN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const PODKLADY = path.join(KOREN, 'podklady');
const CIEL_FOTKY = path.join(KOREN, 'src', 'assets', 'galeria');
const CIEL_ZOZNAM = path.join(KOREN, 'src', 'data', 'galeria.json');
const CIEL_HARKY = path.join(KOREN, 'test-vystupy', 'galeria');

/** Všetky fotky v galérii sú na výšku 3 : 4. */
const POMER = 3 / 4;
/** Bežná veľkosť výstupu. */
const VELKA = { sirka: 1200, vyska: 1600 };
/** Menšia veľkosť pre fotky, z ktorých po oreze ostane málo bodov. */
const MALA = { sirka: 900, vyska: 1200 };
/** Viac než takto sa fotka nezväčšuje – bola by neostrá. */
const NAJVIAC_ZVACSENIE = 1.4;
const KVALITA = 86;

/**
 * VÝBER FOTIEK
 *
 * Poradie v zozname = poradie na webe (najlepšie prvé).
 *
 *   zaciatok  začiatok názvu zdrojového súboru
 *   popis     vecný popis pre čítačky obrazovky (bez značiek, modelov, miest a čohokoľvek osobného)
 *   orez      nepovinné – výrez zo zdrojovej fotky v bodoch { left, top, width, height };
 *             používa sa na odstránenie vodoznaku telefónu, vecí v popredí a všetkého osobného
 *   tazisko   nepovinné – ktorá časť sa zachová pri doreze na 3 : 4
 *             ('centre', 'top', 'bottom', 'left', 'right'); predvolený je stred
 */
const GALERIA = [
  {
    skupina: 'interierove',
    priecinok: 'interierove realizacia',
    fotky: [
      { zaciatok: 'f2800c51', popis: 'Troje interiérových dverí v dekore dreva s presklenými pásmi na chodbe' },
      { zaciatok: '090cf636', popis: 'Biele interiérové dvere s vodorovnými pásmi v kúpeľni s tmavým obkladom' },
      { zaciatok: '66c6b2a9', popis: 'Troje tmavých interiérových dverí s presklenými pásmi' },
      { zaciatok: '13803b72', popis: 'Dvoje interiérových dverí v dekore dreva s presklením v kúpeľni s tmavým obkladom' },
      { zaciatok: '770485b2', popis: 'Svetlosivé interiérové dvere s veľkým matným presklením' },
      { zaciatok: 'af22f276', popis: 'Dvoje sivých interiérových dverí na chodbe s parketami' },
      { zaciatok: '6d81bc72', popis: 'Chodba s bielymi interiérovými dverami a tmavou mramorovou dlažbou' },
      { zaciatok: 'ea4b1b3c', popis: 'Interiérové dvere v dekore dreva s tmavými presklenými pásmi' },
      { zaciatok: '55f7dc6d', popis: 'Biele posuvné dvere s presklenou bočnou časťou na sivej stene' },
      // Výrez: vpravo dole stála kartónová krabica.
      {
        zaciatok: 'a6cfdf2d',
        popis: 'Biele interiérové dvere s tmavým presklením v kúpeľni s mramorovým obkladom',
        orez: { left: 0, top: 180, width: 1008, height: 1344 },
      },
      { zaciatok: '92bca95c', popis: 'Dvoje bielych interiérových dverí, jedny s presklenou bočnou časťou a nadsvetlíkom' },
      { zaciatok: '68b1cfca', popis: 'Interiérové dvere v hnedom drevodekore s úzkymi vodorovnými pásmi' },
      { zaciatok: 'f1b31196', popis: 'Interiérové dvere v dekore dreva s presklenými pásmi v kúpeľni so sprchovým kútom' },
      { zaciatok: '6e57d230', popis: 'Biele interiérové dvere s tmavým zvislým presklením' },
      { zaciatok: 'e6e48924', popis: 'Dvoje béžových interiérových dverí s vodorovnými pásmi' },
      // Výrez z fotky na šírku: vľavo stáli kachle, vpravo robotický vysávač.
      {
        zaciatok: 'ccbe1fa5',
        popis: 'Dvojkrídlové posuvné dvere v dekore dreva s úzkym presklením',
        orez: { left: 478, top: 0, width: 900, height: 1200 },
      },
      { zaciatok: 'b5017d4d', popis: 'Interiérové dvere v dekore dreva v kúpeľni so sprchovým kútom a umývadlom' },
      { zaciatok: 'a1eabe02', popis: 'Biele interiérové dvere s dvoma čiernymi zvislými linkami' },
      { zaciatok: '0d6a32c6', popis: 'Dvoje bielych interiérových dverí s úzkymi presklenými pásmi' },
      // Výrez: vpravo stála práčka s logom výrobcu.
      {
        zaciatok: 'b0c40f58',
        popis: 'Interiérové dvere vo svetlom drevodekore s presklenými pásmi pri mramorovom obklade',
        orez: { left: 0, top: 100, width: 1044, height: 1392 },
      },
      { zaciatok: '8d4e7746', popis: 'Tmavohnedé kazetové dvere s presklenou bočnou časťou a nadsvetlíkom' },
      { zaciatok: '0fe7fc0d', popis: 'Interiérové dvere v dekore dreva s tenkými čiernymi linkami' },
      { zaciatok: 'e3bb83a3', popis: 'Biele interiérové dvere s vodorovnými drážkami a čiernou kľučkou' },
      { zaciatok: '1272c45a', popis: 'Interiérové dvere v dekore dreva s presklenými pásmi a čiernou kľučkou' },
      { zaciatok: '235a5423', popis: 'Tmavé dvojkrídlové kyvné dvere s okrúhlymi priezormi' },
      { zaciatok: '69396799', popis: 'Tmavosivé interiérové dvere pootvorené do toalety, steny s plastickým obkladom' },
      { zaciatok: 'b4a1b0fe', popis: 'Kazetové interiérové dvere v hnedom drevodekore' },
      { zaciatok: 'af6351f3', popis: 'Zelené hladké interiérové dvere s medenou kľučkou' },
      { zaciatok: '32240603', popis: 'Interiérové dvere v dekore dreva s úzkymi pásmi vedľa sprchového kúta' },
      // Úzka fotka (9 : 16) – do pomeru 3 : 4 sa zmestí len vrchná časť dverí.
      {
        zaciatok: 'df44f5c4',
        popis: 'Interiérové dvere v dekore dreva s veľkým matným presklením',
        orez: { left: 0, top: 60, width: 900, height: 1200 },
      },
      { zaciatok: '89a0794a', popis: 'Sivé interiérové dvere so zvislým presklením a čiernou kľučkou' },
    ],
  },
  {
    // Popisy v tejto skupine: len „Vchodové dvere do bytu …“ (farba, dekor, čo je vidno) – bez značky výrobcu.
    skupina: 'vchodove',
    priecinok: path.join('bezpecnostne dvere', 'bezpecnostne dvere'),
    fotky: [
      {
        zaciatok: '3fb7ecdb',
        popis: 'Vchodové dvere do bytu v tmavohnedom dekore dreva, vedľa interiérové dvere v dekore dreva',
      },
      // Výrez: vodoznak telefónu dole, krabica vľavo dole a domáci telefón na ľavom okraji.
      {
        zaciatok: '51669ee3',
        popis: 'Vchodové dvere do bytu v tmavosivom dekore dreva, pohľad zvnútra',
        orez: { left: 224, top: 232, width: 1236, height: 1648 },
      },
      // Snímka obrazovky telefónu – výrez len na samotnú fotku bez čiernych okrajov a líšt.
      {
        zaciatok: '9a3e5bd3',
        popis: 'Vchodové dvere do bytu v tmavohnedom dekore, pohľad z predsiene',
        orez: { left: 0, top: 390, width: 921, height: 1228 },
      },
      // Výrez: vpravo bola opretá rohožka s logom výrobcu dverí.
      {
        zaciatok: '91303a96',
        popis: 'Vchodové dvere do bytu v bielej farbe, pohľad zvnútra, vedľa biele interiérové dvere',
        orez: { left: 40, top: 130, width: 900, height: 1200 },
      },
      // Výrez: vľavo visel vešiak s kľúčmi.
      {
        zaciatok: '7d3d40cc',
        popis: 'Vchodové dvere do bytu v hnedom dekore dreva s vodorovnými drážkami, pohľad zvnútra',
        orez: { left: 110, top: 18, width: 1426, height: 1901 },
      },
      { zaciatok: '131e6239', popis: 'Vchodové dvere do bytu vo svetlom dekore dreva, pohľad zvnútra' },
    ],
  },
  {
    skupina: 'okna',
    priecinok: path.join('plastove okna a dvere', 'plastove okna a dvere'),
    fotky: [
      { zaciatok: '16d6cde1', popis: 'Biele dvojkrídlové okno s roletami deň a noc' },
      // Výrez: vodoznak telefónu vľavo dole.
      {
        zaciatok: 'd8b1378f',
        popis: 'Hnedé vchodové dvere s oblúkovými presklenými okienkami na žltej fasáde',
        orez: { left: 40, top: 0, width: 1371, height: 1828 },
      },
      // Výrez bližšie na okno (na pôvodnej fotke je malé).
      {
        zaciatok: '00b2cef1',
        popis: 'Biele dvojkrídlové okno s roletami deň a noc v izbe s drevenou podlahou',
        orez: { left: 407, top: 150, width: 858, height: 1144 },
      },
      // Výrez: dole bola znečistená dlažba.
      {
        zaciatok: '64dd6d07',
        popis: 'Biele vchodové dvere s úzkym matným presklením, pohľad zvnútra',
        orez: { left: 30, top: 0, width: 1080, height: 1440 },
      },
      // Výrez: pod oknami ležala stavebná sutina.
      {
        zaciatok: '5e469457',
        popis: 'Vysoké okná v dekore dreva s mriežkou v skle na novostavbe',
        orez: { left: 160, top: 97, width: 863, height: 1151 },
      },
      // 35de9f3e (rozostavaný dom v krajine) je zámerne vynechaná: je na nej celý dom zákazníka a okno je malé.
    ],
  },
];

// ---------------------------------------------------------------------------

const kb = (bajty) => `${Math.round(bajty / 1024)} kB`;
const relativne = (cesta) => path.relative(KOREN, cesta).replaceAll('\\', '/');
const cislo = (i) => String(i + 1).padStart(2, '0');

/**
 * Skontroluje, že v súbore naozaj nie sú metadáta (EXIF vrátane GPS, XMP, IPTC, farebný
 * profil ICC ani poznámka). Pri náleze skript skončí chybou.
 */
async function overBezMetadat(subor) {
  const m = await sharp(subor).metadata();
  const najdene = ['exif', 'xmp', 'iptc', 'icc'].filter((kluc) => m[kluc]);

  // Druhá, nezávislá kontrola priamo v súbore: pred obrazovými dátami smie byť z doplnkových
  // blokov len povinná hlavička JFIF (APP0). Bloky APP1 – APP15 a COM nesú metadáta.
  const bajty = await readFile(subor);
  let i = 2;
  while (i + 4 <= bajty.length && bajty[i] === 0xff) {
    const znacka = bajty[i + 1];
    if (znacka === 0xda) break; // začiatok obrazových dát
    if ((znacka >= 0xe1 && znacka <= 0xef) || znacka === 0xfe) {
      najdene.push(znacka === 0xfe ? 'poznámka (COM)' : `blok APP${znacka - 0xe0}`);
    }
    i += 2 + bajty.readUInt16BE(i + 2);
  }

  if (najdene.length > 0) {
    throw new Error(`V súbore ${relativne(subor)} ostali metadáta: ${najdene.join(', ')}`);
  }
}

/** Rozmery fotky po otočení podľa EXIF (telefóny ukladajú fotku naležato a otočenie len poznačia). */
async function rozmeryPoOtoceni(subor) {
  const { width, height, orientation } = await sharp(subor).metadata();
  return orientation >= 5 ? { sirka: height, vyska: width } : { sirka: width, vyska: height };
}

/**
 * Spracuje jednu fotku: otočenie podľa EXIF, prípadný vlastný výrez, orez na 3 : 4,
 * jemné vyrovnanie jasu, žiadne filtre. Metadáta sa do výstupu nezapisujú.
 * Vráti veľkosť výstupu a zväčšenie oproti zdroju.
 */
async function spracuj(zdroj, { zaciatok, orez, tazisko = 'centre' }, vystup) {
  const cela = await rozmeryPoOtoceni(zdroj);
  if (orez) {
    const mimo =
      orez.left < 0 || orez.top < 0 || orez.left + orez.width > cela.sirka || orez.top + orez.height > cela.vyska;
    if (mimo) {
      throw new Error(`Fotka ${zaciatok}…: výrez siaha mimo fotky (${cela.sirka} × ${cela.vyska} px).`);
    }
  }

  // Koľko bodov zdroja ostane na šírku po doreze na 3 : 4 – podľa toho sa volí veľkosť výstupu.
  const oblast = orez ? { sirka: orez.width, vyska: orez.height } : cela;
  const sirkaVyrezu = Math.min(oblast.sirka, oblast.vyska * POMER);
  const velkost = [VELKA, MALA].find((v) => v.sirka / sirkaVyrezu <= NAJVIAC_ZVACSENIE);
  if (!velkost) {
    throw new Error(
      `Fotka ${zaciatok}…: po oreze ostane len ${Math.round(sirkaVyrezu)} px na šírku – ` +
        `aj menší výstup by ju zväčšil viac než ${NAJVIAC_ZVACSENIE}×. Fotku vyraď alebo zväčši výrez.`,
    );
  }

  let obrazok = sharp(zdroj).rotate();
  if (orez) obrazok = obrazok.extract(orez);
  await obrazok
    .resize({ width: velkost.sirka, height: velkost.vyska, fit: 'cover', position: tazisko })
    .normalise({ lower: 0.5, upper: 99.5 })
    .jpeg({ quality: KVALITA, mozjpeg: true })
    .toFile(vystup);

  return { ...velkost, zvacsenie: velkost.sirka / sirkaVyrezu };
}

/** Zmaže staré výstupy, ktoré už do výberu nepatria (len súbory, ktoré vyrába tento skript). */
async function zmazNadbytocne(priecinok, vzor, ponechat) {
  for (const subor of await readdir(priecinok)) {
    if (vzor.test(subor) && !ponechat.has(subor)) {
      await rm(path.join(priecinok, subor));
      console.log(`  zmazaný starý súbor ${relativne(path.join(priecinok, subor))}`);
    }
  }
}

/**
 * Kontrolné hárky: hotové fotky po šiestich vedľa seba, pod každou názov výstupu
 * a začiatok názvu zdroja. Slúžia na rýchlu kontrolu súkromia a orezov.
 */
async function kontrolneHarky(fotky) {
  const NA_HAROK = 6;
  const STLPCE = 3;
  const DLAZDICA = { sirka: 480, vyska: 640 };
  const POPISOK = 58;
  const MEDZERA = 16;

  await mkdir(CIEL_HARKY, { recursive: true });
  const vyrobene = new Set();

  for (const { skupina } of GALERIA) {
    const zoSkupiny = fotky.filter((f) => f.skupina === skupina);
    for (let od = 0; od < zoSkupiny.length; od += NA_HAROK) {
      const davka = zoSkupiny.slice(od, od + NA_HAROK);
      const riadky = Math.ceil(davka.length / STLPCE);
      const sirka = MEDZERA + STLPCE * (DLAZDICA.sirka + MEDZERA);
      const vyska = MEDZERA + riadky * (DLAZDICA.vyska + POPISOK + MEDZERA);

      const vrstvy = [];
      let popisky = '';
      for (const [i, fotka] of davka.entries()) {
        const x = MEDZERA + (i % STLPCE) * (DLAZDICA.sirka + MEDZERA);
        const y = MEDZERA + Math.floor(i / STLPCE) * (DLAZDICA.vyska + POPISOK + MEDZERA);
        vrstvy.push({
          input: await sharp(fotka.cesta).resize({ width: DLAZDICA.sirka, height: DLAZDICA.vyska }).toBuffer(),
          left: x,
          top: y,
        });
        popisky +=
          `<text x="${x}" y="${y + DLAZDICA.vyska + 24}" font-size="20" font-weight="bold">${fotka.subor}</text>` +
          `<text x="${x}" y="${y + DLAZDICA.vyska + 48}" font-size="18">zdroj ${fotka.zaciatok}… · ${fotka.sirka} × ${fotka.vyska} px</text>`;
      }
      vrstvy.push({
        input: Buffer.from(
          `<svg xmlns="http://www.w3.org/2000/svg" width="${sirka}" height="${vyska}" font-family="Arial, sans-serif" fill="#111">${popisky}</svg>`,
        ),
        left: 0,
        top: 0,
      });

      const nazov = `harok-${skupina}-${od / NA_HAROK + 1}.jpg`;
      await sharp({ create: { width: sirka, height: vyska, channels: 3, background: '#ffffff' } })
        .composite(vrstvy)
        .jpeg({ quality: 88 })
        .toFile(path.join(CIEL_HARKY, nazov));
      vyrobene.add(nazov);
      console.log(`  ${relativne(path.join(CIEL_HARKY, nazov))}  (${davka.length} fotiek)`);
    }
  }

  const skupiny = GALERIA.map((g) => g.skupina).join('|');
  await zmazNadbytocne(CIEL_HARKY, new RegExp(`^harok-(${skupiny})-\\d+\\.jpg$`), vyrobene);
}

/** Vyrobí fotky galérie, zoznam pre web a kontrolné hárky. */
export async function galeria() {
  console.log('Galéria realizácií:');
  await mkdir(CIEL_FOTKY, { recursive: true });

  const fotky = [];
  const pouzite = new Set();

  for (const { skupina, priecinok, fotky: vyber } of GALERIA) {
    const zdroje = path.join(PODKLADY, priecinok);
    const subory = await readdir(zdroje);

    for (const [i, polozka] of vyber.entries()) {
      const zdroj = subory.find((s) => s.startsWith(polozka.zaciatok));
      if (!zdroj) throw new Error(`Fotka ${polozka.zaciatok}… sa v priečinku ${relativne(zdroje)} nenašla.`);
      if (pouzite.has(zdroj)) throw new Error(`Fotka ${polozka.zaciatok}… je vo výbere dvakrát.`);
      pouzite.add(zdroj);
      if (!polozka.popis?.trim()) throw new Error(`Fotka ${polozka.zaciatok}… nemá popis.`);

      const subor = `${skupina}-${cislo(i)}.jpg`;
      const cesta = path.join(CIEL_FOTKY, subor);
      const { sirka, vyska, zvacsenie } = await spracuj(path.join(zdroje, zdroj), polozka, cesta);
      await overBezMetadat(cesta);

      const { size } = await stat(cesta);
      const poznamky = [polozka.orez ? 'vlastný výrez' : '', zvacsenie > 1 ? `zväčšené ${zvacsenie.toFixed(2)}×` : '']
        .filter(Boolean)
        .join(', ');
      console.log(
        `  ${relativne(cesta)}  ← ${polozka.zaciatok}…  (${sirka} × ${vyska}, ${kb(size)}${poznamky ? `, ${poznamky}` : ''})`,
      );
      fotky.push({ subor, skupina, popis: polozka.popis.trim(), zaciatok: polozka.zaciatok, cesta, sirka, vyska });
    }
  }

  const skupiny = GALERIA.map((g) => g.skupina).join('|');
  await zmazNadbytocne(CIEL_FOTKY, new RegExp(`^(${skupiny})-\\d{2}\\.jpg$`), new Set(fotky.map((f) => f.subor)));

  // Zoznam pre web – len to, čo stránka potrebuje. Názvy zdrojových súborov sa nezverejňujú.
  const zoznam = { fotky: fotky.map(({ subor, skupina, popis }) => ({ subor, skupina, popis })) };
  await writeFile(CIEL_ZOZNAM, `${JSON.stringify(zoznam, null, 2)}\n`, 'utf8');
  const pocty = GALERIA.map((g) => `${g.skupina} ${fotky.filter((f) => f.skupina === g.skupina).length}`).join(', ');
  console.log(`  ${relativne(CIEL_ZOZNAM)}  (${fotky.length} fotiek: ${pocty})`);
  console.log('  kontrola metadát: všetky fotky sú bez EXIF, GPS, XMP, IPTC a ICC');

  console.log('Kontrolné hárky galérie (nezverejňujú sa):');
  await kontrolneHarky(fotky);
}

// Priame spustenie: node scripts/kroky/galeria.mjs
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await galeria();
  console.log('Hotovo.');
}
