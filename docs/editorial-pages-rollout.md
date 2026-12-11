# Seznam stránek pro stávající weby

CMS zobrazuje jednu položku **Stránky** pro jazyk obsahu. Schémata souborů ze skupiny `stranky` a položky z volitelné kolekce `redakcni-stranky-<jazyk>` mají společný seznam. Existující adresy editorů `/file/<schéma>` a `/collection/<kolekce>/edit/<soubor>` se nemění. Starý odkaz na seznam redakční kolekce otevře tentýž přehled.

Tato změna nevyžaduje migraci obsahu. Ověřená konfigurace Keseku obsahuje `blog-cs`, `kategorie-cs`, šest šablonových souborů ve skupině `stranky` a žádnou redakční kolekci. Tyto soubory jsou upravitelné z přímého odkazu `/kesek/pages/cs`. V seznamu není tlačítko pro založení nového redakčního záznamu, pokud schéma chybí nebo zakládání nepovoluje. Případná žádost v chatu je samostatný postup.

## Zapnutí zakládání redakčních stránek na starším webu

Generátor Webs `packages/kit/src/content-repo.ts` už přidává `redakcni-stranky-<jazyk>` do nových konfigurací. Při schváleném rolloutu v existujícím obsahovém repozitáři použijte aditivní změnu schématu. Zachovejte skupinu `stranky`, všech šest cest i jejich ručně spravovaná pole, nastavení médií a existující akce. Negenerujte naslepo náhradu celého `.pages.yml`.

Před zapnutím vytvoření v CMS ověřte, že nasazený Webs umí zpracovat `stranky/redakcni/<jazyk>/*.json`. To vyžaduje synchronizaci redakčních stránek v botovi, tabulku `editorial_pages` v obsahové databázi, odpovídající Worker a šablonu webu pro daný jazyk. Rozsah ověření je koncept, zveřejnění a veřejná cesta `/stranka/<slug>/` (s jazykovým prefixem mimo výchozí jazyk). Změna CMS nic z toho nenasazuje.

`Zveřejněno` v seznamu znamená uložený stav `published` s platným nebudoucím datem, nikoli potvrzení, že je na webu nejnovější revize. Stav nasazení dál ověřuje editor pro konkrétní revizi. Šablonové soubory nedostávají smyšlený stav publikace. Vizuální úpravy pilotní úvodní stránky zůstávají pod existujícím příznakem a nejsou totéž co inline režim **Ve vzhledu webu**.

## Regresní ověření

`npm test` ověřuje výběr jazykových kolekcí a směrování. `npm run test:integration` s nastaveným `CMS_VISUAL_OUTPUT` spouští skutečné CMS v Chromiu nad izolovaným poskytovatelem. Výchozí test vykreslí obě formy stránek vedle sebe. S `CMS_VISUAL_LEGACY=1` načte zmenšenou konfiguraci podle Keseku a uloží změnu přímo do původního šablonového souboru v izolovaném repozitáři. Reálný Kesek byl použit pouze k ověření tvaru konfigurace a metadat článku.

Legacy zkouška navíc ověřuje soukromý článek bez pole viditelnosti ve schématu
a potvrzení při odchodu z rozepsané šablony. S `CMS_VISUAL_PILOT=1` se
ověřuje výběr redakční stránky v Navigaci, její uložení stabilním odkazem,
ochrana rozepsaného menu i po zavření panelu a vstup do anotací přímo z plátna.
