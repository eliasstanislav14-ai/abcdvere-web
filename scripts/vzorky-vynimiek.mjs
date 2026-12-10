/**
 * VZOROVÉ VÝNIMKY Z HODÍN pre skúšky (test-vynimky.mjs, kontrola-etapa4.mjs) – v tvare,
 * v akom ich posiela zázemie (funkcia verejne_hodiny). Vymyslené, nie plány firmy.
 */
const zatvorene = (od, koniec = od, oznam = '') => ({ od, do: koniec, otvorene: false, hodiny: null, oznam });
const otvorene = (den, casOd, casDo, oznam = '') => ({ od: den, do: den, otvorene: true, hodiny: { od: casOd, do: casDo }, oznam });

export const VZORKY = {
  // Dovolenka cez prelom roka a otvorené na Silvestra dopoludnia (novšia výnimka má prednosť).
  dovolenka: [
    zatvorene('2026-12-23', '2027-01-06', 'Do 6. januára máme dovolenku. Dopyty vybavujeme e-mailom.'),
    otvorene('2026-12-31', '9:00', '12:00'),
  ],
  // Otvorené vo sviatok (Traja králi).
  sviatok: [otvorene('2027-01-06', '9:00', '12:00', 'Na Troch kráľov máme otvorené dopoludnia, do 12:00.')],
  // Prekrývajú sa – platí tá, ktorá je v zozname neskôr.
  prekryv: [zatvorene('2027-07-01', '2027-07-16', 'Letná dovolenka'), otvorene('2027-07-12', '10:00', '13:00'), zatvorene('2027-07-14', '2027-07-15')],
  prekryvNaopak: [otvorene('2027-07-12', '10:00', '13:00'), zatvorene('2027-07-01', '2027-07-16', 'Letná dovolenka')],
  // Nezmysly sa preskočia, platný záznam ostane.
  chybne: [
    zatvorene('2027-02-31'),
    zatvorene('2027-03-15', '2027-03-10'),
    { od: '2027-03-16', do: '2027-03-16', otvorene: 'dovolenka', hodiny: null, oznam: '' },
    { od: '2027-03-17', do: '2027-03-17', otvorene: true, hodiny: null, oznam: '' },
    otvorene('2027-03-18', '14:00', '9:00'),
    null,
    'ahoj',
    {},
    zatvorene('2027-03-19', '2027-03-19', 'Platný riadok'),
  ],
  prazdne: [],
};
