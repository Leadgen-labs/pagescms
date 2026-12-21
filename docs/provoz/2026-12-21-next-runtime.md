# Bezpečnostní aktualizace Pages CMS z 21. 12. 2026

Kandidát vychází z nasazené revize `318c4da` s úpravami Mobilutu. Aktualizuje Next.js a @next/env na 16.5.3 a sjednocuje Sharp na 0.35.6. Sestavení používá Node.js 24.24.0 ze serverového Dockerfile. Schéma PostgreSQL se zachovává.

Před výměnou ověřit čisté sestavení, testy, přihlášení a práci s obsahem v izolaci. Na leadgen-1 použít kontrolu `/data/apps/pagescms-app/release --check REVIZE`. Pro schválenou výměnu slouží `release --apply REVIZE` a pro návrat stejný příkaz s původní revizí. Před nasazením porovnat aktuální produkční revizi s výchozí. Novější změny Mobilutu je třeba převzít a znovu otestovat.
