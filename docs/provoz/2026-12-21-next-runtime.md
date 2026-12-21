# Bezpečnostní aktualizace Pages CMS z 21. 12. 2026

Předchozí sestavení i nasazená verze měly stejnou chybu v kontrole jazykového pokrytí. Sdílený slovník nyní obsahuje také texty ruční kontroly, dobití kreditu, kontaktu pro DNS a ukázky předání webu. Test zůstal beze změny. Úprava se týká jen slovníku, zachovává původní částky i způsob platby.

V konfiguraci Better Auth je `nextCookies()` poslední za `emailOTP()`, aby se do odpovědi Next.js propsaly i cookies nastavené tímto pluginem.

Kandidát vychází z nasazené revize `318c4da` s úpravami Mobilutu. Aktualizuje Next.js a @next/env na 16.5.3 a sjednocuje Sharp na 0.35.6. Sestavení používá Node.js 24.24.0 ze serverového Dockerfile. Schéma PostgreSQL se zachovává.

Kontrola prvního sestavení zachytila i Better Auth 1.5.6. Druhé sestavení používá Better Auth 1.7.31 s Drizzle ORM 0.45.2 a obnovuje závislosti proxy-addr na 2.0.8 a cross-spawn na 7.1.2. Nálezy [Magic Link](https://github.com/advisories/GHSA-965c-763c-88jm) a [OIDC/MCP](https://github.com/advisories/GHSA-pw9m-5jxm-xr6h) vyžadují konkrétní pluginy. V konfiguraci přihlášení jsou GitHub a e-mailové kódy, dotčené pluginy zde nejsou zapnuté.

Před výměnou ověřit čisté sestavení, testy, přihlášení a práci s obsahem v izolaci. Na leadgen-1 použít kontrolu `/data/apps/pagescms-app/release --check REVIZE`. Pro schválenou výměnu slouží `release --apply REVIZE` a pro návrat stejný příkaz s původní revizí. Před nasazením porovnat aktuální produkční revizi s výchozí. Novější změny Mobilutu je třeba převzít a znovu otestovat.
