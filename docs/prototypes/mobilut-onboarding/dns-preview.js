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

  // Ukázkové porovnání. V produkci se vykreslí výsledek z ověřených exportů zón.
  const comparison = [
    { type: "CNAME", name: "www", before: "puvodni-web.example.net", after: "novy-web.example.net",
      status: "Nahrazeno", reason: "Směrování na nový web." },
    { type: "AAAA", name: "@", before: "2001:db8::10", after: null,
      status: "Nepřevádí se", reason: "Adresa patřila původnímu webhostingu." },
    { type: "CNAME", name: "obchod", before: "eshop.example.net", after: "eshop.example.net",
      status: "Zachováno", reason: "Subdoména e-shopu zůstává u původní služby." },
  ];
  if (params.get("mail") !== "none") {
    comparison.push(
      { type: "MX", name: "@", before: "10 mx.example.net", after: "10 mx.example.net",
        status: "Zachováno", reason: "Příjem pošty zůstává u současného poskytovatele." },
      { type: "TXT", name: "@", before: "v=spf1 include:_spf.example.net ~all", after: "v=spf1 include:_spf.example.net ~all",
        status: "Zachováno", reason: "Stávající pravidla pro odesílání pošty." },
    );
  }
  if (!cname) {
    document.querySelector("#dns-comparison").hidden = false;
    const table = document.querySelector("#dns-diff-rows");
    for (const row of comparison) {
      const tr = document.createElement("tr");
      const type = document.createElement("td");
      type.textContent = row.type + " " + row.name;
      tr.append(type);

      for (const [heading, value] of [["Původní DNS", row.before], ["Připraveno v Cloudflare", row.after]]) {
        const cell = document.createElement("td");
        const code = document.createElement("code");
        cell.dataset.heading = heading;
        code.textContent = value ?? "Nevytváří se";
        cell.append(code);
        tr.append(cell);
      }

      const outcome = document.createElement("td");
      const badge = document.createElement("span");
      const reason = document.createElement("p");
      badge.className = "diff-status";
      if (!row.after) badge.classList.add("diff-omitted");
      else if (row.before !== row.after) badge.classList.add("diff-replaced");
      badge.textContent = row.status;
      reason.className = "diff-reason";
      reason.textContent = row.reason;
      outcome.append(badge, reason);
      tr.append(outcome);
      table.append(tr);
    }
    const hasMail = comparison.some(row => row.type === "MX" && row.before && !/^0\s+\.$/.test(row.before));
    document.querySelector("#dns-mail").hidden = !hasMail;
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
