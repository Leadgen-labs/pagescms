# Mobilut CMS – potvrzení nasazení webu

Samostatný návrh obrazovky Přehled webu po přijetí pozvánky k převzetí webu. Otevřete `index.html` v prohlížeči. Pro ukázku individuální nabídky přidejte k adrese `?offer=example`. Bez parametru se zobrazí standardní nabídka.

Výchozí volbou jsou Samostatné úpravy za 399 Kč měsíčně. Karty Portfolio a Plná správa zobrazují navržené ceny 599 Kč a 999 Kč. Ukázková pozvánka obsahuje průběžnou 20% slevu pro první tarif, tedy 319,20 Kč měsíčně. U nabídky s omezenou platností musí karta uvést počet zlevněných plateb a následnou cenu. Náhled Chaty Roudný pochází z portfolia Mobilutu.

Tlačítko a potvrzení jsou uvnitř zvoleného tarifu. **Zobrazit web** otevírá celý náhled. Navigace zobrazuje stav před zaplacením. Prototyp simuluje přechod k platbě a nevolá žádné produkční rozhraní.

## Napojení na produkční onboarding

1. Přijetí pozvánky ověří pozvaný účet a jeho oprávnění k danému projektu. Onboarding a chráněný náhled jsou dostupné hned. Serverově kontrolované oprávnění pro úpravy v CMS a akce bota vznikne až po ověřené platbě.
2. **Pokračovat k platbě** zavolá existující rozhraní CMS pro spuštění webu. Server ověří potvrzenou verzi náhledu, doménu, přijetí příslušného znění podmínek a platnou nabídku vázanou na pozvánku. Autoritativní tarif, cena, sleva a období se určí na serveru. Ukázkový parametr v prototypu je pouze přepínač pro revizi designu.
3. Bot vytvoří Stripe Checkout Session a CMS přesměruje klienta na její URL. Karta se zadává na hostované stránce Stripe.
4. Stripe vrátí klienta do CMS na stav ověřování. Po ověřené úhradě server zpřístupní placené funkce a spustí produkční postup. Pokud doména vyžaduje zásah, CMS ukáže **Čekáme na DNS** a přesný postup. Stav **Web běží** se zobrazí po ověření produkční domény a HTTPS.

Aktuální platební služba podporuje ceny 399 Kč a 299 Kč. Pro tento návrh je před produkčním zapojením potřeba doplnit ceny dalších tarifů, nabídky z pozvánek, evidenci potvrzení, serverovou kontrolu přístupu a ověřit celý průchod se Stripe v testovacím režimu.

## Čekáme na DNS

Z prototypu objednávky otevřete stav přes simulovanou platbu nebo přímo přes `index.html?state=dns&registrar=vedos`. K dispozici jsou také `forpsi`, `webglobe`, `active24`, `websupport`, `czechia` a `cesky-hosting`. Parametr `tld=com` zobrazí variantu pro jinou koncovku než .cz. Bez známého registrátora se zobrazí obecný postup. `index.html?state=dns&mode=cname` ukazuje připojení subdomény záznamem CNAME.

V produkci přichází režim připojení, doména, konkrétní hodnoty a ověřený identifikátor poskytovatele z backendu. U změny delegace se postup vybírá podle současného registrátora a koncovky. Registrátora lze převzít z ověřených údajů při onboardingu nebo z příslušného registru. Při změně jednotlivých záznamů se postup vybírá podle skutečného správce DNS. Samotný hosting nebo název stávajícího nameserveru neprokazuje, kdo je registrátor. Obecný postup je záloha, pokud identita není ověřená nebo katalog poskytovatele nepokrývá.

Konkrétní instrukce k přepnutí delegace se zobrazí až po kontrole původní a připravené zóny, poštovních záznamů a DNSSEC. Aktivní DNSSEC potřebuje vlastní postup migrace včetně kontroly DS záznamu. Viz [migrace DNSSEC v dokumentaci Cloudflare](https://developers.cloudflare.com/dns/dnssec/).

## Porovnání zón a zachování pošty

U přesunu celého DNS CMS zobrazí původní a připravenou hodnotu u každé položky, stav a stručný důvod rozdílu. Zachované záznamy, plánované náhrady a vynechané položky musejí mít odlišné označení. Nevysvětlený rozdíl zůstává k ověření. U připojení jediným CNAME se celý přenos zóny nezobrazuje.

Před přípravou přepnutí uložíme do chráněného úložiště neměnný původní export DNS, čas a zdroj, původní delegaci a zjištěný stav DNSSEC. K němu připojíme export připravené zóny, výsledek porovnání a potvrzené výjimky. Po změně zachytíme také skutečný stav. Přístup k archivům patří oprávněným správcům konkrétního webu. Export slouží ke kontrole úplnosti a k návratu včetně původních NS a případného DS záznamu. Veřejný DNS sken může doplnit inventuru, úplnost bez zdrojového exportu však nepotvrdí. [Cloudflare: import a export zóny](https://developers.cloudflare.com/dns/manage-dns-records/how-to/import-and-export/)

Při nálezu skutečného MX se zobrazí nabídka zachovat dosavadní poštu nebo se samostatně domluvit na přesunu na Seznam Email Profi. Null MX nabídku nespustí. Samotné spuštění webu ponechá potvrzené poštovní záznamy (MX, SPF, DKIM, DMARC a další závislosti) a poštovní cíle v režimu DNS only. Případná migrace schránek a změna MX se plánují samostatně. V prototypu lze skrýt poštovní blok parametrem `&mail=none`. [Cloudflare: DNS pro poštu](https://developers.cloudflare.com/dns/troubleshooting/email-issues/) · [Seznam Email Profi](https://emailprofi.cz/)
