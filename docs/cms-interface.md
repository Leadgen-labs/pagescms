# Vzhled administrace

Zdrojem vizuálního směru je schválený klikací návrh `statamic-pagescms.html`.
Produkční aplikace vykresluje skutečná data a podmíněné akce podle oprávnění.
Nekopíruje ilustrační záznamy ani nefunkční ovládání z prototypu.

- Pracovní prostor má tmavou lištu vysokou 56 px, 192px levé menu a samostatnou
  zaoblenou obsahovou plochu. Na telefonu je lišta vysoká 48 px a menu se otevírá
  tlačítkem v liště.
- Fialová označuje primární akci. Světlé i tmavé barvy jsou v
  `app/globals.css`. Rám, panely, tabulky a formulářové ovládání sdílí
  `app/cms-interface.css`. Přihlášení zachovává produkční ověření e-mailem,
  správa uživatelů skutečná oprávnění.
- Články i redakční stránky používají stejný seznam a editor. Jazyk obsahu
  je oddělený od jazyka rozhraní. Publikace, koncept, náhled a anotace jsou
  odlišné akce a nesmí se zaměňovat.
- Vizuální editor skutečného webu si zachovává vlastní plátno a stávající
  omezení na pilotní stránku. Změna stylů CMS toto omezení nemění.

## Správa webu a repozitáře

Pages CMS slouží uživatelům ke správě webu a obsahu. Obrazovky pro GitHub
Actions, úpravu `.pages.yml` a správu cache repozitáře patří do vývojářských
a provozních nástrojů. V CMS se nesmí zobrazit žádné roli včetně správce webu
a superadmina. Pravidlo platí i pro přímé adresy a odkazy v chybových hláškách.

Redesign z 11. prosince 2026 přesunul stávající repozitářové nástroje do sekce
**Pokročilé nástroje → Repozitář** (`a469be5`). Úprava přístupů z 16. prosince
2026 je u spravovaných webů ponechala globálním adminům (`0e6d059`).
Oprava odstraňuje menu a stránky `actions`, `configuration`, `cache`
a starý odkaz `settings`. Odstraňuje také přesměrování a odkazy na editor
konfigurace při chybě načtení.

## Vizuální úpravy a jejich rozsah

Vizuální plátno na pilotní české úvodní stránce používá HTML skutečného webu.
Upravitelné jsou bloky označené šablonou a napojené na zdroj stránky.
Do editoru se vstupuje přes **Stránky → Úvodní stránka**. Otevírá se
formulář; **Vizuálně** a **Vedle formuláře** přepínají zobrazení téhož konceptu.
**Uložit koncept** uloží rozpracovanou stránku. **Odeslat ke schválení**
připraví náhled před zveřejněním. **Anotace na webu** je přímo v záhlaví
editace článku i stránky. Nabídne **Otevřít náhled s anotacemi**, pokud
existuje schvalovací náhled dostupný tomuto účtu. Chybějící náhled je
oznámený v panelu. Soukromá stránka neposílá do panelu vlastní adresu.
Přímá editace konceptu a připomínky na schvalovacím náhledu jsou oddělené
a anotace samy obsah nemění.

Pokud web podporuje redakční navigaci, **Navigace** otevře uvnitř plátna
stejný editor hlavičky a patičky jako v CMS. **Uložit menu** uloží sdílenou
navigaci odděleně od konceptu stránky. Změna se projeví po nasazení.

Nejnovější články se skládají automaticky ze zveřejněných článků.
Vizuální plátno zatím neumí měnit vzhled ani konfiguraci tohoto výpisu.
Vizuální režim redakčního článku nebo stránky upravuje jeho vlastní obsah,
ne globální části webu. Rozšíření plátna mimo pilot vyžaduje mapování
upravitelných prvků na zdroje, které používá konkrétní šablona.

Vizuální zkouška v `scripts/integration/article-roundtrip.test.mjs` spouští
skutečné stránky Next.js na místním serveru s izolovanými účty a obsahem.
`CMS_VISUAL_OUTPUT` zapíná snímky a kontrolu layoutu ve velikostech 1440,
390 a 320 px. `CMS_VISUAL_PLAYWRIGHT` může obsahovat cestu k existující
instalaci Playwright a `CMS_VISUAL_BROWSER` cestu k Chromium. Při zkoušce
se nepoužívají produkční repozitáře ani přístupové údaje.
