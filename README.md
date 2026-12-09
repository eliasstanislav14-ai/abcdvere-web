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
| `npm run priprav-podklady` | zo surových podkladov vyrobí súbory pre web (logo, dekory, obrázky dverí, fotky realizácií, galéria); jednotlivé kroky: `npm run priprav-podklady -- katalogy` (PDF katalógy a ich obálky), `-- galeria`, `-- katalog-dvere` (obrázky dverí a vzorky dekorov z Akciového katalógu) |
| `npm run snimky` | odfotí web v rôznych veľkostiach obrazovky a skontroluje ho (treba mať spustený náhľad); beží asi 2 minúty, po 6 minútach sa sám ukončí, priebeh zapisuje do `test-vystupy/snimky/priebeh.log` |
| `npm run snimky-podstranky` | po `npm run build` sám prekliká a odfotí stránky `/skladom/`, `/katalogy/`, `/realizacie/` a dopytový formulár na šírkach 360, 390, 768 a 1440 px (filtre, ceny na kartách oproti dátam, klávesnica, odkazy na PDF, metadáta fotiek); formulár pri tom nič naozaj neodošle |
| `node scripts/test-showroom.mjs` | vyskúša, čo web ukáže pred sťahovaním showroomu a po ňom |
| `npm run test-otvorene` | preverí výpočet „Dnes otvorené do… / Zatvorené, otvárame…“ |
| `npm run kontrola-cien` | každú cenu a názov modelu z `src/data/dvere.json` vyhľadá v katalógu a v prepise letákov, vypíše nezhody a zapíše tabuľku `KONTROLA-CIEN.md` pre majiteľa a dve PDF do `test-vystupy/` (nič z toho sa nezverejňuje) |
| `npm run novy-katalog -- "cesta/k/novemu.pdf"` | porovná nové vydanie Akciového katalógu s dátami na webe a zapíše návrh zmien do `test-vystupy/NOVY-KATALOG.md` (postup je v `NAVOD.md`) |

## Kde čo je

- `src/data/firma.ts` – údaje firmy (adresa, telefón, hodiny, sviatky, odkazy)
- `src/data/uvod.ts` – texty úvodnej obrazovky a štyri dvere (slovo, dovetok, obrázok v nálepke, dekor, kam vedú)
- `src/lib/ikony.ts` – sada jednoduchých obrázkov (nálepky na dverách, Facebook, Instagram)
- `src/data/navigacia.ts` – položky menu v hlavičke
- `src/styles/hodnoty.css` – farby, písmo a rozostupy na jednom mieste
- `src/data/dvere.json` – **všetky modely, dekory a ceny** pre hlavnú stránku aj vyhľadávač `/skladom/` (pri zmene cien upraviť aj dátum `aktualizovane`)
- `src/data/katalogy.json` – katalógy a letáky na stránke `/katalogy/`; `src/data/galeria.json` – fotky na stránke `/realizacie/`
- `src/components/hladac/` – vyhľadávač dverí (filtre, karty); `src/components/Dopyt.astro` a `src/lib/dopyt.ts` – dopytový formulár a jeho odosielanie
- `public/katalogy/` – PDF na stiahnutie (kopíruje ich tam `priprav-podklady -- katalogy`)
- `NAVOD.md` – postupy „nový Akciový katalóg“ a „výmena katalógu na stiahnutie“
- `src/data/sortiment.ts`, `spolupraca.ts`, `otazky.ts`, `showroom.ts`, `realizacie.ts` – texty sekcií hlavnej stránky
- `src/assets/modely/`, `src/assets/vzorky/`, `src/assets/realizacie/` – obrázky dverí, vzorky dekorov a fotky (vyrába ich `priprav-podklady`)
- `src/components/` – hlavička, úvod, dvere, sekcie hlavnej stránky, pätička
- `nasadenie.config.mjs` – prepínač medzi skúšobnou adresou a ostrou doménou
- `scripts/priprav-podklady.mjs` a `scripts/kroky/` – spracovanie loga, dekorov, fotiek, galérie a katalógov
