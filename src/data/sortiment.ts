/**
 * ČO PREDÁVAME (ZADANIE.md, kapitola 5.3). Texty sú prevzaté zo zadania.
 */
import { skupiny } from './skupiny';

export interface PolozkaSortimentu {
  nazov: string;
  popis: string;
  /** Pri položke je tlačidlo „Poslať dopyt“ s predvyplneným názvom. */
  dopyt?: string;
  /** Stránka tejto skupiny – názov je potom odkaz. */
  stranka?: string;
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
  },
  {
    nazov: 'Dvere na mieru a atypické krídla',
    popis: 'Protipožiarne, akustické a technické dvere, neštandardné rozmery.',
  },
  {
    nazov: 'Posuvné systémy',
    popis: 'Na stenu aj do puzdra.',
    stranka: skupiny.posuvne.stranka,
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
    stranka: skupiny.bezpecnostne.stranka,
  },
  {
    nazov: 'Exteriérové vchodové dvere',
    popis: 'Oceľové Erkado, plastové a hliníkové s panelmi Despiro.',
    stranka: skupiny.vchodove.stranka,
  },
  {
    nazov: 'Plastové okná a dvere',
    popis: 'Profily Gealan a Salamander, ďalšie na požiadanie.',
    stranka: skupiny.okna.stranka,
  },
  {
    nazov: 'Podlahy',
    popis: 'Laminátové a ďalšie podľa ponuky dodávateľa.',
  },
];

export const sluzby: { nazov: string; stranka?: string }[] = [
  { nazov: 'Poradenstvo v showroome' },
  { nazov: 'Zameranie na stavbe' },
  { nazov: 'Doprava' },
  { nazov: 'Odborná montáž', stranka: skupiny.montaz.stranka },
  { nazov: 'Demontáž starých dverí' },
  { nazov: 'Obloženie pôvodnej kovovej zárubne bez búrania' },
];
