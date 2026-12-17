# Zadání pro AI vývojáře: Pages CMS ve vzhledu Statamicu 6

Aktualizace rozsahu: Statamic 6 je předloha co nejvěrněji 1:1, včetně přihlášení a superadminu. Odchylky vycházejí jen z našich funkcí a dat. Aktuální vizuální autoritou je [klikací návrh a mapa rozdílů](docs/redesign/STATAMIC_REFERENCE.md). Dříve navržený kobaltový CSS soubor je historický podklad, nikoli cílové téma.

Doplnění po revizi návrhu: jednotný seznam pro Stránky a Články, „Administrace“ v drobečcích, jazyk obsahu v postranním menu, výběr kategorie/autora a kalendář s časem, přehled založený na současných datech a kompaktní MCP. Checklist patří do samostatného Stavu webu a hotové kontroly lze sbalit. Akce webu včetně Publikovat znovu, Otevřít web, GA4, GTM a GSC patří do jedné hlavičky s vysvětlivkami. Náhled nasazení jen při dostupné odlišné adrese. Export a import zůstává mezi nástroji. Poptávky mají samostatný výpis i nastavení a nesmějí přijít o funkce současné evidence. Přímé vytváření stránek a globální metadata médií jsou nově požadované i funkčně. Implementuj je až s odpovídajícím datovým tokem, nikoli jako slepé klikací prvky v ostrém CMS.

## Cíl a hranice

Klient z WordPressu má bez vysvětlování najít článek, upravit správný jazyk, vyměnit fotku a vědět, zda text jen uložil, nebo skutečně zveřejnil. Přebíráme ze Statamicu hierarchii navigace, klidné plochy, čitelné seznamy a editor s pravým panelem. Design vytvoř v našem CMS, bez přebírání značky, kódu či grafiky Statamicu.

Tento soubor je návrh ke schválení. Než začneš implementovat, potvrď cílovou revizi a pilotní web, porovnej stav s auditem níže a vyžádej si schválení plánu. Žádné nasazení ani změny produkčních dat v této fázi. Nevytvářej slepá tlačítka, záložky nebo stavy. Chybějící schopnosti zapiš do [MISSING_FEATURES.md](MISSING_FEATURES.md).

## Co audit našel

Statický audit porovnává pracovní checkout `d9c0e42`, místní `origin/main` na `f041545` a obsahový fixture `webs-obsah-demo-cms-smoke/.pages.yml`. Neurčuje, co právě běží v produkci. Pracovní checkout je starší větev s nesouvisející rozpracovanou změnou ve formulářích. Výchozí kandidát pro implementaci je výchozí větev po ověření proti produkční verzi.

| Oblast | Dnešní stav a důsledek |
| --- | --- |
| Navigace | `webs/packages/kit/src/content-repo.ts` generuje samostatné kolekce `blog-cs`, `blog-en`, `kategorie-cs`, `kategorie-en`. Na hlavní větvi je klientský sidebar v `components/repo/repo-sidebar.tsx` zobrazuje jednotlivě. „Nastavení obsahu“ je skupina sidebaru, „Nastavení webu“ je vlastní skupina v konfiguraci. Přepínač v patičce mění jazyk administrace, ne obsah. |
| Seznam | `components/collection/` už řeší hledání, řazení, strom/výpis a konfiguraci sloupců. Na hlavní větvi má článek i redakční filtr stavu. |
| Editor | Na hlavní větvi jsou sloučené předchozí úpravy (`3d0d846`, `27605c8`, `bed1856`). `components/entry/` už má rozdělení psaní a metadat, indikaci změn, náhled obsahu, koncept, plánování a kontrolu výsledku zveřejnění pro podporované články. Obecné schéma, formulář i Git ukládání zůstávají. |
| SEO a historie | `fields/custom/seo-*` a pilotní konfigurace už dávají SEO titulek, popis a náhled výsledku v Googlu. Editor umí načíst historii položky, nikoli plnohodnotnou redakční práci s revizemi. Úvodní fotka a její alt text jsou pole článku, ne globální metadata knihovny. |
| Média | `components/media/` už má mřížku, složky, drag & drop a výběr médií pro formuláře. Zachovej výběr, konfiguraci zdrojů, souborové akce a stávající upload. |
| Téma | Next.js 16, Tailwind **4**, shadcn, Inter, `next-themes` a třída `.dark`. CSS s direktivami Tailwindu 3 není kompatibilní. Použij jako podklad [neaktivní návrh globals.css](docs/redesign/globals.css). |

## 1. Nejdřív navigace a jazyky obsahu

- Jedno menu **Obsah → Články, Stránky, Kategorie** podle skutečných schopností webu. **Média**, skutečné **Nastavení webu** a případné **Poptávky** mají vlastní místo. Technické nástroje a schválené akce zůstanou v odpovídající správě s nezměněnými oprávněními. Nadbytečnou skupinu „Nastavení obsahu“ zruš teprve po přemapování všech položek včetně importu a přesměrování.
- Jazyk obsahu je jeden kontext na web, viditelný v postranním menu, na mobilu v rozbalené navigaci. Výchozí je jazyk webu, naposledy zvolený jazyk se může pamatovat pro konkrétní web. Pro delší seznam použij vyhledávací výběr s názvy jazyků. U jednojazyčného webu ovládání nezobrazuj. Jazyk administrace zůstává samostatnou preferencí účtu.
- Pro pilot použij explicitní mapu logické sekce a jazyka na existující jména kolekcí či soubory. Cílově předávej mapu volitelnou validovanou konfigurací z generátoru. Nepáruj podle textu v menu ani slepě podle přípony. Ověř kompatibilitu parseru i pořadí rolloutů. Projekty bez platné mapy mají původní navigaci. Řešení musí fungovat i pro jiné druhy obsahu, bez podmínek natvrdo jen pro blog.
- Nehýbej se soubory, ID, cestami kolekcí, odkazy ani referencemi mezi články a kategoriemi. Přímý odkaz na existující editaci či seznam určuje skutečnou jazykovou variantu a vyhrává nad zapamatovanou volbou. Změna jazyka v seznamu přepne zdroj. Nový záznam vzniká ve zvoleném jazyce. Při změně v editoru nejdřív ochraň neuložené změny. Bez ověřeného propojení mezi překlady nabídni seznam cílového jazyka s vysvětlením. Nepáruj podle slugu, nevytvářej automaticky překlad a nikdy neukazuj jiný jazyk jako tichý fallback.
- Ověř pilot v demo konfiguraci, pak zaveď změnu do společného generátoru. Ruční oprava v jednom .pages.yml by se při regeneraci přepsala.

## 2. Základ vzhledu a klientský rám

Tmavá horní lišta, světle šedý sidebar, bílá pracovní plocha, vrstvené šedé rámy tabulek a formulářů a fialové primární akce. Měř velikosti a hustotu podle živé předlohy, ne podle dřívějšího kobaltového návrhu. V tmavém režimu odliš povrchy i stavy a zachovej čitelný fokus. Přihlášení používá naše metody (e-mailový kód a GitHub), superadmin naše portfolio a správu uživatelů. Oba mají stejný vizuální systém jako redakce.

Jasná aktivní sekce, přepínač webu, drobečková navigace a hlavní akce nahoře vpravo. Klient vidí srozumitelné české redakční texty, existující anglické rozhraní funguje dál. Git a další technické názvy ponech v administrátorských nástrojích, pokud popisují reálnou akci.

## 3. Seznam, editor a média

1. **Seznam.** Řádky typicky 56–64 px, čitelný nadpis, jen smysluplné sloupce, hledání a dostupné filtry vedle sebe. Čtvercová miniatura pouze tam, kde je nakonfigurované obrazové pole, a bez nového dotazu na každý řádek. Stav s textem a ikonou, ne jen barvou. Mobilní seznam bez vodorovného posunu.
2. **Editor.** Využij existující článek jako první vzor. Na desktopu psaní přibližně 2/3 šířky, vpravo metadata a nastavení. Na mobilu jeden sloupec se zkratkou na nastavení a dostupnou hlavní akcí. Sticky lišta s kontextem, stavem změn a akčním tlačítkem. „Uložit“, „Uložit koncept“, „Zveřejnit“ a „Naplánovat“ používej podle reálné akce. Rozliš uloženo v CMS, čeká na synchronizaci, potvrzené zveřejnění a chybu. Stav „Naplánováno“ jen tam, kde ho reálné workflow podporuje. Při chybě zachovej rozepsané hodnoty.
3. **Vlastní schémata.** Zachovej stávající redakční členění článku. Pro jiné kolekce preferuj explicitní mapování polí v pilotním prezentačním profilu. Pro neznámé schéma bezpečný původní layout a pořadí, bez hádání podle názvů, ukrývání povinných polí nebo změn validace. Volitelné univerzální umístění polí v konfiguraci až po validaci potřeby.
4. **Média.** Zpřehledni existující mřížku, nahrávání a prázdné/chybové stavy. V samostatné knihovně může karta otevřít přístupný pravý detail s náhledem a existujícími akcemi. V pickeru kliknutí zůstává výběrem. Klávesnice, návrat fokusu, potvrzení smazání a omezení formátů musí fungovat.

## 4. Design loop a podklady

Předchozí interní práce už měla schválený mockup a vizuální QA. Lokální podklady v sousedním repozitáři jsou v `webs/.ai-run/cms-ux-release/design-qa/screenshots/`, zejména `clanky-1440.png`, `editor-standardni-tlacitka-1440.png`, jejich mobilní verze a `anglictina-tmavy-rezim-390.png`. Jde o historické referenční snímky, ne potvrzení dnešního produkčního stavu.

- Sidebar a celková hierarchie — [Statamic Control Panel Overview](https://statamic.dev/control-panel/overview).
- Tabulka — [snímek seznamu kolekce](https://statamic.dev/img/reorderable-entries.webp). Řazení tažením z něj nepřebírat bez potřeby.
- Editor — [snímek editace článku](https://statamic.dev/img/entry-tony-hawk.webp).
- Média — [detail souboru](https://statamic.dev/img/asset-editor-v6.webp).
- Pro vlastní screenshoty — [oficiální demo](https://demo.statamic.com/cp), které otevírá přihlášení. Bez čekání na přístup použij snímky z dokumentace. Pro detaily prvků je k dispozici [oficiální Storybook](https://ui.statamic.dev/).

Po schválení plánu udělej jeden průchozí návrh na demo obsahu **Články → jazyk obsahu → editor → náhled a zveřejnění**. Ukaž desktopový a mobilní průchod, nech posoudit názvy, pořadí a chování, potom přenes ověřené vzory do Kategorií, Stránek a Médií. Každé další kolo porovnej snímky a regresní scénáře se stejnými daty.

## Kritéria převzetí

- Fixture pro 1, 2 a 20 jazyků. Počet položek v sidebaru je stejný, přepínač administrace nemění jazyk obsahu. Obnovení stránky, deep link a změna webu neotevřou jinou variantu.
- Vytvořit článek v angličtině s anglickou kategorií, změnit existující český článek, uložit koncept, otevřít náhled, naplánovat a ověřit potvrzení zveřejnění na testovacích datech. Přepnutí jazyka s rozpracovaným textem, záznam bez překladu a nedostupná kolekce mají jednoznačné chování.
- Nezměněná konfigurace jiných webů, zachované formáty .pages.yml, serializace a Git/GitHub ukládání. Upravovaný soubor zůstává ve správné složce. Bez změny přístupu uživatelů, oprávnění API, práce s rolemi, importu, uploadu, formulářů nebo přesměrování kvůli vizuálu.
- Pokrytí řádků s dlouhými názvy, prázdných stavů, načítání, výpadku, ovládání klávesnicí a kontrastu. Desktop 1440 px, mobil 390 px, hrana 320 px. Světlý i tmavý režim a české i anglické rozhraní.
- Na cílové revizi spusť `npm test`, typovou kontrolu a relevantní lint. Pro ověření kompilace bez migrace použij `npx next build` místo `npm run build`, který má `postbuild` migraci. Interakce vyzkoušej v neprodukčním CMS. Auditní baseline pracovního checkoutu měla 55/55 testů, nejde o test redesignu ani `origin/main`.
