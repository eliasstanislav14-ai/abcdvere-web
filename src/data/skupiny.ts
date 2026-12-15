/**
 * STRÁNKY SKUPÍN TOVARU (ZADANIE.md, kapitola 7 a Etapa 6)
 *
 * Adresy sú tie isté, aké mal starý web, aby ich Google aj ľudia našli. Tu sú aj údaje, ktoré
 * nie sú v dvere.json ani v sofia.json: posuvné systémy, vchodové dvere do domu, okná a montáž.
 * Pri každej skupine je napísané, z ktorého katalógu údaje sú.
 */
export interface Skupina {
  nazov: string;
  stranka: string;
}

export const skupiny = {
  interierove: { nazov: 'Interiérové dvere', stranka: 'interierove-dvere/' },
  posuvne: { nazov: 'Posuvné dvere', stranka: 'posuvne-interierove-dvere/' },
  bezpecnostne: { nazov: 'Bezpečnostné dvere do bytu', stranka: 'bezpecnostne-dvere/' },
  vchodove: { nazov: 'Vchodové dvere do domu', stranka: 'vchodove-dvere/' },
  okna: { nazov: 'Plastové okná a dvere', stranka: 'okna-plastove/' },
  montaz: { nazov: 'Montáž a výmena dverí', stranka: 'odborna-montaz/' },
} as const satisfies Record<string, Skupina>;

/** Orientačná cena montáže jedného kompletu interiérových dverí, v eurách bez DPH (ZADANIE.md, kapitola 5.6). */
export const montazInterierovych = 58;

// --- Posuvné dvere --------------------------------------------------------------------------------
// Akciový katalóg 2026/10, s. 6 a Erkado – vnútorné dvere 2026/2027, s. 198 a 204. Všetky ceny sú s DPH.

export const posuvne = {
  nastenneOd: 167.16,
  kazetaOd: 351.29,
  cenniky: [
    {
      nazov: 'Svet dverí',
      zdroj: 'Akciový katalóg 2026/10',
      riadky: [
        ['Posuvné krídlo Larisa', 100],
        ['Posuvné krídlo Larisa s čiernou hranou', 108],
        ['Posuvné krídlo Kavala alebo Patras', 170],
        ['Nástenný posuvný systém', 175],
      ],
    },
    {
      nazov: 'Erkado',
      zdroj: 'Katalóg vnútorných dverí 2026/2027',
      riadky: [
        ['Nástenný systém na jedno krídlo', 167.16, 'od'],
        ['Nástenný systém na dve krídla', 310.08, 'od'],
        ['Kazeta do steny na jedno krídlo', 351.29],
        ['Kazeta do steny na dve krídla', 702.7],
        ['Opláštenie kazety na jedno krídlo', 182.66, 'od'],
        ['Opláštenie kazety na dve krídla', 238.13, 'od'],
      ],
    },
  ] as { nazov: string; zdroj: string; riadky: [nazov: string, cena: number, od?: 'od'][] }[],
  /** Príklad výpočtu priamo z katalógu Erkado, s. 198. */
  priklad: {
    nazov: 'Erkado Magnolia 1, šírka 80 cm, posuvné na stenu',
    riadky: [
      ['Krídlo', 219.19],
      ['Koľajnica s krytom a dorazom', 167.16],
      ['Zárubňa pre múr 80 až 100 mm', 139.11],
      ['Zámok na kľúč s úchytmi', 58.67],
    ] as [nazov: string, cena: number][],
    spolu: 584.13,
  },
};

// --- Vchodové dvere do domu -------------------------------------------------------------------------
// Erkado – oceľové dvere 2025/2026, s. 11 až 19 a panely Despiro.

export const vchodove = {
  /** Obrázky vyrába scripts/kroky/skupiny.mjs. */
  modely: [
    { nazov: 'Horn 1', farba: 'dub surový', obrazok: 'horn-1' },
    { nazov: 'Arendal 2', farba: 'biela mat', obrazok: 'arendal-2' },
    { nazov: 'Lutter 1', farba: 'antracit hladký', obrazok: 'lutter-1' },
    { nazov: 'Lahti 6', farba: 'winchester', obrazok: 'lahti-6' },
    { nazov: 'Helmond 3', farba: 'biela mat', obrazok: 'helmond-3' },
    { nazov: 'Biene 1', farba: 'dub prírodný', obrazok: 'biene-1' },
  ],
  konstrukcie: [
    { nazov: 'Thermo 64', hrubka: 64, ud: '0,77', zarubna: 'oceľová, za príplatok hliníková' },
    { nazov: 'Thermo 78', hrubka: 78, ud: '0,64', zarubna: 'oceľová, za príplatok hliníková' },
    { nazov: 'Thermo Hot 78', hrubka: 78, ud: '0,63', zarubna: 'hliníková' },
    { nazov: 'Thermo Hot 88', hrubka: 88, ud: '0,60', zarubna: 'hliníková' },
  ],
  /** DP01 až DP39 a RL01 až RL09. */
  vzorovDespiro: 48,
};

// --- Plastové okná ------------------------------------------------------------------------------------
// Gealan – leták, s. 6 a 7; Salamander – systémy okien a dverí, s. 2 až 4. Od najteplejšieho.

export const okna = {
  profily: [
    { znacka: 'Gealan', nazov: 'S 9000', obrazok: 'gealan-s9000', uw: 'od 0,73', hlbka: '82,5 mm', komory: '6', tesnenia: '2 alebo 3', sklo: '54 mm', naCo: 'Pre pasívne domy' },
    { znacka: 'Salamander', nazov: 'bluEvolution 92', obrazok: 'bluevolution-92', uw: '0,74', hlbka: '92 mm', komory: '6', tesnenia: '3', sklo: '61 mm', naCo: 'Pre pasívne stavby' },
    { znacka: 'Salamander', nazov: 'bluEvolution 82', obrazok: 'bluevolution-82', uw: '0,77', hlbka: '82 mm', komory: '6', tesnenia: '3', sklo: '53 mm', naCo: 'Pre úsporné stavby' },
    { znacka: 'Gealan', nazov: 'S 8000', obrazok: 'gealan-s8000', uw: 'od 0,80', hlbka: '74 mm', komory: '5 v ráme, 6 v krídle', tesnenia: '', sklo: '48 mm', naCo: 'Pre moderné stavby' },
    { znacka: 'Salamander', nazov: 'Streamline 76', obrazok: 'streamline-76', uw: '0,97', hlbka: '76 mm', komory: '5', tesnenia: '2', sklo: '49 mm', naCo: 'Aj s rámom na rekonštrukciu' },
  ],
};
