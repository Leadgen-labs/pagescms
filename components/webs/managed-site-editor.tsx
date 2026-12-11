"use client";

import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import useSWR from "swr";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useConfig } from "@/contexts/config-context";
import { useLanguage } from "@/contexts/language-context";
import { useContentLanguage } from "@/contexts/use-content-language";
import { requireApiSuccess } from "@/lib/api-client";
import { useUnsavedNavigation } from "@/components/unsaved-navigation";
import { internalProjectPath, publicProjectPath } from "@/lib/project-url";
import { getSchemaByName } from "@/lib/schema";
import { editorialLocales } from "@/lib/webs/content-language";
import { ContactFormBuilder } from "./contact-form-builder";
import type { ContactLayoutField, ContactPosition } from "./contact-form-layout";

type Row = Omit<ContactLayoutField,"name"|"required"> & { placement?: "header" | "footer"; href?: string; pageRef?: string; name?: string; required?: boolean };
type PageChoice = { pageRef: string; label: string; href: string };
type Snapshot = { sha: string; contentObject: Row[] };
type Draft = { sha: string; rows: Row[] };
const managedNames = ["jmeno","email","telefon","zprava","firma","predmet"];
const fixed = (name?: string) => name === "email" || name === "zprava";
const selectStyle = "min-h-9 w-full rounded-md border bg-background px-2.5 text-sm";
const keyStyle = "space-y-1 text-sm font-medium";

export function ManagedSiteEditor({ name, path, embedded = false, onDirtyChange }: {
  name: string; path: string; embedded?: boolean; onDirtyChange?: (dirty: boolean) => void;
}) {
  const { config } = useConfig();
  const { language, t } = useLanguage();
  const pathname = internalProjectPath(usePathname());
  const isNav = name === "navigace-webu";
  const project = config ? `/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}` : "";
  const base = project && `/api${project}`;
  const { data, error, mutate } = useSWR(base ? `${base}/entries/${encodeURIComponent(path)}?name=${encodeURIComponent(name)}` : null,
    async url => {
      const { data } = await requireApiSuccess<{ status: "success"; data: Snapshot }>(await fetch(url, { cache: "no-store" }), t("Nastavení se nepodařilo načíst.", "Could not load settings."));
      if (!data.sha || !Array.isArray(data.contentObject)) throw Error(t("Nastavení nemá správný formát.", "The settings are in an invalid format."));
      return data;
    }, { revalidateOnFocus: false, revalidateOnReconnect: false });
  const [draft, setDraft] = useState<Draft | null>(null);
  const [placement, setPlacement] = useState<"header" | "footer">("header");
  const [chosenLocale, setChosenLocale] = useState("");
  const [expanded, setExpanded] = useState<number | null>(null);
  const [addingPage,setAddingPage] = useState(false);
  const [pendingTarget,setPendingTarget] = useState("");
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [saved, setSaved] = useState(false);
  const rows = draft?.rows ?? data?.contentObject ?? [];
  const editorialLanguages = editorialLocales(config?.object.navigation?.content ?? config?.object.content ?? []);
  const locales = [...new Set<string>([
    ...editorialLanguages,
    ...rows.map(row => row.locale).filter(Boolean),
  ])];
  const { active: contentLocale } = useContentLanguage(project, pathname, locales);
  const needsLanguagePicker = locales.length > 1 && (embedded || locales.some(value => !editorialLanguages.includes(value)));
  const locale = (needsLanguagePicker && chosenLocale && locales.includes(chosenLocale) ? chosenLocale : contentLocale) || language;
  const schema = getSchemaByName(config?.object,name);
  const canLinkPage = isNav && Boolean(schema?.fields?.some((field: { name?:string })=>field.name==="pageRef"));
  const canPlaceFields = !isNav && Boolean(schema?.fields?.some((field: { name?:string })=>field.name==="position"));
  const canBuildContact = canPlaceFields && ["step","row","type","options"].every(key => schema?.fields?.some((field:{name?:string})=>field.name===key));
  const collectionName = `redakcni-stranky-${locale}`;
  const collection = getSchemaByName(config?.object, collectionName);
  const { data: editorialPages, isLoading: loadingPages, error: pageLoadError } = useSWR(canLinkPage && base && collection?.type === "collection" && typeof collection.path === "string"
    ? `${base}/collections/${collectionName}?${new URLSearchParams({ path: collection.path, fields: "title,status,visibility", refresh: "1" })}` : null, async url => {
      const { data } = await requireApiSuccess<{ data:{ contents:{ name:string; path:string; pageRef?:string; fields?:{title?:string;status?:string;visibility?:string} }[] } }>(await fetch(url), t("Stránky se nepodařilo načíst.","Could not load pages."));
      return data.contents.flatMap(item => item.pageRef ? [{
        pageRef:item.pageRef, label:item.fields?.title || item.name,
        href:`/stranka/${item.path.split("/").at(-1)?.replace(/\.json$/,"")}/`,
      }] : []);
    }, {revalidateOnFocus:false});
  const en = locale.startsWith("en");
  const choices: PageChoice[] = [{pageRef:"static:home",label:en?"Home":"Úvod",href:"/"},{pageRef:"static:blog",label:"Blog",href:"/blog/"},{pageRef:"static:contact",label:en?"Contact":"Kontakt",href:"/kontakt/"},...(editorialPages ?? [])];
  const visible = rows.map((row,index) => ({ row,index })).filter(({row}) => row.locale === locale && (!isNav || row.placement === placement));
  const availablePages = choices.filter(choice=>!visible.some(({row})=>row.pageRef===choice.pageRef || (!row.pageRef && row.href && normalizedHref(row.href)===normalizedHref(choice.href))));
  const names: Record<string,string> = {
    jmeno:en?"Name":"Jméno",email:"E-mail",telefon:en?"Phone":"Telefon",
    zprava:en?"Message":"Zpráva",firma:en?"Company":"Firma",predmet:en?"Subject":"Předmět",
  };
  const configuredContact = visible.flatMap(({row})=>row.name?[{...row,name:row.name,required:row.required??false}]:[]);
  const contactDefaults: ContactLayoutField[] = [
    {locale,name:"jmeno",label:en?"Name":"Jméno",required:true},
    {locale,name:"email",label:"E-mail",required:true},
    {locale,name:"telefon",label:en?"Phone":"Telefon",required:false},
    {locale,name:"zprava",label:en?"Message":"Zpráva",required:true},
  ];
  const positionLabels: Record<ContactPosition,string> = {full:t("Celý řádek","Full row"),left:t("Levý sloupec","Left column"),right:t("Pravý sloupec","Right column")};
  const unused = managedNames.filter(field => !visible.some(({row}) => row.name === field));
  const dirty = Boolean(draft);
  const { confirmation } = useUnsavedNavigation(!embedded && dirty);
  useEffect(() => { onDirtyChange?.(dirty); }, [dirty, onDirtyChange]);
  useEffect(() => { setExpanded(null); setAddingPage(false); setPendingTarget(""); }, [locale]);
  function change(update: (previous: Row[]) => Row[]) {
    if (!data || busy) return;
    setSaved(false);setIssue("");
    setDraft(old => ({ sha:old?.sha ?? data.sha, rows:update(old?.rows ?? data.contentObject) }));
  }
  const patch = (index: number, patch: Partial<Row>) => change(old => old.map((row,i) => i===index ? { ...row,...patch } : row));
  const reorder = (index: number, other: number) => change(old => old.map((row,i) => i===index ? old[other] : i===other ? old[index] : row));
  function addAddress() {
    setAddingPage(false);setExpanded(rows.length);change(old=>[...old,{locale,placement,label:"",href:""}]);
  }
  function addPage() {
    const target=availablePages.find(choice=>choice.pageRef===pendingTarget);
    if (!target) return;
    change(old=>[...old,{locale,placement,label:target.label,href:target.href,pageRef:target.pageRef}]);
    setPendingTarget("");setAddingPage(false);
  }
  function switchPlacement(next: "header"|"footer") { setPlacement(next);setExpanded(null);setAddingPage(false);setPendingTarget(""); }
  async function save() {
    if (!draft || busy || !base) return;
    setBusy(true);setIssue("");
    try {
      const trimmed = draft.rows.map(row => ({...row,label:row.label.trim(),...(isNav?{href:row.href?.trim()}:{options:row.type==="select" ? row.options?.map(option=>option.trim()).filter(Boolean) : undefined})}));
      if (trimmed.some(row => !row.label || (isNav && !validHref(row.href ?? "")))) {
        throw Error(isNav ? t("Doplňte text a platnou adresu všech odkazů.", "Enter a label and valid address for every link.") : t("Doplňte popisek všech polí.", "Enter a label for every field."));
      }
      if (!isNav && trimmed.some(row => /\p{Cc}/u.test(row.label) || (row.type==="select" && (!row.options?.length || row.options.length>40 || new Set(row.options).size!==row.options.length || row.options.some(option=>option.length>100||/\p{Cc}/u.test(option)))))) {
        throw Error(t("Zkontrolujte popisky a jedinečné možnosti výběru (nejvýše 40).", "Check field labels and unique choices (up to 40)."));
      }
      if (isNav && new Set(trimmed.map(row => JSON.stringify([row.locale,row.placement,row.pageRef ?? row.href]))).size !== trimmed.length) {
        throw Error(t("Jeden odkaz je v menu dvakrát.", "A link appears twice in the same menu."));
      }
      const response = await fetch(`${base}/files/${encodeURIComponent(path)}`,{method:"POST",headers:{"content-type":"application/json"},
        body: JSON.stringify({ type:"content", name, sha:draft.sha, content:trimmed, onConflict:"error" }) });
      const { data } = await requireApiSuccess<{ status:"success"; data:{ sha:string } }>(response,t("Nastavení se nepodařilo uložit.", "Could not save settings."));
      await mutate({ sha:data.sha,contentObject:trimmed },{revalidate:false});
      setDraft(null);setSaved(true);setExpanded(null);
    } catch (problem) { setIssue(problem instanceof Error ? problem.message : String(problem)); }
    finally { setBusy(false); }
  }
  const Heading = embedded ? "h2" : "h1";
  const formId = embedded ? "visual-page-navigation-form" : "managed-site-editor";
  return <section className="min-w-0 space-y-4">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <Heading className={embedded ? "text-base font-semibold" : "cms-page-heading"}>{isNav ? t("Navigace", "Navigation") : t("Kontaktní formulář", "Contact form")}</Heading>
      <div className="flex flex-wrap gap-2">
        {!isNav && config && <Button asChild variant="outline"><Link href={publicProjectPath(`/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}/submissions/forms`)}>{t("Zpět na formuláře","Back to forms")}</Link></Button>}
        <Button type="submit" form={formId} disabled={!draft || busy}>{busy ? t("Ukládá se…","Saving…") : embedded ? t("Uložit menu", "Save menu") : t("Uložit","Save")}</Button>
      </div>
    </header>
    {error && <div role="alert" className="rounded-lg border p-3 text-sm text-destructive">{error.message}</div>}
    {issue && <p role="alert" className="text-sm text-destructive">{issue}</p>}
    {saved && <p role="status" className="text-sm text-muted-foreground">{t("Uloženo. Na webu se projeví po nasazení.", "Saved. The website updates after deployment.")}</p>}
    {!data && !error && <p role="status" className="text-sm text-muted-foreground">{t("Načítání…","Loading…")}</p>}
    {data && <form id={formId} onSubmit={event => {event.preventDefault();void save();}} className="space-y-4">
      {(isNav || needsLanguagePicker) && <div className="flex flex-wrap items-end justify-between gap-3 border-b pb-3">
        {isNav && <div className="flex gap-2" role="group" aria-label={t("Umístění menu","Menu location")}>
          <Button type="button" size="sm" variant={placement==="header"?"secondary":"ghost"} aria-pressed={placement==="header"} onClick={()=>switchPlacement("header")}>{t("Hlavička","Header")}</Button>
          <Button type="button" size="sm" variant={placement==="footer"?"secondary":"ghost"} aria-pressed={placement==="footer"} onClick={()=>switchPlacement("footer")}>{t("Patička","Footer")}</Button>
        </div>}
        {needsLanguagePicker&&<label className="space-y-1 text-sm font-medium">{isNav?t("Jazyk menu","Menu language"):t("Jazyk formuláře","Form language")}<select className={selectStyle} value={locale} onChange={event=>setChosenLocale(event.target.value)}>{locales.map(value=><option key={value} value={value}>{value.toUpperCase()}</option>)}</select></label>}
      </div>}
      <p className="text-sm text-muted-foreground">{isNav
        ? placement==="footer" ? t("Odkazy doplní patičku. Právní odkazy zůstávají.","These links are added to the footer. Legal links stay in place.")
          : t("Prázdná hlavička použije výchozí menu. Přepínač jazyka zůstává.","An empty header uses the default menu. The language switcher stays in place.")
        : canBuildContact ? t("Vyplněná pole se automaticky přidají do e-mailu. E-mail a zpráva jsou vždy povinné.","Completed fields automatically appear in the email. Email and message are always required.")
        : t("Kroky a vlastní pole se zpřístupní po aktualizaci konfigurace webu.","Steps and custom fields are available after the website configuration is updated.")}</p>
      {canLinkPage && (loadingPages || pageLoadError) && <p role="status" className="text-sm text-muted-foreground">{loadingPages?t("Načítám stránky…","Loading pages…"):t("Nepodařilo se načíst všechny stránky. Výchozí odkazy jsou dál dostupné.","Could not load all pages. Default links remain available.")}</p>}
      {canBuildContact ? <ContactFormBuilder key={locale} locale={locale} names={names} busy={busy}
        fields={configuredContact.length ? configuredContact : contactDefaults}
        onChange={next=>change(old=>[...old.filter(row=>row.locale!==locale),...next])} /> : <div className={canPlaceFields?"grid items-start gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]":""}>
      <fieldset disabled={busy} className="min-w-0 space-y-3">
        {isNav&&!visible.length&&<p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">{t("Zatím žádné vlastní odkazy.","No custom links yet.")}</p>}
        <ol className="divide-y overflow-hidden rounded-lg border bg-card empty:hidden">{visible.map(({row,index},at)=>{
          const target=choices.find(choice=>choice.pageRef===row.pageRef || (!row.pageRef && row.href && normalizedHref(row.href)===normalizedHref(choice.href)));
          if (expanded!==index) return <li key={isNav?index:row.name ?? index}>
            <button type="button" aria-expanded="false" aria-label={!isNav?`${t("Upravit pole","Edit field")} ${row.label || names[row.name ?? ""]}`:undefined} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-muted/40 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring" onClick={()=>setExpanded(index)}>
              <span className="min-w-0 flex-1"><span className="block break-words text-sm font-medium">{row.label || (isNav?t("Nový odkaz","New link"):names[row.name ?? ""])}</span>
              <span className="block break-words text-xs text-muted-foreground">{isNav ? (target ? (target.label === row.label ? t("Stránka webu","Website page") : target.label) : row.href||t("Cíl zatím nevybraný","No destination yet")) : [canPlaceFields?positionLabels[row.position??"full"]:null,row.required?t("Povinné","Required"):null].filter(Boolean).join(" · ")}</span></span>
              <span className="text-sm text-muted-foreground">{t("Upravit","Edit")}</span>
            </button></li>;
          return <li key={isNav?index:row.name ?? index} className="flex flex-wrap items-end gap-3 bg-muted/30 p-4">
          {!isNav && <span className="w-full text-sm font-medium">{names[row.name ?? ""] ?? row.name}</span>}
          <label className={`${keyStyle} min-w-32 flex-1`}>{isNav?t("Text odkazu","Link label"):t("Popisek","Label")}<Input value={row.label} maxLength={80} onChange={event=>patch(index,{label:event.target.value})} /></label>
          {isNav ? <div className="min-w-36 flex-1 space-y-2">
            {canLinkPage && <label className={`block ${keyStyle}`}>{t("Kam odkaz vede","Link destination")}
              <select className={selectStyle} value={row.pageRef ?? "url"} onChange={event=>{
                const target=choices.find(choice=>choice.pageRef===event.target.value);
                patch(index,target?{pageRef:target.pageRef,href:target.href,label:row.label.trim() || target.label}:{pageRef:undefined,href:row.pageRef?"":row.href});
              }}>
                <option value="url">{t("Zadat adresu","Enter an address")}</option>
                {row.pageRef && !choices.some(choice=>choice.pageRef===row.pageRef) && <option value={row.pageRef}>{t("Uložená stránka","Saved page")}</option>}
                <optgroup label={t("Stránky webu","Website pages")}>{choices.map(choice=><option key={choice.pageRef} value={choice.pageRef}>{choice.label}</option>)}</optgroup>
              </select>
            </label>}
            {!row.pageRef && <label className={`block ${keyStyle}`}>{t("Adresa","Address")}<Input value={row.href ?? ""} maxLength={500} onChange={event=>patch(index,{href:event.target.value})} /></label>}
          </div>
            : <label className="flex min-h-9 items-center gap-2 text-sm"><input type="checkbox" checked={row.required===true} disabled={fixed(row.name)} onChange={event=>patch(index,{required:event.target.checked})} />{t("Povinné","Required")}</label>}
          {canPlaceFields && <label className={`${keyStyle} min-w-32 flex-1`}>
            <span>{t("Umístění", "Placement")}<span className="sr-only"> · {names[row.name ?? ""] ?? row.name}</span></span>
            <select className={selectStyle} value={row.position ?? "full"} onChange={event=>{
              const position=event.target.value;
              if(position==="left" || position==="right" || position==="full")patch(index,{position});
            }}>
              {Object.entries(positionLabels).map(([key,label])=><option key={key} value={key}>{label}</option>)}
            </select>
          </label>}
          <div className="flex w-full flex-wrap gap-1 border-t pt-2">
            <Button type="button" size="sm" variant="ghost" aria-label={t("Posunout nahoru","Move up")} disabled={at===0} onClick={()=>{reorder(index,visible[at-1].index);setExpanded(visible[at-1].index);}}><ArrowUp aria-hidden="true" />{t("Výš","Up")}</Button>
            <Button type="button" size="sm" variant="ghost" aria-label={t("Posunout dolů","Move down")} disabled={at===visible.length-1} onClick={()=>{reorder(index,visible[at+1].index);setExpanded(visible[at+1].index);}}><ArrowDown aria-hidden="true" />{t("Níže","Down")}</Button>
            {(isNav || !fixed(row.name)) && <Button type="button" size="sm" variant="ghost" onClick={()=>{change(all=>all.filter((_,i)=>i!==index));setExpanded(null);}}><Trash2 aria-hidden="true" />{t("Odebrat","Remove")}</Button>}
            <Button type="button" size="sm" variant="outline" className="ms-auto" onClick={()=>setExpanded(null)}>{t("Hotovo","Done")}</Button>
          </div>
        </li>})}</ol>
        {isNav ? addingPage ? <div className="flex flex-wrap items-end gap-2 rounded-lg border bg-card p-3">
          <label className="min-w-40 flex-1"><span className="text-sm font-medium">{t("Kterou stránku přidat?","Which page should be added?")}</span><select className={selectStyle} value={pendingTarget} onChange={event=>setPendingTarget(event.target.value)}><option value="">{t("Vyberte stránku","Choose a page")}</option>{availablePages.map(choice=><option key={choice.pageRef} value={choice.pageRef}>{choice.label}</option>)}</select></label>
          <Button type="button" size="sm" disabled={!pendingTarget} onClick={addPage}>{t("Přidat","Add")}</Button><Button type="button" size="sm" variant="ghost" onClick={()=>{setAddingPage(false);setPendingTarget("");}}>{t("Zrušit","Cancel")}</Button>
        </div> : <div className="flex flex-wrap gap-2">
          {canLinkPage&&availablePages.length>0&&<Button type="button" size="sm" variant="outline" onClick={()=>{setExpanded(null);setAddingPage(true);}}><Plus aria-hidden="true" />{t("Přidat stránku","Add a page")}</Button>}
          <Button type="button" size="sm" variant={canLinkPage?"ghost":"outline"} onClick={addAddress}>{t("Přidat odkaz na adresu","Add a URL link")}</Button>
        </div>
          : unused.length > 0 && <select className="min-h-9 rounded-md border bg-background px-2.5 text-sm" aria-label={t("Přidat pole","Add field")} value=""
            onChange={event=>{const name=event.target.value;if(unused.includes(name)){setExpanded(rows.length);change(old=>[...old,{locale,name,label:names[name],required:fixed(name)}]);}}}>
            <option value="">{t("Přidat pole…","Add field…")}</option>{unused.map(field=><option key={field} value={field}>{names[field]}</option>)}
          </select>}
      </fieldset>
      {canPlaceFields && <ContactLayoutPreview rows={visible.map(({row})=>row)} />}
      </div>}
    </form>}
    {!embedded && confirmation}
  </section>;
}

function ContactLayoutPreview({rows}:{rows:Row[]}) {
  const {t}=useLanguage();
  const [mobile,setMobile]=useState(false);
  return <section className="order-first min-w-0 space-y-4 rounded-lg border bg-card p-4 lg:sticky lg:top-20 lg:order-last" aria-labelledby="contact-preview-heading">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 id="contact-preview-heading" className="text-sm font-semibold">{t("Náhled rozložení","Layout preview")}</h2>
      <div role="group" aria-label={t("Velikost náhledu","Preview size")} className="flex items-center rounded-md bg-muted p-0.5">
        <Button type="button" variant={!mobile?"secondary":"ghost"} size="xs" aria-pressed={!mobile} onClick={()=>setMobile(false)}>{t("Počítač","Desktop")}</Button>
        <Button type="button" variant={mobile?"secondary":"ghost"} size="xs" aria-pressed={mobile} onClick={()=>setMobile(true)}>{t("Mobil","Mobile")}</Button>
      </div>
    </div>
    {rows.length ? <div data-contact-preview={mobile ? "mobile" : "desktop"} className={`grid items-start gap-x-3 gap-y-4 ${mobile ? "grid-cols-1" : "grid-cols-2"}`}>
      {rows.map(row=><div key={row.name} data-preview-field={row.name} data-position={row.position ?? "full"} className={`min-w-0 ${mobile ? "" : row.position==="left" ? "col-start-1" : row.position==="right" ? "col-start-2" : "col-span-2"}`}>
        <p className="mb-1.5 break-words text-xs font-medium">{row.label || t("Bez popisku","Untitled field")}{row.required ? " *" : ""}</p>
        <div aria-hidden="true" className={`rounded-md border bg-background ${row.name==="zprava" ? "h-20" : "h-9"}`} />
      </div>)}
      <span className={`justify-self-start rounded-md bg-muted px-3 py-2 text-xs font-medium text-muted-foreground ${mobile?"":"col-span-2"}`}>{t("Odeslat","Send")}</span>
    </div> : <p className="text-sm text-muted-foreground">{t("Přidejte pole a uvidíte jeho umístění.","Add a field to see its placement.")}</p>}
  </section>;
}

const normalizedHref = (href?:string) => (href ?? "").replace(/\/$/,"");

function validHref(href: string) {
  if (/^\/(?!\/)[^\s\\]*$/.test(href)) return true;
  if (!/^https?:\/\/[^\s\\]+$/i.test(href)) return false;
  const url = URL.parse(href);
  return !!url && !url.username && !url.password;
}
