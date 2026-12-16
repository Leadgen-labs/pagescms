(function showDnsPreview() {
  const params = new URLSearchParams(location.search);
  if (params.get("state") !== "dns") return;

  const cname = params.get("mode") === "cname";
  const domain = cname ? "web.firma.example" : params.get("tld") === "com" ? "firma.example.com" : "firma.example.cz";
  const isCz = domain.endsWith(".cz");
  const registrar = params.get("registrar") ?? "";
  const guide = !cname && Object.hasOwn(registrarGuides, registrar) ? registrarGuides[registrar] : undefined;
  const records = cname
    ? [["Název", domain], ["Cíl CNAME", "webs.example.net"]]
    : [["NS 1", "ns1.example.net"], ["NS 2", "ns2.example.net"]];

  document.querySelector("#onboarding").hidden = true;
  document.querySelector("#dns").hidden = false;
  document.querySelector("#dns-domain").textContent = domain;
  document.querySelector("#dns-records-title").textContent = cname ? "Přidejte záznam CNAME" : "Nastavte jmenné servery";
  document.querySelector("#dns-owner").textContent = cname
    ? "Tento záznam vložte do správy DNS dané domény."
    : guide ? "Registrátor domény: " + guide.name : "Změnu proveďte v administraci současného registrátora domény.";

  const recordList = document.querySelector("#dns-records");
  const copyStatus = document.querySelector("#copy-status");
  for (const [label, value] of records) {
    const row = document.createElement("li");
    const record = document.createElement("span");
    const code = document.createElement("code");
    code.textContent = value;
    record.append(label + " · ", code);
    const copy = document.createElement("button");
    copy.type = "button";
    copy.className = "dns-copy";
    copy.textContent = "Kopírovat";
    copy.setAttribute("aria-label", "Kopírovat " + label);
    copy.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(value);
        copyStatus.textContent = "Zkopírováno: " + value;
      } catch {
        const selection = window.getSelection();
        const range = document.createRange();
        range.selectNodeContents(code);
        selection.removeAllRanges();
        selection.addRange(range);
        copyStatus.textContent = "Hodnota je označená pro ruční zkopírování.";
      }
    });
    row.append(record, copy);
    recordList.append(row);
  }

  document.querySelector("#dns-guide-title").textContent = guide ? "Postup u " + guide.name : "Jak změnu provést";
  const steps = guide ? [guide.navigation, isCz ? guide.cz : guide.other, guide.finish] : cname ? [
    "Přihlaste se tam, kde spravujete DNS záznamy domény, a otevřete její DNS nastavení.",
    "Přidejte záznam typu CNAME s názvem a cílem uvedenými výše. Pokud už na stejném názvu záznam existuje, nejdřív ověřte, k čemu slouží.",
    "Uložte změnu.",
  ] : [
    "Přihlaste se k současnému registrátorovi domény a otevřete nastavení jmenných serverů.",
    isCz ? "Použijte oba nové servery. Pokud formulář vyžaduje NSSET, vytvořte sadu s uvedenými servery podle nápovědy registrátora."
      : "Nahraďte současné jmenné servery oběma hodnotami uvedenými výše.",
    "Změnu uložte a potvrďte, pokud si to registrátor vyžádá.",
  ];
  for (const step of steps) {
    const item = document.createElement("li");
    item.textContent = step;
    document.querySelector("#dns-steps").append(item);
  }

  if (!guide) return;
  const links = document.querySelector("#dns-links");
  function addLink(label, href) {
    const link = document.createElement("a");
    link.textContent = label;
    link.href = href;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    links.append(link);
  }
  if (guide.admin) addLink("Otevřít administraci", guide.admin);
  addLink("Oficiální návod", isCz && guide.guideCz ? guide.guideCz : guide.guide);
  addLink("Otevřít snímek administrace", guide.screenshot);
  const image = document.querySelector("#dns-image");
  image.addEventListener("error", () => { image.hidden = true; });
  image.alt = "Ukázka nastavení nameserverů v administraci " + guide.name;
  image.referrerPolicy = "no-referrer";
  image.src = guide.screenshot;
  image.hidden = false;
})();
