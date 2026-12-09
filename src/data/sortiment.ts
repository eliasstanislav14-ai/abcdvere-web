/**
 * ČO PREDÁVAME (ZADANIE.md, kapitola 5.3). Texty sú prevzaté zo zadania.
 * `kotva` = miesto, na ktoré vedie odkaz z menu (kým nie je podstránka).
 */
export interface PolozkaSortimentu {
  nazov: string;
  popis: string;
  kotva?: string;
  /** Pri položke je tlačidlo „Poslať dopyt“ s predvyplneným názvom. */
  dopyt?: string;
}

export const hlavnySortiment: PolozkaSortimentu[] = [
  {
    nazov: 'Akciové sety skladom',
    popis: 'Dvere, zárubňa a kľučka v jednej cene, dodanie do 7 pracovných dní.',
  },
  {
    nazov: 'Skladové dvere Svet dverí',
    popis: 'Patras, Kavala, Larisa a ďalšie.',
  },
  {
    nazov: 'Dvere na objednávku',
    popis: 'Od výrobcov Erkado, Invado, Porta, DRE a Defendoor – stovky modelov a dekorov, falcové aj bezfalcové.',
    kotva: 'katalogy',
  },
  {
    nazov: 'Dvere na mieru a atypické krídla',
    popis: 'Protipožiarne, akustické a technické dvere, neštandardné rozmery.',
  },
  {
    nazov: 'Posuvné systémy',
    popis: 'Na stenu aj do puzdra.',
  },
  {
    nazov: 'Zárubne, kľučky a kovanie',
    popis: '',
  },
];

export const doplnkovySortiment: PolozkaSortimentu[] = [
  {
    nazov: 'Vchodové dvere do bytov',
    popis: 'Bezpečnostné dvere SOFIA a akciové dvere Classic 1.',
    dopyt: 'Bezpečnostné dvere SOFIA',
  },
  {
    nazov: 'Exteriérové vchodové dvere',
    popis: 'Oceľové Erkado, plastové a hliníkové s panelmi Despiro.',
  },
  {
    nazov: 'Plastové okná a dvere',
    popis: 'Profily Gealan a Salamander.',
  },
  {
    nazov: 'Podlahy',
    popis: 'Laminátové a ďalšie podľa ponuky dodávateľa.',
  },
];

export const sluzby: string[] = [
  'Poradenstvo v showroome',
  'Zameranie na stavbe',
  'Doprava',
  'Odborná montáž',
  'Demontáž starých dverí',
  'Obloženie pôvodnej kovovej zárubne bez búrania',
];
