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
| `npm run priprav-podklady` | zo surových podkladov vyrobí súbory pre web |

## Kde čo je

- `src/data/firma.ts` – údaje firmy (adresa, telefón, hodiny, odkazy)
- `nasadenie.config.mjs` – prepínač medzi skúšobnou adresou a ostrou doménou
- `scripts/priprav-podklady.mjs` – spracovanie loga, fotiek a katalógov
