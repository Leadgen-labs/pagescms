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

Vizuální zkouška v `scripts/integration/article-roundtrip.test.mjs` spouští
skutečné stránky Next.js na místním serveru s izolovanými účty a obsahem.
`CMS_VISUAL_OUTPUT` zapíná snímky a kontrolu layoutu ve velikostech 1440,
390 a 320 px. `CMS_VISUAL_PLAYWRIGHT` může obsahovat cestu k existující
instalaci Playwright a `CMS_VISUAL_BROWSER` cestu k Chromium. Při zkoušce
se nepoužívají produkční repozitáře ani přístupové údaje.
