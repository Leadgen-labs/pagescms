#!/usr/bin/env node
// Repeatable local smoke test. No test server, npm install, browser profile reuse or production access.
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";

const exec = promisify(execFile);
const sourcePath = fileURLToPath(new URL("./statamic-pagescms.html", import.meta.url));
const candidates = [
  process.env.CMS_REVIEW_BROWSER,
  join(process.env.ProgramFiles || "C:/Program Files", "Google/Chrome/Application/chrome.exe"),
  join(process.env["ProgramFiles(x86)"] || "C:/Program Files (x86)", "Microsoft/Edge/Application/msedge.exe"),
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
].filter(Boolean);
const browser = candidates.find(existsSync);
if (!browser) throw Error("Set CMS_REVIEW_BROWSER to a Chromium, Chrome or Edge executable.");

async function runCases() {
  const rows = [];
  const $ = (selector) => document.querySelector(selector);
  const normalize = (value) => value.trim().replace(/\s+/g, " ");
  const assert = (condition, description) => {
    if (!condition) throw Error(description);
  };
  const action = (name) => {
    const matches = [...document.querySelectorAll("[data-action]")].filter((node) => node.dataset.action === name);
    return matches.find((node) => !node.disabled && node.getClientRects().length) ?? matches[0];
  };
  const click = (name) => {
    const node = action(name);
    assert(node && !node.disabled && node.getClientRects().length, "Unavailable action " + name);
    node.click();
  };
  const set = (selector, value, mode = "input") => {
    const node = $(selector);
    assert(node && !node.disabled, "Unavailable input " + selector);
    node.value = value;
    node.dispatchEvent(new Event(mode, { bubbles: true }));
    return node;
  };
  const select = (selector, value) => {
    assert($(selector)?.tagName === "SELECT", "Expected dropdown for " + selector);
    set(selector, value);
    assert(set(selector, value, "change").value === value, "Option not present " + value);
  };
  const has = (text) => document.body.innerText.includes(text);
  const close = () => {
    if ($("dialog")?.open) $("dialog").close();
  };
  const nav = () => {
    if (!$("#nav button")?.getClientRects().length) click("nav");
  };
  const go = (page) => {
    close();
    nav();
    click("go:" + page);
  };
  const byNavLabel = (label) => {
    close();
    nav();
    const node = [...document.querySelectorAll("#nav button")].find(
      (entry) => normalize(entry.innerText) === label,
    );
    assert(node && node.getClientRects().length, "Missing navigation destination " + label);
    node.click();
    assert(normalize($("h1").innerText).includes(label), "Navigation did not open " + label);
  };
  const fit = () => {
    const main = $("#main");
    assert(main.scrollWidth <= main.clientWidth + 1, "Content overflows horizontally");
  };
  const check = (name, fn) => {
    try {
      fn();
      rows.push({ name, ok: true });
    } catch (error) {
      rows.push({ name, ok: false, error: String(error.message) });
      close();
    }
  };

  check("Přehled: hlavička, akce, MCP a samostatný Stav webu", () => {
    const buttons = [...document.querySelectorAll(".web-header .web-actions button")];
    assert(buttons.length >= 5 && buttons.every((button) => button.title), "Header actions or tooltips missing");
    assert($("#top").innerText.includes("Administrace") && !$("#top").innerText.includes("Pages CMS"), "Wrong breadcrumb");
    assert(has("MCP konektor") && !has("Co je hotové") && has("GSC"), "Dashboard regressed");
    assert(!has("Spuštěný ·") && !has("Poslední nasazení"), "Dashboard still repeats low-value deployment metadata");
    const help = $(".guide-help summary");
    assert(help && getComputedStyle(help).alignItems === "center" && parseInt(getComputedStyle(help.parentElement).marginTop) > 0, "Help disclosure is pressed against the actions or misaligned");
    click("dashboard-link:preview");
    assert(has("Samostatná adresa"), "Preview must be distinguished from the public website");
    assert($(".site-paper nav"),"Website preview still opens a message instead of the full site");
    go("home");
    fit();
    go("health");
    assert(has("Co je hotové"), "Checklist not available");
    const before = has("Web je schválený");
    click("checklist");
    assert(has("Web je schválený") !== before, "Checklist did not toggle");
    click("checklist");
  });
  check("Jazyk je v menu a funguje v seznamech", () => {
    nav();
    assert($("#nav").contains(action("lang")), "Language picker not in navigation");
    click("lang");
    set("#lang-search", "Angličtina");
    click("lang:en");
    go("articles");
    assert(has("How to build a household budget") && !$(".titlebar [data-action=lang]"), "Wrong locale or language action placement");
    nav();
    click("lang");
    click("lang:cs");
  });
  check("Nenastavená jazyková kolekce nenabízí vytvoření", () => {
    go("articles");
    nav();click("lang");click("lang:de");
    assert(has("není kolekce nastavena") && !action("new"), "Unconfigured locale offers article creation");
    click("lang");click("lang:cs");
    assert(action("new"), "Configured locale did not restore creation");
  });
  check("Hledání, stav a řazení mají jednotnou filtrační lištu", () => {
    go("articles");
    const bar=$(".collection-toolbar");
    const search=bar.querySelector(".search"), status=bar.querySelector("[data-toolbar=status]"),sort=bar.querySelector("[data-toolbar=sort]");
    assert(search&&status&&sort&&sort.className===status.className&&!sort.closest(".field"),"Sort uses form-field layout instead of toolbar layout");
    assert(Math.abs(search.getBoundingClientRect().height-sort.getBoundingClientRect().height)<=1,"Search and sort have different heights");
    assert(Math.abs(status.getBoundingClientRect().top-sort.getBoundingClientRect().top)<=1,"Sort is offset from the status filter");
    select("[data-toolbar=sort]","title-asc");
    const titles=[...document.querySelectorAll("main .rowlink")].map(node=>node.textContent);
    assert(titles.join("|")===[...titles].sort((a,b)=>a.localeCompare(b,"cs")).join("|"),"Sort order did not change");
    select("[data-toolbar=sort]","newest");
    go("pages");
    assert($(".collection-toolbar [data-toolbar=status]"),"Pages use different filter controls");
    fit();
  });
  check("Editor: dropdowny, kalendář, plánování a ukládání", () => {
    go("articles");
    click("edit:0");
    assert($(".date-display").textContent === "" && !has("Čas webu") && !has("Vyberte datum a čas"), "Empty date still has redundant copy");
    assert(!$(".editor-overflow").open && $(".editor-overflow [data-action='link:Uložená verze']"), "Saved version must be in overflow");
    $(".article-settings").open=true;
    select("[data-field=category]", "kategorie/cs/rozpocet.md");
    select("[data-field=author]", "Tomáš Novák");
    click("calendar:date");
    click("calendar-step:date:1");
    const day = $("#date-calendar [data-action^='date-pick:date:']");
    assert(day, "Calendar is not interactive");
    const date = day.dataset.action.split(":").at(-1);
    day.click();
    assert($("#date").value.startsWith(date), "Selected day did not reach the record");
    click("date-clear:date");
    assert($("#date").value === "" && action("date-clear:date").hidden, "Clear date is not reflected in the field");
    set("#date", date + "T09:00");
    $(".split details").open = true;
    click("save");
    close();
    assert($("[data-field=category]").value === "kategorie/cs/rozpocet.md" && $("[data-field=author]").value === "Tomáš Novák", "Selections lost on save");
    $(".split details").open = true;
    click("schedule");
    assert($("#schedule").value === $("#date").value, "Scheduling starts from a different date");
    close();
    fit();
  });
  check("Formátování článku přežije záložky a náhled", () => {
    go("articles");
    click("edit:0");
    const body = $("[data-field=body]"), range = document.createRange(), selection = getSelection();
    body.focus();range.selectNodeContents(body);selection.removeAllRanges();selection.addRange(range);
    click("format:bold");
    assert($("[data-field=body] b,[data-field=body] strong"), "Toolbar did not apply bold");
    click("tab:seo");click("tab:content");
    assert($("[data-field=body] b,[data-field=body] strong"), "Bold lost on editor redraw");
    click("preview");
    assert($(".article-preview b,.article-preview strong"), "Bold missing in preview");
    close();
    $(".split details").open = true;click("save");close();
    go("articles");click("edit:0");
    assert($("[data-field=body] b,[data-field=body] strong"), "Bold lost after saving draft");
  });
  check("Uložené budoucí datum předvolí plánování, ne okamžité zveřejnění", () => {
    go("articles");click("edit:4");
    const time="2095-12-10T09:00";
    set("#date",time);
    $(".split details").open=true;click("save");close();click("receipt-success");
    go("articles");click("edit:4");click("publish");
    assert($("[name=publish-when]:checked").value==="later","Saved future date defaults to immediate publication");
    assert($("#schedule").value===time&&!$("#schedule-fields").hidden,"Saved future date not retained in dialog");
    click("confirm-publish");click("receipt-success");
    assert($(".side-state").innerText.includes("Naplánováno")&&$("#date").value===time,"Publication failed to keep scheduled time");
  });
  check("Přejmenování kategorie nemění stabilní odkaz v článku", () => {
    go("articles");click("edit:2");
    const id=$("[data-field=category]").value;
    assert(id==="kategorie/cs/pruvodce.md","Unexpected initial category reference");
    go("categories");click("catalog:"+id);set("#catalog-name","Návody");click("rename:"+id);
    go("articles");click("edit:2");
    const category=$("[data-field=category]");
    assert(category.value===id&&category.selectedOptions[0].textContent==="Návody","Renaming category broke assigned article reference");
    assert(![...category.options].some(o=>o.textContent==="Průvodce"),"Stale category title still offered");
  });
  check("Stránky: vytvoření konceptu a jeho otevření", () => {
    go("pages");
    click("page-new");
    set("[data-field=page-title]", "Ukázkový ceník");
    $(".split details").open = true;
    click("page-save");
    assert(has("Ukázkový ceník"), "New page not found in collection");
    const row = [...document.querySelectorAll("button.rowlink")].find((node) => node.innerText.includes("Ukázkový ceník"));
    assert(row, "New page cannot be opened");
    row.click();
    assert($("[data-field=page-title]")?.value === "Ukázkový ceník", "New page opened the wrong item");
  });
  check("Média: alt, název a popis lze znovu načíst", () => {
    go("media");
    click("asset:domaci-rozpocet.jpg");
    assert(action("asset-replace") && action("asset-crop"), "Asset detail lacks replacement or crop");
    click("asset-crop");
    assert(!$("#asset-crop-fields").hidden, "Crop did not open");
    set("#asset-crop-fields [name=left]", "20");
    assert($(".asset-showcase img").style.clipPath.includes("20%"), "Changing crop edges did not update the image preview");
    click("asset-crop-cancel");
    assert($("#asset-crop-fields").hidden && $(".asset-showcase img").style.clipPath === "", "Cancel did not restore original preview");
    const values = { title: "Test", alt: "Sešit s domácím rozpočtem", description: "Testovací popis." };
    for (const [key, value] of Object.entries(values)) set("[data-field=asset-" + key + "]", value);
    $("#asset-meta").requestSubmit();
    click("asset:domaci-rozpocet.jpg");
    for (const [key, value] of Object.entries(values)) {
      assert($("[data-field=asset-" + key + "]").value === value, "Media field not saved: " + key);
    }
    close();
    fit();
  });
  check("Poptávky: evidence a nastavení neztrácejí současné schopnosti", () => {
    go("inbox");
    select("[data-field=inbox-form]", "reservation");
    assert(!action("enquiry-detail:P-1023"), "Form filter did not scope the list");
    click("enquiry-detail:P-1024");
    assert(has("Časová osa"), "Missing submission timeline");
    select("[data-field='work:P-1024']", "done");
    close();
    click("enquiry-detail:P-1024");
    assert($("[data-field='work:P-1024']").value === "done", "Workflow state not saved");
    close();
    set("[data-field=inbox-from]", "2026-12-10", "change");
    set("[data-field=inbox-to]", "2026-12-08", "change");
    assert($("[role=alert]")?.innerText.includes("Datum Do"), "Invalid date range is silently empty");
    go("enquirySettings");
    for (const text of ["Pravidla ukládání", "anonymizace", "Přístup k evidenci"]) assert(has(text), "Missing setting " + text);
    set("[name=days]", "210");
    $("#enquiry-retention").requestSubmit();
    close();
    assert($("[name=days]").value === "210", "Retention not saved in prototype");
    fit();
  });
  check("Přesměrování: samostatný editor mimo import", () => {
    byNavLabel("Přesměrování");
    assert(!has("Vyberte soubor a vytvořte si náhled"), "Redirect nav opens import only");
    assert(document.querySelector("main table"), "Existing redirect rules cannot be scanned in a list");
    click("setting-edit:0");
    $("#setting-file details").open = true;
    for (const key of ["id", "from", "to", "status", "mode", "query"]) {
      assert($("#setting-file [data-field=" + key + "]"), "Missing redirect field " + key);
    }
    for (const key of ["enabled", "ignoreCase", "ignoreTrailing"]) {
      assert($("#setting-file [name=" + key + "]")?.type === "checkbox", "Missing redirect switch " + key);
    }
    set("#setting-file [data-field=to]", "/nova-cesta");
    select("#setting-file [data-field=status]", "307");
    select("#setting-file [data-field=query]", "pass");
    $("#setting-file").requestSubmit();
    assert(!$("dialog").open, "Saving the rule did not return to the list");
    assert(has("/nova-cesta"), "Changed destination missing from list");
    click("setting-edit:0");
    $("#setting-file details").open = true;
    assert($("#setting-file [data-field=status]").value === "307", "Redirect status did not survive re-opening");
    assert($("#setting-file [data-field=query]").value === "pass", "Redirect query mode did not survive re-opening");
    close();
    click("setting-edit:-1");
    $("#setting-file details").open = true;
    set("#setting-file [data-field=id]", "loop-test");
    set("#setting-file [data-field=from]", "/Svatba");
    set("#setting-file [data-field=to]", "/svatba/");
    $("#setting-file [name=ignoreCase]").checked = true;
    $("#setting-file [name=ignoreTrailing]").checked = true;
    $("#setting-file").requestSubmit();
    assert($("dialog").open && $("dialog").innerText.includes("cyklus"), "Normalized redirect loop accepted");
    close();
    fit();
  });
  check("Opakovatelné bloky: jedno menu a dvě odlišné sady dat", () => {
    byNavLabel("Opakovatelné bloky");
    assert(!$("#nav [data-action='go:banners']"), "Banners are duplicated in navigation");
    assert(document.querySelector("main table"), "Reusable blocks cannot be scanned in a list");
    click("setting-edit:0");
    assert(!$("dialog").open && $(".block-editor-preview"), "Reusable block is still edited in a popup");
    assert($("#setting-file input[readonly]")?.value === "reblex-422", "Reusable block stable ID is missing or editable");
    for (const key of ["nazev", "block-body", "text", "mista"]) {
      assert($("#setting-file [data-field=" + key + "]"), "Missing block field " + key);
    }
    assert(!$("[data-field=predH2]"),"A shared block exposes the banner position");
    set("#setting-file [data-field=nazev]", "Sdílený blok pro QA");
    const body=$("[data-field=block-body]");
    body.innerHTML="<h2>Nabídka týdne</h2><p><strong>Nový obsah</strong> bez banneru.</p>";
    body.dispatchEvent(new Event('input',{bubbles:true}));
    click("block-preview");
    assert(!$(".block-editor-preview").hidden && $(".block-reader strong").textContent === "Nový obsah", "Standalone block preview lost rich formatting");
    assert(!$(".block-reader").innerText.includes("Sdílený blok pro QA"),"Internal title leaked into the public block preview");
    fit();click("block-preview");
    assert($("[data-field=block-body]").innerHTML.includes("Nabídka týdne"),"Returning to editing lost the draft");
    const more=$(".block-header-actions details");more.open=true;
    assert(action("setting-delete:0").classList.contains("quiet"),"Removal is not a neutral secondary action");
    more.open=false;
    $("#setting-file").requestSubmit();
    assert(has("Sdílený blok pro QA"), "Updated shared block not shown");
    click("setting-edit:0");assert($("[data-field=block-body] strong").textContent==="Nový obsah","Formatted block lost formatting after save and reopen");click("block-editor-back");
    fit();
    click("tab:banners");
    assert($(".tabs [aria-selected=true]")?.textContent==="Bannery v článcích","Banner tab did not become active");
    assert(document.querySelector("main table"), "Article banners cannot be scanned in a list");
    assert(!has("Sdílený blok pro QA"), "Reusable and article banner data are mixed");
    click("setting-edit:0");
    assert($("#setting-file input[readonly]")?.value === "kava-navsteva", "Banner stable ID is missing or editable");
    assert($("#setting-file [data-field=predH2]").value === "2", "Banner placement field missing");
    click("block-editor-back");
    fit();
  });
  check("Nastavení webu: firemní údaje a globální titulek bez duplicity SEO stránek", () => {
    byNavLabel("Nastavení webu");
    assert(!$("#nav [data-action='go:brand'],#nav [data-action='go:business'],#nav [data-action='go:pageSeo']"),"Settings categories are duplicated as menu destinations");
    assert($("#website-settings")&&has("Údaje o firmě")&&has("Výchozí titulky a značka"),"Settings page is a directory instead of a form");
    assert(!has("SEO stránek")&& !$("#website-settings [data-field^='seo-title-']"),"Per-page SEO is duplicated in website settings");
    set("#website-settings [data-field=company]","Ukázková kavárna");
    set("#website-settings [data-field=suffix]","| Ukázková kavárna");
    assert($("#brand-example").textContent==="Kontakt | Ukázková kavárna","Title preview did not update");
    $("#website-settings [data-repeat-list=hours]").closest("details").open=true;
    click("settings-repeat-add:hours");
    set('#website-settings [data-repeat-row=hours]:last-child [data-field=hour]',"Sobota 9:00–15:00");
    $("#website-settings").requestSubmit();
    assert(has("Změny uložené v prototypu."),"Settings did not save together");
    go("health");go("settings");
    assert($("#website-settings [data-field=company]").value==="Ukázková kavárna"&&$("#website-settings [data-field=suffix]").value==="| Ukázková kavárna","Unified settings lost one of its values");
    assert([...document.querySelectorAll("#website-settings [data-field=hour]")].some(input=>input.value==="Sobota 9:00–15:00"),"Repeatable business hours were not saved");
    fit();
  });
  check("SEO jednotlivé stránky je v editoru, má fallback a nezamění jazyk", () => {
    go("pages");click("page-edit:2");click("tab:seo");
    assert($("[data-field=page-seo]").value==="Kontakt","Existing page SEO did not reach its direct editor");
    set("[data-field=page-seo]","Kontakt a rezervace");set("[data-field=page-description]","Rezervujte si místo v kavárně.");
    assert($("#page-search-title").innerText==="Kontakt a rezervace"&&$("#page-search-description").innerText==="Rezervujte si místo v kavárně.","Per-page override not reflected in preview");
    click("page-save");click("page-edit:2");click("tab:seo");
    assert($("[data-field=page-seo]").value==="Kontakt a rezervace","SEO lost after reopening the page");
    set("[data-field=page-seo]","");set("[data-field=page-description]","");
    assert($("#page-search-title").innerText==="Kontakt | Ukázková kavárna"&&$("#page-search-description").innerText==="Vítejte na našem webu.","Empty SEO fields did not restore the page fallback");
    click("page-save");nav();click("lang");click("lang:en");click("page-edit:2");click("tab:seo");
    assert($("[data-field=page-seo]").value===""&&$("#page-search-title").innerText==="Contact | Ukázková kavárna","Other locale received Czech title or description");
    go("pages");nav();click("lang");click("lang:cs");
  });
  check("Stránky a články mají společný editor, náhled a oddělené produkční odkazy", () => {
    go("pages");click("page-edit:2");
    const sameWorkspace = (title, body) => {
      assert($(".editor-grid .editor-frame-label").innerText==="Hlavní obsah","Reference content frame is missing");
      const titleField=$(`[data-field=${title}]`).closest(".field"),bodyField=$(`[data-field=${body}][contenteditable]`);
      assert(titleField.compareDocumentPosition(bodyField)&Node.DOCUMENT_POSITION_FOLLOWING,"Rich content does not follow title");
      if(body==="body")assert(titleField.nextElementSibling.contains($("[data-field=excerpt]"))&&titleField.nextElementSibling.nextElementSibling.contains(bodyField),"Perex must be above the article body");
      assert($(".editor-links [data-action=preview]") && !$(".editor-heading [data-action=preview]"),"Preview is not in the inspector");
    };
    sameWorkspace("page-title","page-body");
    const buttons=[...document.querySelectorAll(".editor-links .btn")].map(node=>node.getBoundingClientRect());
    assert(buttons.length===2 && buttons[0].y===buttons[1].y && buttons[0].height===buttons[1].height,"The editor actions lost their single aligned row");
    assert($("[role=switch]").getAttribute("aria-checked")==="true","Verified publication is not reflected in the switch");
    $("[role=switch]").click();
    assert($("dialog h2").textContent==="Přepnout na soukromé?" && $("[role=switch]").getAttribute("aria-checked")==="true","The switch reports a change before confirmation");
    close();
    click("preview");
    assert($("dialog h2").innerText==="Náhled stránky"&&has("Vítejte na našem webu."),"Page preview not rendering page content");
    close();
    click("editor-public");assert(has("https://kavarna.example/kontakt"),"Published page action lost its route");close();
    $(".editor-overflow").open=true;click("editor-annotations");click("annotation-preview");
    assert($(".site-workspace.with-notes h2").innerText==="Kontakt"&&has("Schvalovací náhled s anotacemi"),"Annotation flow did not open the review workspace");go("pages");
    go("pages");click("page-new");
    assert(action("preview")&&!action("editor-public")&&!action("editor-annotations"),"Unpublished page shows production-only actions");
    go("articles");click("edit:0");sameWorkspace("title","body");fit();
  });
  check("Celý web má sdílenou navigaci a ukládá koncept a anotace odděleně", () => {
    go("home");click("dashboard-link:web");
    click("web-page:1");assert($(".site-paper h2").textContent==="O nás","Public navigation did not change page");
    select("[data-field=workspace-mode]","edit");
    const title=$("[data-web-edit=title]");
    title.textContent="Nové O nás";title.dispatchEvent(new Event("input",{bubbles:true}));
    click("web-save");assert(has("Koncept uložen v ukázce."),"Visual changes were not saved as a draft");
    click("web-mode:public");assert($(".site-paper h2").textContent==="O nás","Draft appeared on public site");
    select("[data-field=workspace-mode]","preview");assert($(".site-paper h2").textContent==="Nové O nás","Draft not shown in preview");
    select("[data-field=workspace-mode]","notes");click("web-page:2");
    set("[data-field=note]","Upřesnit sobotní otevírací dobu.");
    $("#site-annotation").requestSubmit();
    assert(has("Upřesnit sobotní otevírací dobu."),"Annotation not saved");
    click("web-page:1");assert(!has("Upřesnit sobotní otevírací dobu."),"Annotation leaked to another page");
    fit();
  });
  check("Formátování článku zachová tabulku a barvu po přepnutí záložek", () => {
    go("articles");click("edit:5");
    const body=$("[data-field=body]");body.focus();body.textContent="Barevný text";
    getSelection().selectAllChildren(body);document.dispatchEvent(new Event('selectionchange'));
    set('[data-editor-color]','purple','change');
    assert(body.querySelector('[data-webs-tone=purple]')?.textContent==="Barevný text","Color not applied to selected text");
    const range=document.createRange();range.selectNodeContents(body);range.collapse(false);getSelection().removeAllRanges();getSelection().addRange(range);document.dispatchEvent(new Event('selectionchange'));
    click("format:table");assert(body.querySelectorAll('table th').length===3,"Table was not inserted");
    click("tab:seo");click("tab:content");
    assert($("[data-field=body] table")&&$("[data-field=body] [data-webs-tone=purple]"),"Formatting did not survive rerender");
    fit();go("articles");click("force:articles");
  });
  check("Online a soukromé jsou stavy potvrzené webem, termín zůstává u zveřejnění", () => {
    go("articles");click("edit:3");$(".split details").open=true;click("withdraw");click("confirm-withdraw");
    assert($(".side-state").innerText.includes("Čeká"),"Switch reported privacy before the website confirmed it");
    click("receipt-success");assert($(".side-state").innerText.includes("Soukromé"),"Confirmed private state did not reach the editor");
    $(".split details").open=true;click("schedule");
    set("#schedule","2095-12-10T09:00");click("confirm-publish");click("receipt-success");
    assert($(".side-state").innerText.includes("Naplánováno"),"Scheduling a private entry failed");
  });
  check("Pilotní úvodní stránka sdílí jeden koncept mezi formulářem a vizuální úpravou", () => {
    go("pages");click("page-edit:0");click("page-mode:split");
    const formTitle=$("[data-field=page-title]"), canvasTitle=$("[data-page-visual=title]");
    set("[data-field=page-title]","Nový nadpis z formuláře");
    assert(canvasTitle.textContent==="Nový nadpis z formuláře","Form edit did not reach the canvas");
    canvasTitle.textContent="Nadpis upravený na webu";
    canvasTitle.dispatchEvent(new Event("input",{bubbles:true}));
    assert(formTitle.value==="Nadpis upravený na webu","Canvas edit did not reach the form");
    const canvasBody=$("[data-page-visual=body]");
    canvasBody.innerHTML="<p>Text s <strong>formátováním</strong></p>";
    canvasBody.dispatchEvent(new Event("input",{bubbles:true}));
    assert($("[data-field=page-body] strong").textContent==="formátováním","Canvas formatting did not reach the form");
    fit();
    click("page-mode:visual");assert(!$("[data-field=page-body]")&&$("[data-page-visual=body] strong"),"Visual-only mode lost the draft");
    click("page-mode:form");assert($("[data-field=page-body] strong")&&!$("[data-page-visual=body]"),"Form-only mode lost the draft");
    click("page-save");click("page-edit:0");
    assert($("[data-field=page-title]").value==="Nadpis upravený na webu","Visual draft did not save");
    go("pages");click("page-edit:2");assert(!action("page-mode:split"),"Visual edit is exposed outside the pilot");
  });
  check("Export a import: potvrzení až po kontrole", () => {
    go("transfer");
    click("go:transferFiles");
    assert(has("Soubory pro export a import") && has("sablona-importu.csv"), "Transfer library is missing");
    click("go:transfer");
    click("import");$("#import-prepare").requestSubmit();
    assert(action("import-review"), "Preview did not create a batch");
    assert(!action("import-apply") || action("import-apply").disabled, "Batch can be confirmed without opening its review");
    click("import-review");
    assert($("dialog").innerText.includes("Průvodce výběrovou kávou"), "Review did not show the actual sample records");
    close();click("import-apply");
    const dialog = $("dialog"), id = dialog.querySelector("code").innerText;
    set("[data-field=batch-id]", id);
    dialog.querySelector("[name=batch-reviewed]").checked = true;
    $("#import-apply-form").requestSubmit();
    assert(dialog.open && dialog.innerText.includes("Potvrďte změnu"), "Changed URL accepted without explicit confirmation");
    dialog.querySelector("[name=batch-url]").checked = true;
    $("#import-apply-form").requestSubmit();
    assert(!dialog.open && has("Dávka potvrzena v návrhu"), "Reviewed batch could not be confirmed");
    click("tab:redirects");
    assert(has("Export přesměrování"), "Redirect export missing");
    fit();
  });
  check("Slug článků a kategorií je vidět a jde podle něj hledat", () => {
    go("articles");
    set("#query","jak-si-sestavit-domaci-rozpocet");
    assert($("tbody").rows.length===1 && $("tbody").innerText.includes("jak-si-sestavit-domaci-rozpocet"), "Article slug not visible or searchable");
    fit();
    go("categories");
    set("#query","pruvodce");
    assert($("tbody").rows.length===1 && $("tbody").innerText.includes("pruvodce"),"Stable category slug missing");
    fit();
  });
  check("Média mají tabulku, karty, typový filtr, hledání a řazení", () => {
    go("media");
    assert($("table") && action("media-view:list").getAttribute("aria-pressed")==="true","Media do not default to a table");
    select('[data-toolbar="media-type"]',"file");
    assert($("tbody").rows.length===1 && $("tbody").innerText.includes("rozpocet-sablona.pdf"),"File type filter did not narrow the table");
    click("media-view:grid");
    assert(!$("table")&&document.querySelectorAll(".tile").length===1,"Grid lost current filter");
    click("asset:rozpocet-sablona.pdf");
    assert($("dialog").open,"Grid click did not open the same asset detail");
    close();
    click("media-view:list");
    select('[data-toolbar="media-type"]',"image");
    select('[data-toolbar="media-sort"]',"za");
    assert($("tbody tr:first-child").innerText.includes("rozpocet-pro-rodinu.webp"),"Reverse file ordering did not apply");
    set("#query","rezerva");
    assert($("tbody").rows.length===1 && $("tbody").innerText.includes("rezerva.webp"),"Search did not combine with image filter");
    fit();
  });
  check("Navigace ukládá hlavičku a patičku zvlášť, formulář propíše pole na web", () => {
    go("navigation");
    assert(!$("[data-field=managed-href]")&&!$("[data-field=managed-label]"),"The navigation still opens as a wall of edit fields");
    click("managed-open:2");
    set('[data-managed-index="2"] [data-field="managed-label"]',"Ozvěte se");
    click("managed-move:2:-1");
    $("#managed-site").requestSubmit();
    assert($("[data-managed-status]").innerText==="Uloženo","Header changes failed to save");
    click("nav-placement:footer");
    click("managed-add");
    set('[data-field="managed-label"]',"Napište nám");
    set('[data-field="managed-href"]',"//example.test");
    $("#managed-site").requestSubmit();
    assert($("[data-managed-status]").innerText.includes("platné"),"Invalid footer navigation saved");
    click("managed-remove:0");
    click("managed-choose-page");select('[data-field="managed-new-page"]',"page:2");click("managed-add-page");
    assert(!$("[data-field=managed-href]"),"Page selection still requires a typed URL");
    click("managed-open:0");set('[data-field="managed-label"]',"Napište nám");click("managed-close");
    $("#managed-site").requestSubmit();
    assert($("[data-managed-status]").innerText==="Uloženo","Footer changes failed to save");
    fit();
    go("enquirySettings");
    if ($('[data-field="enquiry-lens"]').value!=="manager") select('[data-field="enquiry-lens"]',"manager");
    select('[data-field="enquiry-settings-form"]',"reservation");
    assert(!action("go:formFields"),"Integrated form incorrectly appeared editable");
    select('[data-field="enquiry-settings-form"]',"contact");
    click("go:formFields");
    click("contact-edit:zprava");assert($('[data-field="contact-required"]').disabled,"Message must remain required");
    click("contact-edit:jmeno");select('[data-field="contact-field-position"]',"left");
    click("contact-edit:email");assert($('[data-field="contact-required"]').disabled,"Email must remain required");
    select('[data-field="contact-field-position"]',"right");select('[data-field="contact-field-row"]',"1");
    assert($('[data-contact-layout-row="1"]').innerText.includes('Vlevo')&&$('[data-contact-layout-row="1"]').innerText.includes('Vpravo'),"Builder lacks explicit row positions");
    $(".contact-layout-preview").open=true;
    const previewField=key=>$('#managed-contact-preview [data-contact-field="'+key+'"]').getBoundingClientRect();
    assert(previewField("jmeno").left<previewField("email").left&&previewField("jmeno").top===previewField("email").top,"Desktop layout does not put name and email on the same row");
    click("contact-preview:mobile");
    assert(previewField("jmeno").left===previewField("email").left&&previewField("jmeno").top<previewField("email").top,"Mobile preview does not use a single column");
    click("contact-add-row:full");click("contact-insert:1:5:full");
    select('[data-field="contact-preset"]',"firma");
    set('[data-field="contact-new-label"]',"Název firmy");click("contact-create");
    $("#managed-site").requestSubmit();
    assert($("[data-managed-status]").innerText==="Uloženo","Contact fields failed to save");
    fit();
    go("pages");click("page-edit:2");set('[data-field="page-slug"]',"/novy-kontakt");click("page-save");
    go("home");click("web-open:preview");
    assert($(".site-paper nav .actions").children[1].innerText==="Ozvěte se", "Saved header title or order missing from website");
    assert($(".site-paper footer").innerText.includes("Napište nám"),"Saved footer links missing from website");
    click("web-page:2");
    assert($('[aria-label="Kontaktní formulář"]').innerText.includes("Název firmy"),"Saved contact field missing from website");
    const contact=$('[aria-label="Kontaktní formulář"]');
    const left=contact.querySelector('[data-contact-field="jmeno"]');
    const right=contact.querySelector('[data-contact-field="email"]');
    assert(left.dataset.position==="left"&&right.dataset.position==="right","Field positions were not saved or used on the site");
    assert((left.getBoundingClientRect().left<right.getBoundingClientRect().left)===(innerWidth>=640),"Rendered contact layout does not adapt to screen width");
    assert($("#web-workspace-status").textContent.endsWith("/novy-kontakt"),"Linked page keeps the obsolete slug");
    fit();
  });
  check("Krok a řádek určují polohu, vlastní pole z druhého kroku se objeví v ukázce e-mailu", () => {
    go("enquirySettings");select('[data-field="enquiry-settings-form"]',"contact");click("go:formFields");
    click("contact-add-step");click("contact-remove-step");assert(!action("contact-step:2"),"Empty step cannot be removed");
    click("contact-add-step");assert($('[aria-label="Rozložení kroku 2"] h3').textContent==="Krok 2","Second step not visible");
    click("contact-insert:2:1:left");set('[data-field="contact-new-label"]',"Termín konzultace");select('[data-field="contact-new-type"]',"select");click("contact-create");
    set('[data-field="contact-options"]',"Dopoledne\nOdpoledne");click("contact-inspector-close");
    click("contact-insert:2:1:right");set('[data-field="contact-new-label"]',"Počet apartmánů");select('[data-field="contact-new-type"]',"number");click("contact-create");
    const row=$('[aria-label="Rozložení kroku 2"] [data-contact-layout-row="1"]');
    assert(row.querySelectorAll("button")[0].innerText.includes("Vlevo\nTermín konzultace")&&row.querySelectorAll("button")[1].innerText.includes("Vpravo\nPočet apartmánů"),"Row view does not identify left/right fields");
    const customNumber=$('[data-contact-editor]').dataset.contactEditor;
    const customSelect=rows=>rows.find(button=>button.innerText.includes("Termín konzultace")).dataset.action.split(":")[1];
    const selectKey=customSelect([...row.querySelectorAll("button")]);
    set('[data-field="contact-field-position"]',"left","change");assert($('[data-contact-error]').textContent.includes("obsazená")&&$('[data-field="contact-field-position"]').value==="right","Moving into an occupied slot is not safely rejected");
    $("#managed-site").requestSubmit();assert($('[data-managed-status]').textContent==="Uloženo","Multi-step form failed to save");fit();
    go("home");click("dashboard-link:web");click("web-page:2");
    assert($("#public-contact").innerText.includes("Krok 1 z 2"),"Public form must start on the first step");
    $("#public-contact").requestSubmit();assert($("#public-contact").innerText.includes("Krok 1 z 2"),"Missing required fields allow skipping a step");
    for(const [key,value] of [["jmeno","Jana"],["email","jana@example.test"],["zprava","Ráda bych nabídku."]])set('#public-contact [name="'+key+'"]',value);
    $("#public-contact").requestSubmit();assert($("#public-contact").innerText.includes("Krok 2 z 2")&&!$("#public-contact [name=email]"),"First step fields leaked to the second step");
    set('#public-contact [name="'+selectKey+'"]',"Dopoledne");set('#public-contact [name="'+customNumber+'"]',"3");
    click("contact-public-back");assert($("#public-contact [name=email]").value==="jana@example.test","Back lost the first step");
    $("#public-contact").requestSubmit();assert($('#public-contact [name="'+customNumber+'"]').value==="3","Next lost custom input");
    $("#public-contact").requestSubmit();
    const email=$('.contact-public dl');assert(email.innerText.includes("Termín konzultace")&&email.innerText.includes("Dopoledne")&&email.innerText.includes("Počet apartmánů")&&email.innerText.includes("3"),"Custom field labels or values are missing from the notification preview");
    fit();
  });
  check("Hlavní cesta: nový článek, stejný text v obou režimech, koncept a automatický veřejný výpis", () => {
    go("home");click("new");
    set('[data-field="title"]',"Článek připravený v redakci");
    click("publish");assert($("dialog").innerText.includes("Doplňte text článku"),"An empty article can publish");close();
    const body=$('[data-field="body"]');body.innerHTML="<p><strong>Hotový text</strong> bez dalších nastavení.</p>";
    body.dispatchEvent(new Event('input',{bubbles:true}));
    click("article-mode:website");assert($("#article-writing").classList.contains("writing-web")&&$('[data-field="body"] strong').textContent==="Hotový text","Website writing mode lost the form draft");
    click("article-mode:form");assert($('[data-field="body"] strong').textContent==="Hotový text","Form lost website draft");
    click("save");click("receipt-success");assert(has("Web potvrdil stav konceptu."),"Draft was not saved");
    go("home");click("dashboard-link:web");assert(!$(".site-latest").innerText.includes("Článek připravený v redakci"),"A draft appeared on the public homepage");
    go("articles");const row=[...document.querySelectorAll('tbody .rowlink')].find(button=>button.innerText.includes("Článek připravený v redakci"));assert(row,"Saved draft cannot be reopened");row.click();
    click("publish");assert(!$("dialog").open&&action("receipt-success"),"Immediate publication requires an extra scheduling dialog");click("receipt-success");
    assert(has("Článek je na webu."),"Public status not confirmed");
    go("home");click("dashboard-link:web");const latest=$(".site-latest button");assert(latest.innerText.includes("Článek připravený v redakci"),"Published article not first in latest articles");latest.click();
    assert($(".site-paper article h2").textContent==="Článek připravený v redakci"&&$(".site-paper article strong").textContent==="Hotový text","Latest article does not open its public page");fit();
  });
  check("Superadmin, uživatelé, přihlášení", () => {
    $("#top details").open = true;
    click("go:admin");
    assert(has("Portfolio webů"), "Superadmin not reachable");
    go("users");
    assert(has("Správa uživatelů"), "User management not reachable");
    $("#top details").open = true;
    click("go:login");
    assert(has("Přihlásit přes GitHub") && has("Pokračovat e-mailem"), "Sign-in methods missing");
  });
  const until = async (condition, label) => {
    for(let i=0;i<30;i++){if(condition())return;await new Promise(resolve=>setTimeout(resolve,10))}
    assert(false,label);
  };
  const historyName="Zpět a vpřed zachová adresu i správný záznam";
  try{
    click("go:articles");
    click("edit:1");const first=location.hash;
    go("articles");click("edit:2");const second=location.hash;
    assert(first!==second, "Editor URL does not identify a record");
    set("[data-field=title]", "Neuložený titulek");
    history.back();
    await until(()=>location.hash===second&&$("dialog").open,"Editor address not restored before asking to discard");
    close();
    assert($("[data-field=title]").value==="Neuložený titulek","Cancel lost unsaved title");
    history.back();
    await until(()=>$("dialog").open&&location.hash===second,"Second Back did not ask for confirmation");
    click("history-leave");
    await until(()=>location.hash==="#articles"&&!!action("edit:2"),"Confirmed Back did not open list");
    history.forward();
    await until(()=>location.hash===second&&!!$("[data-field=title]"),"Forward did not reopen editor");
    assert($("[data-field=title]").value!=="Neuložený titulek" && $("[data-field=title]").value.includes("spořit"),"Forward reopened wrong record or unsaved title");
    rows.push({name:historyName,ok:true});
  }catch(error){rows.push({name:historyName,ok:false,error:String(error.message)})}

  const report = document.createElement("script");
  report.id = "prototype-review-results";
  report.type = "application/json";
  report.textContent = JSON.stringify({ width: innerWidth, cases: rows });
  parent.document.body.append(report);
}

const tempParent = await realpath(tmpdir());
const temp = await mkdtemp(join(tempParent, "pagescms-prototype-review-"));
try {
  const source = await readFile(sourcePath, "utf8");
  if (!source.includes("</body>")) throw Error("Prototype closing body tag not found.");
  const instrumented = source.replace("</body>", "<script>(" + runCases.toString() + ")();</script></body>");
  await writeFile(join(temp, "prototype.html"), instrumented);
  const widths = process.argv.slice(2).length ? process.argv.slice(2).map(Number) : [1280, 390, 320];
  if (widths.some((width) => !Number.isInteger(width) || width < 240 || width > 2400)) throw Error("Widths must be integers between 240 and 2400.");
  const reports = await Promise.all(widths.map(async (width, index) => {
    const fixture = join(temp, "viewport-" + index + ".html");
    await writeFile(fixture, '<!doctype html><meta charset="utf-8"><iframe style="border:0;width:' + width + 'px;height:1100px" src="prototype.html"></iframe>');
    const { stdout } = await exec(browser, [
      "--headless", "--no-first-run", "--disable-background-networking", "--disable-extensions", "--allow-file-access-from-files",
      "--user-data-dir=" + join(temp, "chrome-" + index), "--window-size=" + Math.max(width + 60, 560) + ",1200",
      "--force-device-scale-factor=1", "--virtual-time-budget=1500", "--dump-dom", pathToFileURL(fixture).href,
    ], { windowsHide: true, timeout: 25000, maxBuffer: 8 * 1024 * 1024 });
    const match = stdout.match(/<script id="prototype-review-results" type="application\/json">(.*?)<\/script>/s);
    if (!match) throw Error("No browser report for " + width + "px. Check stdout and prototype JavaScript errors.");
    return { requestedWidth: width, ...JSON.parse(match[1]) };
  }));
  for (const report of reports) {
    const passed = report.cases.filter((result) => result.ok).length;
    console.log(report.requestedWidth + "px (browser " + report.width + "px): " + passed + "/" + report.cases.length);
    if (report.requestedWidth !== report.width) {
      console.error("  FAIL: Chromium did not use the requested viewport");
      process.exitCode = 1;
    }
    for (const result of report.cases.filter((item) => !item.ok)) {
      console.error("  FAIL " + result.name + " — " + result.error);
      process.exitCode = 1;
    }
  }
} finally {
  const resolved = await realpath(temp);
  const child = relative(tempParent, resolved);
  if (dirname(resolved) === tempParent && !child.startsWith("..") && basename(resolved).startsWith("pagescms-prototype-review-")) {
    await rm(resolved, { recursive: true, force: true, maxRetries: 4, retryDelay: 100 }).catch((error) => console.warn("Temporary browser data remains:", error.message));
  }
}
