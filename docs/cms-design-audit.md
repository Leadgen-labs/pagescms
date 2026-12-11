# Kontrola přenosu schváleného návrhu

Neměnná předloha je `docs/redesign/statamic-pagescms.html` v návrhovém checkoutu.
SHA-256 `7FFBC318941EA419477B31E8BF9F3A76EC320966E767E217B42589AB2039D532`.
Výchozí stav skutečné aplikace pro tento audit byl `490ed12`.

| Oblast | Neshoda nalezená po srovnání | Oprava a hranice |
| --- | --- | --- |
| Editor stránky | Zdrojová stránka neměla náhled rozepsaného obsahu a místo něj zabíraly pravý panel anotace. | Textová šablona s rozpoznaným nadpisem a obsahem má stejný náhled jako redakční editor. Zobrazuje rozepsaný obsah bez zápisu a nevydává cizí HTML šablonu za skutečný web. Anotace jsou v liště editoru a **Otevřít web** míří na ověřenou veřejnou adresu. |
| Navigace a pole formulářů | Zobrazené řádky se řídily jazykem administrace. | Plné obrazovky přebírají jazyk obsahu z postranního menu. Rozpracovaný soubor zůstává jeden a změna zobrazeného jazyka nezahazuje jeho řádky. |
| Přesměrování | Místo přehledu pravidel byl vidět obecný editor souboru. | Tabulka ukazuje zdroj, cíl, aktivitu, HTTP stav a typ. Jedno pravidlo se upravuje nad stejným souborem a SHA. Hromadný import se odkazuje odděleně, pokud je nakonfigurovaný. |
| Nastavení webu | Dvě úložiště znamenala dvě samostatná tlačítka. Při psaní přípony nebyl náhled. | Jediné **Uložit změny** zapíše změněné sekce. Při částečném úspěchu popíše uloženou část a neuložená pole ponechá rozepsaná. Titulek má živý příklad. |
| Poptávky | Detail se objevil pod dlouhou tabulkou, některé údaje byly vypsané jako JSON. | Detail je nad seznamem s přesunem fokusu. Změna filtru jej zavře a ignoruje pozdní odpověď. Doručení a události jsou vysázené jako popisky a hodnoty. U editovatelného kontaktu má správce přímý odkaz na pole. |
| Média | Nabídka řádku nenabízela vstup do detailu. | První položka nabídky otevírá detail a ostatní souborové akce zůstávají dostupné. |
| Export a import | Potvrzení s ručně zadaným ID se nabízí i před otevřením kontroly. | Záhlaví, soubory a karty sjednocené. Vázané potvrzení dávky zůstává otevřené. Starší workflow přesměrování nepřijímá jednotný vstup CMS a obsahový import neváže potvrzení na zkontrolovanou revizi. Stávající tok neměníme, dokud nebude ověřené chování workflow. |
| Portfolio | Akce **Obnovit**, poznámky k metrikám a vysoké karty na telefonu odsunovaly seznam níž. | Kompaktní ikonová akce s přístupným popisem, jednořádkové filtry a krátké řádky webu se stavem. Podrobnosti jsou dál dostupné po rozbalení řádku. |

## Podmínky, které nejsou designovou odchylkou

- Maketa nabízí editaci přímo na webu jen pro pilotní českou úvodní stránku. Produkční **Ve vzhledu webu** je jiný režim a nenahrazuje ji.
- Do5minut má samostatné Astro trasy pro stávající stránky a zatím nemá redakční kolekci. Ověřená veřejná adresa nemění typ zdroje, proto sama nezpřístupní přepnutí do soukromí ani **Novou stránku**. To vyžaduje samostatné zapojení webu a ověřený publikační tok, ne CSS.
- Maketa používá ukázkové role a data. Přítomnost kalendáře, katalogu polí, přístupu k osobním údajům a provozních akcí nadále určuje oprávnění a konfigurace.

## Opakovatelná verifikace

Vizuální sada skutečného Next CMS kontroluje desktop 1440 px, 390 px a 320 px na izolovaném poskytovateli. Vedle původních průchodů kontroluje přepnutí jazyka obsahu bez přepnutí administrace, zablokování cyklu přesměrování, skutečný zápis pravidla, náhled před uložením a společný zápis obou částí nastavení. Neověřuje produkční data, doručení skutečných poptávek ani spuštění skutečného importu. Testy `test-project-urls.mjs` ověřují aliasy nasazených tras do5minut a vyloučení sdíleného zdroje homepage.
