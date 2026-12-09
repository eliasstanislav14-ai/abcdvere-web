# Návod – ako sa stará o web ABC DVERE

Návod je písaný pre človeka, ktorý nie je programátor. Zatiaľ obsahuje dovolenku a iné hodiny
(etapa 4) a dva postupy z etapy 3; ostatné (zmena ceny, hodín, pridanie fotky do galérie)
pribudnú v etape 6.

Príkazy sa píšu do okna „Terminál“ v priečinku webu. Najjednoduchšie je požiadať o ne Claude –
napríklad vetou „vyšiel nový Akciový katalóg, sprav postup z návodu“.

---

## Dovolenka a iné otváracie hodiny (pre majiteľa)

Zmenené hodiny si nastavujete sami v Google tabuľke „ABC DVERE – výnimky z hodín“. Netreba
programátora a web sa neprerába. Stačí zapísať riadok – web si tabuľku prečíta pri každom
otvorení stránky (zmena sa prejaví do pár minút).

![Ukážka tabuľky s dovolenkou a skráteným Silvestrom](navod/vynimky-tabulka.png)

*Ilustračný obrázok – ukazuje, čo kam patrí, nie presný vzhľad aplikácie.*

### Krok 1: zápis do tabuľky (z telefónu)

1. V telefóne otvorte aplikáciu **Tabuľky Google** a v nej tabuľku **ABC DVERE – výnimky z hodín**.
   (Prvýkrát ju otvoríte z odkazu, ktorý dostanete pri jej založení. Potom ju nájdete v zozname tabuliek.)
2. Ťuknite do prvého prázdneho riadku pod poslednou výnimkou, do stĺpca **Od**, a napíšte prvý deň,
   napríklad `23.12.2026`.
3. Do stĺpca **Do** napíšte posledný deň (aj ten sa počíta), napríklad `6.1.2027`.
   Ak ide len o jeden deň, nechajte **Do** prázdne.
4. Do stĺpca **Stav** napíšte `zatvorené` alebo `otvorené`.
5. Len pri `otvorené`: do stĺpcov **Otvorené od** a **Otvorené do** napíšte čas, napríklad `9:00` a `12:00`.
   Takto sa dá otvoriť aj v sobotu alebo vo sviatok, alebo skrátiť deň.
6. **Oznam** je nepovinný. Ak ho vyplníte, počas výnimky sa navrchu webu ukáže čierny pás s týmto textom
   (napríklad „Do 6. januára máme dovolenku. Dopyty vybavujeme e-mailom.“). Najviac asi 2 vety.
7. Hotovo – tabuľka sa ukladá sama, nič sa neodosiela.

Takto potom vyzerá web v telefóne počas dovolenky:

![Web počas dovolenky: pás s oznamom a „Zatvorené, otvárame…“](navod/vynimky-na-webe.png)

Na čo myslieť:

- Prvý riadok (Od, Do, Stav, Otvorené od, Otvorené do, Oznam) nemeňte a nepresúvajte stĺpce.
- Výnimka má prednosť pred bežnými hodinami aj pred sviatkom. Ak sa dva riadky prekrývajú,
  platí ten **nižšie** – tak sa dá napríklad uprostred dovolenky otvoriť na jedno dopoludnie.
- Staré riadky môžete nechať, web ukazuje len výnimky, ktoré platia alebo ešte prídu.
  Pre prehľadnosť ich môžete raz za čas zmazať.
- Dátum môžete písať aj s medzerami (`23. 12. 2026`), čas aj s bodkou (`9.00`).
- Riadok, ktorému web nerozumie (napríklad neexistujúci dátum), sa ticho preskočí.
  Ak sa tabuľka nedá načítať, web ukáže bežné hodiny – nikdy nie chybu.
- Nemeňte, kto má prístup k tabuľke (Zdieľať → „Ktokoľvek s odkazom – čitateľ“). Bez toho ju web neprečíta.

### Krok 2: zablokovať termíny v rezervačnom kalendári

Rezervačný kalendár na webe (Cal.com) tabuľku nečíta – berie voľné termíny z vášho Google kalendára.
Pri dovolenke preto do **Google kalendára** pridajte udalosť „Dovolenka“ na celé dni od–do a v nej
nastavte **Zaneprázdnený** (Google celodenné udalosti predvolene označuje ako „Voľný“ a tie termíny
neblokujú). Termíny v týchto dňoch z rezervácie zmiznú.

---

## Nový Akciový katalóg

Akciový katalóg vychádza viackrát do roka. Ceny vo vyhľadávači dverí (`/skladom/`) sú z neho,
preto ich treba po každom novom vydaní prejsť. Pod výsledkami vyhľadávača je vždy napísané,
z ktorého vydania ceny sú.

**1. Vložte nové PDF do podkladov.**
Súbor uložte do priečinka `podklady/katalogy + logo/`. Starý katalóg tam zatiaľ nechajte.
(Priečinok `podklady/` sa nikdy nezverejňuje.)

**2. Dajte si vyrobiť návrh zmien.**

```
npm run novy-katalog -- "podklady/katalogy + logo/NAZOV-NOVEHO-KATALOGU.pdf"
```

Na webe sa tým nič nezmení. Vznikne súbor `test-vystupy/NOVY-KATALOG.md` s piatimi zoznamami:

1. modely, ktorým sa zmenila cena (stará cena z webu a ceny, ktoré na strane pribudli),
2. modely presunuté na inú stranu,
3. rámčeky, z ktorých niektorý model vypadol,
4. modely, ktoré sa v novom katalógu nenašli,
5. texty, ktoré v starom vydaní neboli – tu sú nové modely a nové ceny.

**3. Prejdite návrh s katalógom v ruke.**
Skript číta len texty. Nevidí obrázky a nevie, či cena naozaj patrí k danému modelu – každú
zmenu treba pozrieť v PDF. Model, pri ktorom si cenou alebo dekorom nie ste istí, na web nedávajte
a zapíšte ho do `OTVORENE-BODY.md`.

**4. Zmeny sa prepíšu do dát.**
Všetky ceny, modely a dekory sú v jednom súbore `src/data/dvere.json`. Upraví sa v ňom:

- ceny, čísla strán, nové a vyradené rámčeky,
- hore v súbore: `vydanieKatalogu` (napr. „Akciový katalóg 2027/03“) a dátum `aktualizovane`,
- v časti `zdroje`: názov vydania a cesta k novému PDF.

**5. Kontrola cien.**

```
npm run kontrola-cien
```

Musí skončiť vetou, že všetky názvy a ceny sa na uvedených stranách našli. Vzniknú aj dve PDF
pre majiteľa v `test-vystupy/` („Kontrola cien – skladom“ a „Kontrola cien – všetky modely“) –
pošlite mu ich na odsúhlasenie **pred** zverejnením.

**6. Obrázky nových modelov.**

```
npm run priprav-podklady -- katalog-dvere
```

Vyreže z katalógu obrázky dverí a vzorky dekorov. Pri zostavení webu sa vypíše, ktorému modelu
obrázok alebo vzorka chýba.

**7. Nový katalóg na stiahnutie** – pozri ďalšiu kapitolu.

**8. Kontrola a zverejnenie.**

```
npm run build
npm run snimky-podstranky
```

Druhý príkaz sám prekliká vyhľadávač, formulár, katalógy a galériu a porovná ceny na kartách
s dátami. Keď je bez problémov a majiteľ ceny odsúhlasil, zmeny sa odošlú na GitHub –
web sa potom do pár minút nasadí sám.

---

## Výmena alebo pridanie katalógu na stiahnutie

Zoznam katalógov na stránke `/katalogy/` je v súbore `src/data/katalogy.json`
(názov, rok, krátky popis, z ktorého PDF v podkladoch sa berie a ako sa má volať na webe).

1. Nové PDF uložte do `podklady/katalogy + logo/`.
2. V `src/data/katalogy.json` prepíšte pri katalógu `zdroj` (názov súboru v podkladoch), `rok`
   a `subor` (názov, pod ktorým sa bude sťahovať – bez diakritiky a medzier).
   Nový katalóg sa pridá ako ďalší záznam do príslušnej skupiny.
3. Spustite:

   ```
   npm run priprav-podklady -- katalogy
   ```

   Skript skopíruje PDF na web, vyrobí obálku z prvej strany, spočíta strany a veľkosť
   a zmaže z webu súbory, ktoré už v zozname nie sú.
4. `npm run build` a `npm run snimky-podstranky`, potom odoslať na GitHub.

Na čo skript dohliada sám:

- súbor väčší ako 50 MB odmietne,
- poľský katalóg Defendoor s cenami v zlotých (`pl_def`) nezverejní nikdy,
- katalóg, ktorý má v zozname `"zverejnit": false`, na web nedá (teraz Invado – čaká sa na
  odpoveď majiteľa, či má súhlas výrobcu; `OTVORENE-BODY.md`, bod S).

**Akciové letáky** (obrázky Nová akcia 1 – 4): nový leták sa uloží do
`podklady/_podklady-pre-web/letaky/`, doplní do časti `letaky` v `src/data/katalogy.json`
a ten istý príkaz z neho urobí obrázok na stránku aj spoločné PDF „Akciové letáky ABC DVERE“.
Ceny z letáku treba zapísať aj do `src/data/dvere.json` a do prepisu
`podklady/_podklady-pre-web/letaky/PREPIS-LETAKOV.md` (podľa neho beží kontrola cien).
