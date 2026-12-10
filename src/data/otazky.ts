/**
 * ČASTÉ OTÁZKY (ZADANIE.md, kapitola 5.6). Texty sú prevzaté zo zadania; odpoveď
 * „mimo otváracích hodín“ spomenie online rezerváciu, až keď je zázemie pripojené.
 * Množstevné zľavy sa na webe neuvádzajú (rozhodnutie majiteľa).
 */
import { jeZazemie } from '../lib/nastavenia';

export const otazky: { otazka: string; odpoved: string }[] = [
  {
    otazka: 'Ako dlho trvá dodanie dverí?',
    odpoved:
      'Vybrané modely skladom alebo v zrýchlenom dodaní máte do 7 až 10 pracovných dní. Pri dverách na objednávku a na mieru je bežná lehota 5 až 8 týždňov od úhrady zálohy.',
  },
  {
    otazka: 'Kedy objednať dvere pri rekonštrukcii?',
    odpoved:
      'Výber a zameranie riešte s predstihom, výroba trvá 5 až 8 týždňov. Samotná montáž prebieha až po dokončení omietok, maľovania a položení podláh.',
  },
  {
    otazka: 'Viete vymeniť dvere aj bez búrania kovovej zárubne?',
    odpoved:
      'Áno. Pôvodnú kovovú zárubňu vieme obložiť bez hrubého búrania, prípadne ju po dohode odborne demontujeme.',
  },
  {
    otazka: 'Čo je v cene akciového setu?',
    odpoved: 'Dverné krídlo, nastaviteľná zárubňa a kľučka. Montáž sa počíta zvlášť.',
  },
  {
    otazka: 'Môžem prísť aj mimo otváracích hodín?',
    odpoved: jeZazemie ? 'Áno, po dohode. Vyberte si termín v online rezervácii alebo zavolajte.' : 'Áno, po dohode. Stačí nám zavolať.',
  },
  {
    otazka: 'Koľko stojí montáž?',
    odpoved:
      'Montáž jedného kompletu (dvere, zárubňa a kľučka) stojí orientačne 58 € bez DPH. Presnú cenu určíme podľa zákazky po zameraní.',
  },
];
