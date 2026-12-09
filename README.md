# Web ABC DVERE s. r. o.

Zdrojový kód webu predajne dverí ABC DVERE v Prešove.

- Skúšobná adresa: https://eliasstanislav14-ai.github.io/abcdvere-web/
- Web sa nasadí automaticky po každej zmene v hlavnej vetve (`main`).

## Príkazy

| Príkaz | Čo robí |
|---|---|
| `npm install` | nainštaluje potrebné balíky |
| `npm run dev` | spustí náhľad webu v počítači |
| `npm run build` | skontroluje a zostaví web do priečinka `dist/` |
| `npm run priprav-podklady` | zo surových podkladov vyrobí súbory pre web (logo, dekory, obrázky dverí, fotky realizácií) |
| `npm run snimky` | odfotí web v rôznych veľkostiach obrazovky a skontroluje ho (treba mať spustený náhľad); beží asi 2 minúty, po 6 minútach sa sám ukončí, priebeh zapisuje do `test-vystupy/snimky/priebeh.log` |
| `node scripts/test-showroom.mjs` | vyskúša, čo web ukáže pred sťahovaním showroomu a po ňom |
| `npm run test-otvorene` | preverí výpočet „Dnes otvorené do… / Zatvorené, otvárame…“ |
| `npm run kontrola-cien` | každú cenu a názov modelu z `src/data/dvere.json` vyhľadá v katalógu a v prepise letákov, vypíše nezhody a zapíše tabuľku `KONTROLA-CIEN.md` pre majiteľa (tabuľka sa nezverejňuje) |

## Kde čo je

- `src/data/firma.ts` – údaje firmy (adresa, telefón, hodiny, sviatky, odkazy)
- `src/data/uvod.ts` – texty úvodnej obrazovky a štyri dvere (slovo, dovetok, obrázok v nálepke, dekor, kam vedú)
- `src/lib/ikony.ts` – sada jednoduchých obrázkov (nálepky na dverách, Facebook, Instagram)
- `src/data/navigacia.ts` – položky menu v hlavičke
- `src/styles/hodnoty.css` – farby, písmo a rozostupy na jednom mieste
- `src/data/dvere.json` – **modely skladom, dekory a ceny** (pri zmene cien upraviť aj dátum `aktualizovane`)
- `src/data/sortiment.ts`, `spolupraca.ts`, `otazky.ts`, `showroom.ts`, `realizacie.ts` – texty sekcií hlavnej stránky
- `src/assets/modely/`, `src/assets/vzorky/`, `src/assets/realizacie/` – obrázky dverí, vzorky dekorov a fotky (vyrába ich `priprav-podklady`)
- `src/components/` – hlavička, úvod, dvere, sekcie hlavnej stránky, pätička
- `nasadenie.config.mjs` – prepínač medzi skúšobnou adresou a ostrou doménou
- `scripts/priprav-podklady.mjs` – spracovanie loga, dekorov, fotiek a katalógov
