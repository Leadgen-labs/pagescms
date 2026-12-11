"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { FormProvider, useForm } from "react-hook-form";
import useSWR from "swr";
import { ArrowLeft, Eye, FileStack, MoreHorizontal, Pencil, Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useConfig } from "@/contexts/config-context";
import { useLanguage } from "@/contexts/language-context";
import { EditComponent as RichText } from "@/fields/core/rich-text/edit-component";
import { requireApiSuccess } from "@/lib/api-client";
import { getSchemaByName } from "@/lib/schema";
import { publicProjectPath } from "@/lib/project-url";
import { fetchArticleAppearance } from "@/lib/webs/article-appearance";
import type { Field } from "@/types/field";

type Block = { id: string; nazev: string; text: string; mista: string; aktivni: boolean; nadpis: string;
  popis: string; tlacitko: string; url: string; predH2: number; jazyk: string };
const emptyBlock = { id: "", nazev: "", text: "", mista: "", aktivni: false, nadpis: "",
  popis: "", tlacitko: "", url: "", predH2: 0, jazyk: "cs" };
type Data = { sha: string; contentObject: Block[] };
type Editing = { index: number; base: Data };
const baseTextField = { name:"text", type:"rich-text" };
const isUrl = (value: string) => {
  if (/^\/(?!\/)[^\s\\]*$/.test(value)) return true;
  try { const url = new URL(value);return ["https:","http:"].includes(url.protocol) && !url.username && !url.password; }
  catch { return false; }
};

export function ReusableBlockEditor({ name, path, textField }: { name: string; path: string; textField?: Field }) {
  const { config } = useConfig();
  const { t, language } = useLanguage();
  const banners = name === "bannery-clanku";
  const kind = t("Opakovatelné bloky","Reusable blocks");
  const project = config && `/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}`;
  const base = project && `/api${project}`;
  const tabs = [
    { name: "opakovatelne-bloky", label: t("Sdílený obsah", "Shared content") },
    { name: "bannery-clanku", label: t("Bannery v článcích", "Article banners") },
  ].filter(tab => {
    const schema = getSchemaByName(config?.object, tab.name);
    return schema?.type === "file" && schema.list && schema.format === "json";
  });
  const { data, error, mutate } = useSWR(base ? `${base}/entries/${encodeURIComponent(path)}?name=${encodeURIComponent(name)}` : null,
    async url => {
      const { data } = await requireApiSuccess<{ status:"success"; data:Data }>(await fetch(url, { cache: "no-store" }), t("Bloky se nepodařilo načíst.","Could not load blocks."));
      if (!data.sha || !Array.isArray(data.contentObject)) throw Error(t("Seznam bloků nemá správný formát.", "The block list has an invalid format."));
      return data;
    }, { revalidateOnFocus: false, revalidateOnReconnect: false });
  const form = useForm<Block>({ defaultValues: emptyBlock });
  const [editing, setEditing] = useState<Editing | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [problem, setProblem] = useState("");
  const [confirm, setConfirm] = useState<"leave" | "delete" | null>(null);
  const [richDirty, setRichDirty] = useState(false);
  const [preview, setPreview] = useState(false);
  const [sitePreview, setSitePreview] = useState<string | false | null>(null);
  const [query, setQuery] = useState("");
  const pendingRichText = useRef(new Map<string, () => void | Promise<void>>());
  const registerBeforeSubmitHook = useCallback((key: string, hook: () => void | Promise<void>) => {
    pendingRichText.current.set(key, hook);
    return () => { if (pendingRichText.current.get(key) === hook) pendingRichText.current.delete(key); };
  }, []);
  const values = form.watch();
  const hasBanner = Boolean(values.aktivni || values.nadpis || values.popis || values.tlacitko || values.url);
  const fieldForText = { ...baseTextField, ...textField, options: { ...textField?.options, format:"markdown" as const, switcher:false } };
  const dirty = form.formState.isDirty || richDirty;
  useEffect(() => {
    if (!preview || !config || banners || !values.text?.trim()) return;
    const controller = new AbortController();
    fetchArticleAppearance(config,values.jazyk || "cs",controller.signal,{title:t("Náhled bloku","Block preview"),description:"",body:values.text},"block")
      .then(html=>{if(!controller.signal.aborted)setSitePreview(html ?? false);})
      .catch(()=>{if(!controller.signal.aborted)setSitePreview(false);});
    return () => controller.abort();
  }, [preview,config,banners,values.jazyk,values.text,t]);
  useEffect(() => {
    if (!editing || !dirty) return;
    const prevent = (event: BeforeUnloadEvent) => { event.preventDefault();event.returnValue = ""; };
    const protectLinks = (event: MouseEvent) => {
      const link = (event.target instanceof Element ? event.target.closest("a[href]") : null) as HTMLAnchorElement | null;
      if (!link || link.target === "_blank" || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || link.href === location.href) return;
      if (!window.confirm(t("Zahodit neuložené změny bloku?", "Discard unsaved block changes?"))) { event.preventDefault();event.stopPropagation(); }
    };
    window.addEventListener("beforeunload", prevent);
    document.addEventListener("click", protectLinks, true);
    return () => { window.removeEventListener("beforeunload", prevent);document.removeEventListener("click", protectLinks, true); };
  }, [dirty, editing, t]);
  function open(index: number) {
    if (!data) return;
    form.reset(index < 0 ? { ...emptyBlock, id: `blok-${crypto.randomUUID()}` } : { ...emptyBlock, ...data.contentObject[index] });
    setEditing({ index, base:data });setProblem("");setNotice("");setConfirm(null);setRichDirty(false);setPreview(false);
  }
  function close() { setEditing(null);setConfirm(null);setProblem(""); }
  async function togglePreview() {
    if (!preview) for (const beforeSave of pendingRichText.current.values()) await beforeSave();
    setSitePreview(null);
    setPreview(value=>!value);
  }
  async function save(remove = false) {
    if (!editing || busy || !base) return;
    setBusy(true);setProblem("");setNotice("");
    try {
      if (!remove) for (const beforeSave of pendingRichText.current.values()) await beforeSave();
      const next = form.getValues();
      if (!remove && (!next.nazev.trim() || !next.jazyk.trim() || !Number.isInteger(next.predH2) || next.predH2 < 0)) {
        throw Error(t("Vyplňte název, jazyk a celé nezáporné číslo pro pozici.", "Enter a name, language and non-negative whole number for placement."));
      }
      if (!remove && (next.aktivni || next.url) && !isUrl(next.url.trim())) {
        throw Error(t("Zadejte platnou adresu tlačítka.", "Enter a valid button URL."));
      }
      const rows = [...editing.base.contentObject];
      const index = editing.index < 0 ? rows.length : editing.index;
      if (remove) rows.splice(index, 1);
      else rows[index] = next;
      const response = await fetch(`${base}/files/${encodeURIComponent(path)}`, { method:"POST", headers:{ "content-type":"application/json" },
        body:JSON.stringify({ type:"content", name, sha:editing.base.sha, content:rows, onConflict:"error" }) });
      const result = await requireApiSuccess<{ status:"success"; data:{ sha: string } }>(response, t("Blok se nepodařilo uložit.","Could not save this block."));
      const updated = { sha:result.data.sha, contentObject:rows };
      await mutate(updated, { revalidate:false });
      if (remove) close();
      else { form.reset(next);setEditing({ index, base:updated }); }
      setConfirm(null);setRichDirty(false);setNotice(t("Uloženo","Saved"));
    } catch (issue) { setProblem(issue instanceof Error ? issue.message : String(issue)); }
    finally { setBusy(false); }
  }

  const matches = data?.contentObject.map((block, index) => ({ block, index })).filter(({ block }) =>
    [block.nazev, block.nadpis, block.id, block.mista].some(value => value?.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))) ?? [];
  if (!editing) return <section className="space-y-4">
    <div className="cms-title-row"><h1 className="cms-page-heading"><FileStack aria-hidden />{kind}</h1>
      <Button type="button" disabled={!data} onClick={() => open(-1)}><Plus aria-hidden />{banners ? t("Nový banner","New banner") : t("Nový blok","New block")}</Button>
    </div>
    {project && tabs.length > 1 && <nav className="cms-tabs" aria-label={kind}>
      {tabs.map(tab => <Link key={tab.name} href={publicProjectPath(`${project}/file/${tab.name}`)}
        aria-current={tab.name === name ? "page" : undefined}>{tab.label}</Link>)}
    </nav>}
    {!!data?.contentObject.length && <div className="relative max-w-sm">
      <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
      <Input type="search" className="ps-9" aria-label={t("Hledat bloky","Search blocks")}
        placeholder={t("Hledat bloky","Search blocks")} value={query} onChange={event => setQuery(event.target.value)} />
    </div>}
    {notice && <p role="status" className="text-sm text-muted-foreground">{notice}</p>}
    {error ? <p role="alert" className="text-sm text-destructive">{error.message}</p> : !data
      ? <p role="status" className="text-sm text-muted-foreground">{t("Načítání…","Loading…")}</p> : data.contentObject.length
        ? <div className="cms-table">
          <table className="w-full table-fixed text-left text-sm">
            <thead><tr>
              <th scope="col" className="px-3">{t("Název a ID", "Name and ID")}</th>
              <th scope="col" className="w-20 px-3 sm:w-[18%]">{t("Jazyk", "Language")}</th>
              <th scope="col" className="hidden px-3 sm:table-cell sm:w-[30%]">{t("Umístění", "Placement")}</th>
            </tr></thead>
            <tbody className="divide-y">{matches.map(({ block, index }) => {
              const places = (block.mista ?? "").split(/\r?\n/).map(place => place.trim()).filter(Boolean);
              const placement = !block.aktivni ? (banners ? t("Vypnutý", "Disabled") : t("Ručně", "Manual"))
                : block.predH2 > 0 ? t(`Před ${block.predH2}. H2`, `Before H2 #${block.predH2}`)
                : t("Aktivní · ručně", "Active · manual");
              return <tr key={`${block.id}-${index}`} className="hover:bg-muted/40">
                <td className="space-y-0.5 px-3 py-3">
                  <button type="button" className="block text-left font-semibold wrap-anywhere hover:underline" onClick={() => open(index)}>
                    {block.nazev || block.nadpis || block.id}
                  </button>
                  {block.id!==block.nazev&&<code className="block text-xs wrap-anywhere text-muted-foreground">{block.id}</code>}
                  {!banners&&!block.text?.trim()&&<p className="text-xs text-muted-foreground">{t("Bez vlastního textu", "No custom text")}</p>}
                  <p className="text-xs break-all text-muted-foreground sm:hidden">{places[0] ?? placement}{places.length>1?` +${places.length-1}`:""}</p>
                </td>
                <td className="px-3 align-middle uppercase">{block.jazyk || "—"}</td>
                <td className="hidden px-3 sm:table-cell">{places.length>0
                  ? <div className="break-all text-xs text-muted-foreground">{places[0]}{places.length>1?` +${places.length-1}`:""}</div>
                  : <span className="rounded-full bg-muted px-2 py-1 text-xs">{placement}</span>}</td>
              </tr>;
            })}</tbody>
          </table>
          {!matches.length&&<p className="p-6 text-center text-sm text-muted-foreground">{t("Hledání neodpovídá žádný blok.","No blocks match the search.")}</p>}
          <div className="cms-table-footer border-t text-muted-foreground">{query.trim()?`${matches.length} / ${data.contentObject.length}`:data.contentObject.length} {language === "cs"
            ? data.contentObject.length === 1 ? "položka" : data.contentObject.length < 5 ? "položky" : "položek"
            : data.contentObject.length === 1 ? "item" : "items"}</div>
        </div> : <div className="rounded-lg border border-dashed px-5 py-9 text-center">
          <h2 className="font-semibold">{banners?t("Zatím žádné bannery","No banners yet"):t("Zatím žádné bloky v CMS","No CMS blocks yet")}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{banners?t("Banner můžete vložit do více článků.","You can reuse a banner across articles."):t("Vytvořte blok, který chcete použít ve více článcích nebo stránkách.","Create a block to reuse across articles or pages.")}</p>
        </div>}
  </section>;

  return <section className="mx-auto max-w-5xl space-y-4">
    <FormProvider {...form}>
      <form className="space-y-4" onSubmit={event => { event.preventDefault();void save(); }}>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" size="icon-sm" variant="ghost" aria-label={t("Zpět na seznam","Back to list")}
            disabled={busy} onClick={() => dirty ? setConfirm("leave") : close()}><ArrowLeft aria-hidden="true" /></Button>
          <h1 className="cms-page-heading min-w-0 flex-1 wrap-anywhere">{values.nazev || (banners ? t("Nový banner","New banner") : t("Nový blok","New block"))}</h1>
          <Button type="button" variant="outline" disabled={busy} onClick={() => void togglePreview().catch(problem=>setProblem(String(problem)))}>
            {preview ? <Pencil aria-hidden="true" /> : <Eye aria-hidden="true" />}{preview?t("Upravit blok","Edit block"):t("Náhled bloku","Preview block")}
          </Button>
          {editing.index >= 0 && <details className="group relative">
            <summary aria-label={t("Další akce","More actions")} className="flex size-9 cursor-pointer list-none items-center justify-center rounded-md hover:bg-muted"><MoreHorizontal aria-hidden="true" className="size-4" /></summary>
            <div className="absolute end-0 top-full z-30 min-w-max rounded-md border bg-popover p-1 shadow-sm">
              <Button type="button" size="sm" variant="ghost" onClick={event=>{event.currentTarget.closest("details")!.open=false;setConfirm("delete");}}>{t("Odebrat blok","Remove block")}</Button>
            </div>
          </details>}
          <Button type="submit" disabled={busy || !dirty}>{t("Uložit","Save")}</Button>
        </div>
        {confirm && <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border p-3 text-sm">
          <span className="flex-1">{confirm === "leave" ? t("Zahodit neuložené změny?","Discard unsaved changes?") : t("Odebrat položku? Odkazy na tento blok přestanou fungovat.","Remove this item? References to this block will stop working.")}</span>
          <Button type="button" size="sm" variant="outline" onClick={() => setConfirm(null)}>{t("Zrušit","Cancel")}</Button>
          <Button type="button" size="sm" variant="destructive" disabled={busy} onClick={() => confirm === "leave" ? close() : void save(true)}>
            {confirm === "leave" ? t("Zahodit","Discard") : t("Odebrat","Remove")}</Button>
        </div>}
        {notice && <p role="status" className="text-sm text-muted-foreground">{notice}</p>}
        {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
        {preview && (sitePreview ? <iframe className="h-[62vh] min-h-96 w-full rounded-xl border bg-background" srcDoc={sitePreview} sandbox="" referrerPolicy="no-referrer" title={t("Blok ve vzhledu webu","Block in website template")} /> : <section className="min-h-[55vh] rounded-xl border bg-background px-4 py-10 sm:px-8">
          <div className="mx-auto max-w-3xl space-y-4" aria-label={t("Samostatný náhled obsahu bloku","Standalone block content preview")}>
            {!banners && values.text?.trim() && <p role="status" className="text-xs text-muted-foreground">{sitePreview===false ? t("Šablona webu není dostupná. Zobrazuje se obsah bloku.","Website template unavailable. Showing block content.") : t("Načítá se vzhled webu…","Loading website template…")}</p>}
            {values.text?.trim() ? <div className="[&_.tiptap]:min-h-0 [&_.tiptap]:border-0 [&_.tiptap]:bg-transparent [&_.tiptap]:p-0 [&_.tiptap]:shadow-none">
              <RichText name="preview" field={{...fieldForText,readonly:true}} value={values.text} onChange={()=>{}} />
            </div> : !hasBanner && <p className="text-sm text-muted-foreground">{t("Blok zatím nemá obsah.","The block is empty.")}</p>}
            {hasBanner && (banners || !values.text?.trim()) && <div className="space-y-2 rounded-lg border p-4">
              {values.nadpis && <h2 className="text-lg font-semibold wrap-anywhere">{values.nadpis}</h2>}
              {values.popis && <p className="wrap-anywhere">{values.popis}</p>}
              {values.tlacitko && <span className="inline-block rounded bg-primary px-2 py-1 text-sm text-primary-foreground">{values.tlacitko}</span>}
            </div>}
          </div>
        </section>)}
        <fieldset disabled={busy} className={preview ? "hidden" : "grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]"}>
          <div className="cms-panel space-y-4 p-4">
            <label className="grid gap-1 text-sm font-medium">{t("Interní název","Internal name")}<Input {...form.register("nazev")} /></label>
            {(!banners || values.text) && <div className="min-w-0 space-y-2">
              <h2 className="text-sm font-medium">{t("Obsah bloku","Block content")}</h2>
              <RichText key={values.id} name="text" field={{ ...fieldForText, readonly: busy || textField?.readonly }} value={values.text} articleToolbar
                onChangeRegistered={() => setRichDirty(true)}
                registerBeforeSubmitHook={registerBeforeSubmitHook}
                onChange={value => form.setValue("text",value,{shouldDirty:true})} />
            </div>}
            {(banners || hasBanner) && <details open={banners || undefined} className="space-y-3 border-t pt-4">
              <summary className="cursor-pointer text-sm font-medium">{t("Nastavení banneru","Banner settings")}</summary>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" {...form.register("aktivni")} />{t("Aktivní", "Active")}</label>
              <label className="grid gap-1 text-sm">{t("Titulek","Title")}<Input {...form.register("nadpis")} /></label>
              <label className="grid gap-1 text-sm">{t("Popis","Description")}<Textarea rows={2} {...form.register("popis")} /></label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="grid gap-1 text-sm">{t("Text tlačítka","Button label")}<Input {...form.register("tlacitko")} /></label>
                <label className="grid gap-1 text-sm">{t("Adresa tlačítka","Button URL")}<Input {...form.register("url")} /></label>
              </div>
            </details>}
          </div>
          <aside className="min-w-0 space-y-4">
            {(banners || values.nadpis || values.popis) && <div className="space-y-2 rounded-xl border bg-card p-4">
              <h2 className="text-sm font-medium">{t("Náhled banneru","Banner preview")}</h2>
              <div className="space-y-2 rounded-lg bg-muted p-3">
                {values.nadpis && <p className="font-semibold wrap-anywhere">{values.nadpis}</p>}
                {values.popis && <p className="text-sm wrap-anywhere">{values.popis}</p>}
                {values.tlacitko && <span className="inline-block rounded bg-primary px-2 py-1 text-sm text-primary-foreground">{values.tlacitko}</span>}
              </div>
            </div>}
            <div className="space-y-3 rounded-xl border bg-card p-4">
              <label className="grid gap-1 text-sm">{t("Jazyk","Language")}<Input {...form.register("jazyk")} /></label>
              {(banners || hasBanner) && <label className="grid gap-1 text-sm">{t("Vložit před nadpis H2","Insert before heading H2")}<Input type="number" min={0} {...form.register("predH2",{valueAsNumber:true})} />
                <span className="text-xs text-muted-foreground">{t("0 znamená pouze ruční vložení.","0 means manual placement only.")}</span>
              </label>}
              <label className="grid gap-1 text-sm">{t("Poznámka","Note")}<Textarea rows={2} {...form.register("mista")} /></label>
              <code className="block wrap-anywhere text-xs">{`[[webs-block:${values.id}]]`}</code>
            </div>
          </aside>
        </fieldset>
      </form>
    </FormProvider>
  </section>;
}
