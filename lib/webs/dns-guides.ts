type Copy = readonly [cs: string, en: string];
type DnsGuide = {
  name: string;
  admin?: string;
  guide: string;
  guideCz?: string;
  screenshot: string;
  navigation: Copy;
  cz: Copy;
  other: Copy;
  finish: Copy;
  cname: { guide: string; navigation: Copy };
};

// Nameserver guides from the approved Mobilut onboarding prototype.
export const dnsGuides = {
  vedos: {
    name: "VEDOS / WEDOS", admin: "https://client.wedos.com/",
    guide: "https://kb.vedos.cz/domeny/dns-servery/",
    screenshot: "https://kb.vedos.cz/wp-content/uploads/2025/03/Dom-NSSET-obr2N2-6923815.png",
    navigation: ["Otevřete Domény, vyberte svou doménu a zvolte Změna DNS serverů.", "Open Domains, select your domain and choose Change DNS servers."],
    cz: ["Pro doménu .cz vytvořte a nastavte nový NSSET s oběma servery. Pokud vám správce předal identifikátor NSSETu, můžete použít ten.", "For a .cz domain, create and set an NSSET containing both servers, or use the NSSET ID provided by your administrator."],
    other: ["Zvolte vlastní DNS servery a vložte obě hodnoty.", "Choose custom DNS servers and enter both values."],
    finish: ["Odešlete změnu.", "Submit the change."],
    cname: { guide: "https://kb.vedos.cz/dns/zaznamy/", navigation: ["Otevřete DNS, vyberte doménu a přejděte na DNS záznamy.", "Open DNS, select the domain and go to its DNS records."] },
  },
  forpsi: {
    name: "FORPSI", admin: "https://admin.forpsi.com/",
    guide: "https://support.forpsi.com/kb/a2531/zmena-dns-serveru.aspx",
    guideCz: "https://support.forpsi.com/kb/a2429/zmena-nssetu-dns-serveru-u-domeny-_cz-pres-administraci.aspx",
    screenshot: "https://support.forpsi.com/AvatarHandler.ashx?fid=3896421&key=2196163151",
    navigation: ["V zákaznické administraci otevřete Domény, detail domény a Změna DNS serverů.", "In the customer dashboard, open Domains, the domain details and Change DNS servers."],
    cz: ["Pro doménu .cz vytvořte NSSET s uvedenými servery nebo vyberte existující NSSET podle identifikátoru.", "For a .cz domain, create an NSSET with these servers or select an existing one by ID."],
    other: ["Vyberte vlastní DNS a vložte uvedené servery.", "Choose custom DNS and enter these servers."],
    finish: ["Odešlete změnu. Pokud má doména sdílený NSSET služby Balíček a formulář změnu nenabídne, obraťte se na podporu FORPSI.", "Submit the change. If a shared NSSET from a package prevents editing, contact FORPSI support."],
    cname: { guide: "https://support.forpsi.com/kb/a4183/nastaveni-dns-zaznamu.aspx?translation-detect=false", navigation: ["Otevřete Domény, vyberte doménu a zvolte Editace DNS záznamů.", "Open Domains, select the domain and choose Edit DNS records."] },
  },
  webglobe: {
    name: "Webglobe", admin: "https://admin.webglobe.cz/",
    guide: "https://www.webglobe.cz/poradna/zmena-nameserveru-ostatnich-domen",
    guideCz: "https://www.webglobe.cz/poradna/zmena-nameserveru-cz-domen",
    screenshot: "https://www.webglobe.cz/wp-content/uploads/2024/05/Snimek-obrazovky-2026-05-28-v-14.10.05-1024x666.png",
    navigation: ["Otevřete Služby → Domény, vyberte doménu a přejděte na DNS → DNS servery.", "Open Services → Domains, select the domain and go to DNS → DNS servers."],
    cz: ["Vyberte Vlastní DNS a vyplňte servery. WebAdmin z nich vytvoří NSSET. Existující NSSET můžete vybrat v nabídce Typ DNS.", "Choose custom DNS and enter the servers. WebAdmin creates an NSSET. You can also select an existing one in the DNS type menu."],
    other: ["Vyberte Vlastní DNS a vyplňte uvedené servery.", "Choose custom DNS and enter these servers."],
    finish: ["Vyberte kontakt a způsob autorizace, uložte změnu a dokončete potvrzení.", "Select the contact and authorisation method, save and confirm the change."],
    cname: { guide: "https://www.webglobe.cz/poradna/nastaveni-dns-a-cname", navigation: ["V detailu domény otevřete DNS → DNS záznamy a zvolte Nový DNS záznam.", "Open DNS → DNS records in the domain details and choose New DNS record."] },
  },
  active24: {
    name: "ACTIVE 24",
    guide: "https://faq.active24.com/cz/186351-Zm%C4%9Bna-nameserver%C5%AF-u-dom%C3%A9ny",
    screenshot: "https://kb.gigaserver.cz/wp-content/uploads/2013/10/active24_dns_32.png",
    navigation: ["V Zákaznickém centru přejděte na Domény → Změny v registru a vyberte doménu.", "In the customer centre, open Domains → Registry changes and select your domain."],
    cz: ["Vytvořte NSSET s uvedenými servery. V úpravě údajů domény zadejte jeho identifikátor do pole Sada nameserverů.", "Create an NSSET with these servers and enter its ID in the Nameserver set field in the domain details."],
    other: ["V části Nameservery otevřete změnu a vyplňte adresy nových serverů.", "Open the editing screen under Nameservers and enter the new values."],
    finish: ["Uložte změnu a potvrďte ji přes odkaz v e-mailu, pokud ho registrátor vyžádá.", "Save and follow the email confirmation link if requested."],
    cname: { guide: "https://www.active24.cz/centrum-napovedy/cname-zaznamy", navigation: ["V Zákaznickém centru otevřete správu DNS záznamů dané domény.", "In the customer centre, open DNS record management for your domain."] },
  },
  websupport: {
    name: "Websupport", admin: "https://admin.websupport.cz/",
    guide: "https://www.websupport.cz/podpora/kb/ns-zaznamy/",
    screenshot: "https://www.websupport.cz/podpora/app/uploads/2021/12/ns.png",
    navigation: ["Ve WebAdminu otevřete Služby, vyberte doménu a přejděte na DNS → Nameserver.", "In WebAdmin, open Services, select the domain and go to DNS → Nameserver."],
    cz: ["Vyplňte vlastní DNS servery nebo použijte identifikátor vlastního NSSETu.", "Enter custom nameservers or use your own NSSET ID."],
    other: ["Vyberte vlastní DNS servery a vložte uvedené hodnoty.", "Choose custom DNS servers and enter these values."],
    finish: ["Uložte nastavení.", "Save the settings."],
    cname: { guide: "https://www.websupport.cz/podpora/kb/cname-zaznamy/", navigation: ["Ve WebAdminu otevřete DNS záznamy domény a vyberte typ CNAME.", "In WebAdmin, open the domain’s DNS records and choose CNAME."] },
  },
  czechia: {
    name: "CZECHIA.COM / ZONER", admin: "https://admin.czechia.com/",
    guide: "https://napoveda.czechia.com/clanek/zmena-nameserveru/",
    screenshot: "https://napoveda.czechia.com/obrazek/3/nahled-zadosti-png/",
    navigation: ["V Centru administrace otevřete doménu ze Seznamu služeb a přejděte na Správa domény → Změna nameserverů.", "In the administration centre, open your domain from the service list and select Domain management → Change nameservers."],
    cz: ["Vyplňte uvedené servery nebo použijte identifikátor NSSETu, pokud ho máte.", "Enter these servers or use an NSSET ID if you have one."],
    other: ["Vyplňte uvedené servery.", "Enter these servers."],
    finish: ["Potvrďte změnu. Stav zpracování je v sekci Podané žádosti.", "Confirm the change. You can check its progress under Submitted requests."],
    cname: { guide: "https://napoveda.czechia.com/clanek/casto-kladene-dotazy/", navigation: ["V Centru administrace přejděte u své domény do sekce Správa DNS.", "In the administration centre, go to DNS management for your domain."] },
  },
  "cesky-hosting": {
    name: "Český hosting",
    guide: "https://www.cesky-hosting.cz/napoveda/domeny-a-dns/sprava-dns/",
    screenshot: "https://www.cesky-hosting.cz/obj/files/4/sys_media_2137.png",
    navigation: ["V Klientské sekci otevřete správu domény a přejděte na DNS → Nameservery.", "In the client area, open domain management and go to DNS → Nameservers."],
    cz: ["Vytvořte a nastavte NSSET s uvedenými servery nebo zadejte identifikátor již existující sady.", "Create and set an NSSET with these servers or enter the ID of an existing set."],
    other: ["Vyplňte uvedené servery.", "Enter these servers."],
    finish: ["Uložte změnu.", "Save the change."],
    cname: { guide: "https://www.cesky-hosting.cz/napoveda/domeny-a-dns/sprava-dns/", navigation: ["V Klientské sekci otevřete u domény část DNS.", "In the client area, open the domain’s DNS section."] },
  },
} satisfies Record<string, DnsGuide>;

export type DnsProvider = keyof typeof dnsGuides;

export function getDnsGuide(provider: string | null): DnsGuide | undefined {
  return provider && Object.hasOwn(dnsGuides, provider) ? dnsGuides[provider as DnsProvider] : undefined;
}
