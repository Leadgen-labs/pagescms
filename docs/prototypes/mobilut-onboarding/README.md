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
