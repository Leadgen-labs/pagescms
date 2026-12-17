# Kontrolní smyčka redesignu Pages CMS

Jedním kolem se rozumí příprava, ověření proti zdrojům, opravy a nezávislé review. Uživatel schvaluje design a rozsah implementace. Neprovádí soupis existujících funkcí ani regresní testy.

1. **Sol připraví změnu.** Jako vstup dostane poslední schválené zadání, současný prototyp, Statamic 6 a existující implementaci v Pages CMS i v monorepu Webs. Vizuální shoda a funkční pokrytí jsou samostatné otázky. Při změně navigace je nutné dohledat, kam se dostala každá dosavadní položka.
2. **Sol High ověří tvrzení.** Začne u zdrojů, ne u popisku prototypu. Porovná skutečné trasy CMS, konfiguraci obsahového repa, společný generátor, management a provozní dokumentaci. Zkontroluje samostatné obrazovky i podmínky, které některou funkci skrývají, například role, zapnutý modul nebo jazyk. Navštíví nové i změněné obrazovky a zkusí výběr, uložení, návrat, prázdný stav a chybu.
3. **Koordinátor opraví nálezy.** Předá výsledky a reprodukci. Znovu spustí automatický test a ručně porovná rozhraní s referencí tam, kde záleží na rozvržení nebo interakci.
4. **Astra projde finální změnu nezávisle.** Dostane produktové zadání, přesný snapshot a zdroje, ne závěr Solu jako autoritu. Výsledek označí jako připravený ke schválení, nebo konkrétně uvede, která nynější schopnost chybí, je pouze simulovaná nebo změnila svůj význam. Po opravě významné připomínky následuje nový krátký review průchod změněné oblasti.

## Podklady ověření

- Mapa rozdílů je v `STATAMIC_REFERENCE.md`. U nesouladu uveď zdroj, roli, cestu v navigaci a stav: funkční dnes, přenos do návrhu, simulace v prototypu, nebo plán po schválení.
- Kromě trasy `app/` projdi generátor `webs/packages/kit/src/content-repo.ts`, vygenerovaný pilotní .pages.yml, `components/repo/repo-sidebar.tsx` a mapu integračních nastavení. Samotné trasy Next.js neodhalí generované stránky, bannery, přesměrování ani akce v obsahovém repu.
- `node docs/redesign/content-surface-inventory.mjs [cesta/.pages.yml ...]` vypíše rekurzivně skutečné položky a akce z jednoho nebo více fixture souborů. Bez argumentů použije pilot ve vedlejším checkoutu. Položky různých klientů porovnej s mapou, neslučuj je bez ohledu na stávající funkce webu a role.
- Opakovatelné ověření prototypu: `node docs/redesign/review-prototype.mjs` z kořene Pages CMS. Spouští Chrome/Edge s dočasným profilem, otvírá pouze lokální fixture a kontroluje skutečné rozměry 1280, 390 a 320 px. Pro jiný Chromium použij `CMS_REVIEW_BROWSER`. Nenahrazuje vizuální a přístupnostní kontrolu ani integrační testy.
- Uzávěr: nehlásit plné pokrytí podle zeleného smoke testu. Všechny důležité položky musí mít zdroj i stav. Úmyslně nedodělané funkce musí mít viditelný stav v mapě, nikdy předstírané dostupné ovládání v produkci.

Nezávislé review probíhá pod stejným účtem T3 jako příprava. Návrhová smyčka sama nic nenasazuje.

## Regresní případy přidané po review

- Formátovaný obsah se neztratí při přepnutí záložky, náhledu ani po uložení.
- Připravenou importní dávku nelze potvrdit, dokud uživatel neotevře kontrolu a neodsouhlasí změněnou veřejnou URL.
- Přímý editor přesměrování zablokuje cyklus i při normalizaci velikosti písmen a koncového lomítka. Přesměrování a oba druhy bloků jsou dostupné odděleně a úpravy se dají znovu načíst.
- Při návratu z rozepsaného editoru se správně synchronizuje záznam, navigace a vlastní URL.
- Předem uložené budoucí datum se znovu nabídne v režimu Naplánovat a nemění se bez výslovné volby. Přejmenování kategorie změní název pro redaktora, ne stabilní odkaz uložený u článku.
- Audit informační architektury je samostatný krok. Funkce v mapě nesmí být automaticky jedna položka v sidebaru. Test ověřuje, že **Nastavení webu** rovnou zobrazuje související formuláře a že opakovatelné bloky a bannery mají jeden vstup v menu, ale nezávislá data.
- SEO konkrétní stránky se testuje v jejím editoru, nikoli v nastavení webu. Stejná výchozí značka nesmí přepsat vlastní titulek. Obsah a SEO se ověřuje pro různé jazyky.
- Sdílený vzor editoru a filtrační lišty se ověřuje i vizuálně. Test kontroluje stejnou výšku hledání, filtru a řazení, náhled na stejném místě v editoru článku a stránky a oddělení rozepsaného náhledu od produkce a schvalovacích anotací.
