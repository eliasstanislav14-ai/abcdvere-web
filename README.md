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
| `npm run priprav-podklady` | zo surových podkladov vyrobí súbory pre web (logo, dekory dverí) |
| `npm run snimky` | odfotí úvod v rôznych veľkostiach obrazovky a skontroluje ho (treba mať spustený náhľad) |
| `npm run test-otvorene` | preverí výpočet „Dnes otvorené do… / Zatvorené, otvárame…“ |

## Kde čo je

- `src/data/firma.ts` – údaje firmy (adresa, telefón, hodiny, sviatky, odkazy)
- `src/data/uvod.ts` – texty úvodnej obrazovky a štyri dvere (slovo, dovetok, obrázok v nálepke, dekor, kam vedú)
- `src/lib/ikony.ts` – sada jednoduchých obrázkov (nálepky na dverách, Facebook, Instagram)
- `src/data/navigacia.ts` – položky menu v hlavičke
- `src/styles/hodnoty.css` – farby, písmo a rozostupy na jednom mieste
- `src/components/` – hlavička, úvod, dvere, pätička
- `nasadenie.config.mjs` – prepínač medzi skúšobnou adresou a ostrou doménou
- `scripts/priprav-podklady.mjs` – spracovanie loga, dekorov, fotiek a katalógov
