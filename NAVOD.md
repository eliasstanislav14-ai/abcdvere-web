# Návod – ako sa stará o web ABC DVERE

Návod je písaný pre človeka, ktorý nie je programátor. Zatiaľ obsahuje dva postupy z etapy 3;
správa webu cez administráciu (rezervácie, dopyty, hodiny a dovolenka) pribudne s etapou 5,
ostatné (zmena ceny, pridanie fotky do galérie) v etape 6.

Príkazy sa píšu do okna „Terminál“ v priečinku webu. Najjednoduchšie je požiadať o ne Claude –
napríklad vetou „vyšiel nový Akciový katalóg, sprav postup z návodu“.

---

## Keď bude web na abcdvere.com (pre majiteľa)

Aby vás ľudia aj Google našli a nikto si vás neplietol s inou firmou:

1. V profile firmy na Google zmeňte odkaz na web na **https://abcdvere.com**.
2. Všade uvádzajte rovnaký názov, adresu a telefón: **ABC DVERE s. r. o., Čapajevova 9, Prešov, 0918 729 707.**
   Platí to pre web, Google, Facebook, Instagram aj katalógy firiem. Po presťahovaní adresu zmeňte všade naraz.
3. Spokojných zákazníkov poproste o recenziu na Google.

---

## Dovolenka a iné otváracie hodiny (pre majiteľa)

Dovolenku, dni okolo sviatkov a výnimočné hodiny si budete nastavovať sami v administrácii webu.
Tá sa pripravuje (etapa 5) a postup krok za krokom sem doplníme spolu s ňou.

Štátne sviatky web pozná sám – v ten deň ukazuje „Zatvorené“. Dovtedy, kým nebude administrácia,
dajte vedieť Stanislavovi, ak má byť v niektorý deň zatvorené. Deň sa zapíše do nastavení webu
(`src/data/firma.ts`, časť `jednorazovo`) a web sa znova zverejní.

---

## Ceny dverí (pre majiteľa)

Všetko je v správe webu: **Web → Ceny dverí**.

Dvere, ktoré majú viac typov (napríklad Laurencia 1 až 6), sú v zozname pod jedným riadkom. Ťuknite naň a typy
sa ukážu pod ním. **Cena sa mení vždy pri konkrétnom type**, nie pri celej Laurencii. Rýchlejšie je napísať hore do
hľadania napríklad „Laurencia 3“.

Na webe sú takéto dvere na jednej karte a zákazník si typ prepne sám. Ako prvý sa ukáže najlacnejší typ, ktorý
je skladom. Keď skladom nie je žiadny, ukáže sa najlacnejší na objednávku.

---

## Ceny bezpečnostných dverí SOFIA (pre majiteľa)

Všetko je v správe webu: **Web → Ceny dverí → Bezpečnostné dvere SOFIA** (hore, nad ostatnými dverami).

1. Prepíšte ceny, ktoré sa zmenili. Vpravo alebo dole hneď vidíte, čo uvidí zákazník.
2. Ťuknite na **Uložiť návrh**. Na webe sa tým ešte nič nezmení.
3. Dole ťuknite na **Pozrieť a zverejniť**, skontrolujte zmeny a zverejnite ich.

**Ceny dverí píšte s DPH, montáž bez DPH.** Na webe je to pri nich takto napísané.

**Cena „od“** je veľká cena na hlavnej stránke. Web ju sám nepočíta: keď zmeníte najlacnejšie dvere,
prepíšte aj ju. Keby nesedela s cenníkom, správa sa pred uložením opýta.

Po prvej zmene cien zmizne z webu veta „Cenník platí od 1. 3. 2025“, lebo už by neplatila.

---

## Katalógy a letáky na stiahnutie (pre majiteľa)

Všetko je v správe webu: **Web → Katalógy a letáky**.

**Nové vydanie katalógu**

1. Ťuknite na katalóg a potom na **Vybrať nové PDF**.
2. Správa súbor skontroluje, ukáže jeho obálku a nahrá ho. Nechajte pritom stránku otvorenú.
   Keď vypadne internet, pokračuje sa tam, kde sa skončilo.
3. Prepíšte **Vydanie alebo rok** a ťuknite na **Uložiť návrh**. Na webe sa tým ešte nič nezmení.
4. Dole ťuknite na **Pozrieť a zverejniť**, skontrolujte zmeny a zverejnite ich.

**Ceny dverí sa novým katalógom ani letákom nezmenia.** Upravujú sa v časti **Ceny dverí**.
Nový Akciový katalóg pošlite aj Stanislavovi, pripraví z neho ceny a nové modely.

**Leták** vymeníte v časti **Akciové letáky**: stačí obrázok (JPG alebo PNG) alebo PDF. Skryť ho ide
jedným ťuknutím, kedykoľvek ho môžete ukázať znova.

**Zmazať** sa dajú katalógy a letáky, ktoré ste sami pridali. Pri katalógu je **Zmazať katalóg** úplne dole,
pri letáku hneď pod ním. Z webu zmizne, až keď zmenu zverejníte. Katalógy a letáky, ktoré boli na webe
od začiatku, sa zmazať nedajú: vypnite pri nich **Ukázať na webe**, zákazník ich potom neuvidí ani nestiahne.

**Veľkosť súboru.** Katalóg sa pri zverejnení sám zmenší, ale len tak, aby na ňom nebolo vidieť rozdiel.
Ceny a texty sa nemenia vôbec. Keď zostane väčší než 20 MB, pri katalógu bude napísané **veľký súbor**:
vypýtajte si od dodávateľa menšiu verziu na web a nahrajte ju namiesto neho. Súbor nad 50 MB
a pokazené alebo zamknuté PDF správa neprijme a povie, čo s tým.

**Na čo sa správa pred zverejnením opýta:**

- katalóg alebo leták má **ceny v zlotých** – zákazníci ich uvidia, zverejní sa, len keď to potvrdíte,
- výrobca v katalógu **zakazuje zverejnenie bez písomného súhlasu** (Invado) – potvrdíte, že súhlas máte.

Katalóg, ktorý je len naskenovaný obrázok bez textu, takto rozoznať nevie – pri ňom si to pozrite sami.

**Vrátiť späť** sa dá v časti **Čo sa zverejnilo**. Pri každom katalógu a letáku ostáva uložené
zverejnené a predchádzajúce vydanie. Staršie súbory správa po dvoch dňoch sama zmaže, aby sa úložisko nezaplnilo,
a pri takom stave napíše, že sa naň už vrátiť nedá.

---

## Kľúč na zverejňovanie cien (raz za rok, robí Stanislav)

Keď majiteľ v správe zverejní nové ceny, katalógy alebo letáky, databáza dá GitHubu pokyn, aby pripravil nový web.
Preukazuje sa pri tom kľúčom. Kľúč vie len spúšťať a riadiť prípravu tohto jedného webu,
kód webu zmeniť nevie.

**Kľúč platí do: 13. 12. 2027** (vytvorený 13. 12. 2026)

**Keď kľúč vyprší,** správa po zverejnení napíše „Zverejnenie teraz nejde, dajte vedieť Stanislavovi“.
Nič sa nestratí: zmeny sú uložené a na web sa dostanú samy pri dennej kontrole.
Kým sa kľúč neobnoví, trvá teda zverejnenie zvyčajne do druhého dňa namiesto pár minút.

**Ako ho obnoviť** (najlepšie týždeň pred dátumom hore):

1. Prihláste sa na GitHub do účtu `eliasstanislav14-ai` a otvorte
   [predvyplnený formulár na nový kľúč](https://github.com/settings/personal-access-tokens/new?name=ABC+DVERE+zverejnovanie+cien&description=Spusta+pripravu+webu+po+zverejneni+cien+v+sprave&target_name=eliasstanislav14-ai&expires_in=365&actions=write).
   Ručne sa k nemu dostanete cez fotku vpravo hore → Settings → Developer settings →
   Personal access tokens → Fine-grained tokens → Generate new token.
2. **Repository access:** zvoľte **Only select repositories** a vyberte jedine `abcdvere-web`.
3. **Permissions:** pri **Actions** má byť **Read and write**. GitHub si sám pridá **Metadata: Read-only**,
   to je v poriadku. Nič iné tam byť nemá, najmä nie **Contents** (kód webu) ani **Workflows**.
4. Zapíšte si dátum pri **Expiration**, kliknite na **Generate token** a kľúč skopírujte.
   GitHub ho ukáže len raz. Nikam inam ho neukladajte a nikomu ho neposielajte, ani do chatu.
5. V Supabase otvorte projekt `abcdvere`, časť **Vault**, a pri položke `github_zostavenie` vložte nový
   kľúč namiesto starého. Názov položky nemeňte.
6. Vyskúšajte to: ak správa ukazuje „Zverejnenie teraz nejde“, kliknite tam na **Skúsiť znova**.
   Inak počkajte na najbližšie zverejnenie cien. Keď sa web do pár minút zmení, kľúč funguje.
7. Starý kľúč na GitHube zmažte (Fine-grained tokens → **Delete**) a prepíšte dátum v tomto návode.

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
- v časti `zdroje`: názov vydania a cesta k novému PDF,
- v časti `rodiny`: kolekcie, ktorých typy majú byť na jednej karte (Laurencia 1 – 6). Nový typ kolekcie, ktorá
  tam už je, sa na kartu pridá sám; nová kolekcia s viacerými typmi sa tam dopíše.

**5. Kontrola cien.**

```
npm run kontrola-cien
```

Musí skončiť vetou, že všetky názvy a ceny sa na uvedených stranách našli. Vzniknú aj dve PDF
pre majiteľa v `test-vystupy/` („Kontrola cien – skladom“ a „Kontrola cien – všetky modely“) –
pošlite mu ich na odsúhlasenie **pred** zverejnením.

**6. Obrázky nových modelov.**

```
npm run priprav-podklady -- katalog-dvere miniatury
```

Vyreže z katalógu obrázky dverí, vzorky dekorov a malé obrysy dverí na prepínanie typu. Pri zostavení webu sa vypíše, ktorému modelu
obrázok alebo vzorka chýba.

**7. Nový katalóg na stiahnutie** – pozri ďalšiu kapitolu.

**8. Kontrola a zverejnenie.**

```
npm run build
npm run snimky-podstranky
npm run kontrola-rodiny
```

Druhý príkaz sám prekliká vyhľadávač, formulár, katalógy a galériu a porovná ceny na kartách
s dátami. Keď je bez problémov a majiteľ ceny odsúhlasil, zmeny sa odošlú na GitHub –
web sa potom do pár minút nasadí sám.

---

## Výmena alebo pridanie katalógu na stiahnutie (v kóde webu)

Bežne toto netreba: majiteľ si katalógy a letáky mení sám v správe. Čo v správe zmenil, má prednosť
pred týmto zoznamom. Keď teda vymeníte súbor tu, a majiteľ má v správe vlastné vydanie toho istého
katalógu, na webe ostane jeho.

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

   Skript PDF zmenší (keď to ide bez straty kvality), dá ho na web, vyrobí obálku z prvej strany,
   spočíta strany a veľkosť a zmaže z webu súbory, ktoré už v zozname nie sú.
4. `npm run build` a `npm run snimky-podstranky`, potom odoslať na GitHub.

Na čo skript dohliada sám:

- súbor väčší ako 50 MB odmietne,
- poľský katalóg Defendoor s cenami v zlotých (`pl_def`) sám na web nedá; zverejniť ho môže majiteľ v správe,
- katalóg, ktorý má v zozname `"zverejnit": false`, na web nedá (teraz Invado). Keď majiteľ má písomný
  súhlas výrobcu, nahrá ho v správe: **Web → Katalógy a letáky → Invado**.

**Akciové letáky** (obrázky Nová akcia 1 – 4): nový leták sa uloží do
`podklady/_podklady-pre-web/letaky/`, doplní do časti `letaky` v `src/data/katalogy.json`
a ten istý príkaz z neho urobí obrázok na stránku aj spoločné PDF „Akciové letáky ABC DVERE“.
Ceny z letáku treba zapísať aj do `src/data/dvere.json` a do prepisu
`podklady/_podklady-pre-web/letaky/PREPIS-LETAKOV.md` (podľa neho beží kontrola cien).
