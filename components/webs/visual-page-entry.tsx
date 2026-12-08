"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { Editor } from "@tiptap/core";
import { ArrowDown, ArrowUp, Bold, Italic, Link2, Monitor, Redo2, Smartphone, Trash2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { MediaDialog } from "@/components/media/media-dialog";
import { useConfig } from "@/contexts/config-context";
import { useLanguage } from "@/contexts/language-context";
import { VisualPageCanvas } from "./visual-page-canvas";
import { blockFields, createBlock, editableFields, hasContent, insertable, serialize, textValue, types, updateTextValue, type Block, type Insertable, type PageDocument } from "./visual-page-model";

type Proposal = { state: string; reviewUrl?: string; feedback?: string };
type Draft = { id: string; version: number; document: PageDocument; stale: boolean; conflicts: string[]; state: "draft" | "submitting" | "submitted" };
type Data = { enabled: true; baseSha: string; current: PageDocument; html: string | null; draft: Draft | null; proposal: Proposal | null };
type History = { past: PageDocument[]; next: PageDocument[]; group: string; time: number };

const states: Record<string, [string, string]> = {
  building: ["Sestavuje se finální náhled", "Building the final preview"],
  failed: ["Přípravu náhledu nebo schválení je potřeba zopakovat", "Retry preparing the preview or approval"],
  review: ["Čeká na schválení", "Awaiting approval"],
  deploying: ["Nasazuje se", "Deploying"],
  live: ["Na webu", "Live"],
  closed: ["Návrh byl uzavřen", "Proposal closed"],
  superseded: ["Návrh má novější verzi", "A newer proposal version exists"],
  feedback: ["K návrhu přišla připomínka", "Feedback received"],
  unknown: ["Stav návrhu se nepodařilo ověřit", "Could not verify the proposal status"],
};
const emptyHistory = (): History => ({ past: [], next: [], group: "", time: 0 });

export function VisualPageEntry({ endpoint, path, title, fallback }: {
  endpoint: string;
  path: string;
  title?: string;
  fallback: ReactNode;
}) {
  const { t } = useLanguage();
  const { config } = useConfig();
  const [data, setData] = useState<Data | false | null>(null);
  const [document, setDocument] = useState<PageDocument>();
  const current = useRef<PageDocument | undefined>(undefined);
  const history = useRef(emptyHistory());
  const editors = useRef(new Map<string, Editor>());
  const pendingPhotos = useRef(new Set<string>());
  const [images, setImages] = useState<Record<string, string>>({});
  const [resetKey, setResetKey] = useState(0);
  const [mode, setMode] = useState<"visual" | "form">("visual");
  const [mobile, setMobile] = useState(false);
  const [selected, setSelected] = useState("");
  const [insertAfter, setInsertAfter] = useState<string | null | undefined>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [problem, setProblem] = useState("");
  const [link, setLink] = useState<string | null>(null);
  const [localConflict, setLocalConflict] = useState(false);
  const firstInsertAction = useRef<HTMLDivElement>(null);

  const request = useCallback(async (command: Record<string, unknown>, signal?: AbortSignal) => {
    const response = await fetch(endpoint, { method: "POST", cache: "no-store",
      headers: { "content-type": "application/json" }, body: JSON.stringify({ path, command }), signal });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || result.message || String(response.status));
    return result;
  }, [endpoint, path]);

  const refresh = useCallback(async (signal?: AbortSignal, edits?: { document: PageDocument; baseline: PageDocument }) => {
    const result: Data | { enabled: false } = await request({ op: "load" }, signal);
    if (signal?.aborted) return;
    if (!result.enabled) { setData(false); return; }
    const saved = result.draft?.document ?? result.current;
    const remoteChanged = Boolean(edits && serialize(saved) !== serialize(edits.baseline) && serialize(saved) !== serialize(edits.document));
    const document = edits?.document ?? saved;
    if (current.current && serialize(current.current) !== serialize(document)) history.current = emptyHistory();
    current.current = document;
    setDocument(document);
    setResetKey(value => value + 1);
    setData(result);
    setSelected(id => document.blocks.some(block => block.id === id) ? id : document.blocks[0]?.id ?? "");
    setLocalConflict(remoteChanged);
    if (!result.html) setMode("form");
  }, [request]);

  useEffect(() => {
    const controller = new AbortController();
    refresh(controller.signal).catch(error => { if (!controller.signal.aborted) setProblem(error.message); });
    return () => controller.abort();
  }, [refresh]);

  useEffect(() => { if (window.matchMedia("(max-width: 700px)").matches) setMobile(true); }, []);
  useEffect(() => {
    for (const block of document?.blocks ?? []) {
      if (block.type !== "photo" || !block.image || pendingPhotos.current.has(block.image.digest)) continue;
      const image = block.image;
      pendingPhotos.current.add(image.digest);
      request({ op: "photo", source: image.source, expected: image })
        .then(result => setImages(previous => ({ ...previous, [image.digest]: result.preview })))
        .catch(() => { /* The canvas can still load an image that is already on the published site. */ });
    }
  }, [document, request]);

  const draft = data ? data.draft : null;
  const proposal = data ? data.proposal : null;
  const baseline = data ? draft?.document ?? data.current : undefined;
  const dirty = Boolean(document && serialize(document) !== serialize(baseline));
  const locked = Boolean(draft && draft.state !== "draft");
  const stale = Boolean(draft?.stale || localConflict);
  const active = document?.blocks.find(block => block.id === selected);

  useEffect(() => {
    if (!dirty) return;
    const guard = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [dirty]);

  function change(update: (document: PageDocument) => PageDocument, group = "") {
    if (!current.current || locked || busy) return;
    const next = update(current.current);
    if (serialize(next) === serialize(current.current)) return;
    const h = history.current;
    const now = Date.now();
    if (!group || group !== h.group || now - h.time > 700) h.past = [...h.past.slice(-59), current.current];
    Object.assign(h, { next: [], group, time: now });
    current.current = next;
    setDocument(next);
    setMessage("");
  }

  function editBlock(id: string, patch: Partial<Block>, group = "") {
    change(page => ({ ...page, blocks: page.blocks.map(block => block.id === id ? { ...block, ...patch } as Block : block) }), group);
  }

  function editText(id: string, key: string, value: string) {
    change(page => ({ ...page, blocks: page.blocks.map(block => block.id === id ? updateTextValue(block, key, value) : block) }), id + ":" + key);
  }

  function undo(redo: boolean) {
    if (!current.current || locked || busy) return;
    const h = history.current;
    const next = (redo ? h.next : h.past).pop();
    if (!next) return;
    (redo ? h.past : h.next).push(current.current);
    h.group = "";
    current.current = next;
    setDocument(next);
    setResetKey(key => key + 1);
    setMessage("");
    setSelected(id => next.blocks.some(block => block.id === id) ? id : next.blocks[0].id);
  }

  function move(id: string, after: string | null) {
    if (id === after) return;
    change(page => {
      const block = page.blocks.find(item => item.id === id);
      if (!block) return page;
      const blocks = page.blocks.filter(item => item.id !== id);
      blocks.splice(after === null ? 0 : blocks.findIndex(item => item.id === after) + 1, 0, block);
      return { ...page, blocks };
    });
  }

  function insert(type: Insertable) {
    const block = createBlock(type);
    const after = insertAfter ?? null;
    change(page => {
      if (page.blocks.length >= 36 || (type === "photo" && page.blocks.filter(item => item.type === "photo").length >= 8)) return page;
      const blocks = [...page.blocks];
      blocks.splice(after === null ? 0 : blocks.findIndex(item => item.id === after) + 1, 0, block);
      return { ...page, blocks };
    });
    setSelected(block.id);
    setInsertAfter(undefined);
  }

  async function action(run: () => Promise<void>) {
    setBusy(true);
    setProblem("");
    setMessage("");
    try { await run(); } catch (error) {
      setProblem(error instanceof Error ? error.message : t("Operaci se nepodařilo dokončit.", "Could not complete the action."));
    } finally { setBusy(false); }
  }

  async function save() {
    if (!data || !current.current) throw new Error(t("Editor teď není dostupný.", "The editor is unavailable."));
    const document = current.current;
    const result = await request({ op: "save", baseSha: data.baseSha, version: draft?.version ?? 0,
      draftId: draft?.id, document, rebase: stale });
    const saved = { id: result.id as string, version: result.version as number };
    setData({ ...data, draft: { ...saved, document, stale: false, conflicts: [], state: "draft" } });
    setLocalConflict(false);
    setMessage(t("Koncept uložený", "Draft saved"));
    return saved;
  }

  function fieldControl(block: Block, field: typeof blockFields.intro[number]) {
    const options = { id: "visual-" + block.id + "-" + field.key, value: textValue(block, field.key), maxLength: field.max,
      disabled: busy || locked, onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        editText(block.id, field.key, event.target.value);
      } };
    return <div key={field.key} className="space-y-2"><Label htmlFor={options.id}>{t(field.cs, field.en)}</Label>
      {field.multiline ? <Textarea {...options} rows={3} /> : <Input {...options} />}</div>;
  }

  function choosePhoto(block: Block) {
    if (block.type !== "photo" || !config?.object.media.length) return null;
    return <MediaDialog maxSelected={1} extensions={["jpg", "jpeg", "png", "webp"]} onSubmit={async selection => {
      const source = selection[0]?.replace(/^\/+/, "");
      if (!source) return;
      await action(async () => {
        const { photo, preview } = await request({ op: "photo", source });
        pendingPhotos.current.add(photo.digest);
        setImages(previous => ({ ...previous, [photo.digest]: preview }));
        const page = current.current;
        if (page) change(doc => ({ ...doc, blocks: doc.blocks.map(item => item.id === block.id ? { ...block, image: photo } : item) }));
      });
    }}>
      <Button size="sm" variant="outline" disabled={busy || locked}>{t("Vybrat fotku", "Choose photo")}</Button>
    </MediaDialog>;
  }

  if (data === false) return fallback;
  if (!data || !document) return <div className="space-y-3 p-6">
    <p role={problem ? "alert" : "status"}>{problem || t("Načítá se editor stránky…", "Loading the page editor…")}</p>
    {problem && <Button variant="outline" onClick={() => action(() => refresh())}>{t("Zkusit znovu", "Try again")}</Button>}
  </div>;

  const changed = serialize(document) !== serialize(data.current);
  const status = proposal ? t(...(states[proposal.state] ?? states.unknown))
    : draft?.state === "submitting" ? t("Odesílá se návrh", "Submitting the proposal") : draft ? t("Koncept uložený", "Draft saved") : "";
  const index = document.blocks.findIndex(block => block.id === selected);
  const activeEditor = active && editors.current.get(active.id);
  const formatted = (kind: "bold" | "italic") => {
    const editor = active && editors.current.get(active.id);
    if (kind === "bold") editor?.chain().focus().toggleBold().run();
    else editor?.chain().focus().toggleItalic().run();
  };
  return <section className="mx-auto max-w-[100rem] space-y-4 p-4 sm:p-6">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold">{title || t("Úvodní stránka", "Homepage")}</h1>
        <p className="text-sm text-muted-foreground">{t("Čeština", "Czech")}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {!locked && <>
          <Button variant="outline" disabled={busy || (!dirty && !stale)}
            onClick={() => action(async () => { await save(); })}>
            {stale ? t("Uložit vůči aktuální verzi", "Save against the latest version") : t("Uložit koncept", "Save draft")}
          </Button>
          <Button disabled={busy || !changed || stale || !hasContent(document)} onClick={() => action(async () => {
            const saved = dirty || !draft ? await save() : draft;
            await request({ op: "submit", version: saved.version, draftId: saved.id });
            await refresh();
          })}>{t("Odeslat ke schválení", "Submit for approval")}</Button>
        </>}
        {locked && <Button variant="outline" disabled={busy} onClick={() => action(() => refresh())}>{t("Obnovit stav", "Refresh status")}</Button>}
        {draft && (draft.state === "submitting" || proposal?.state === "failed") && <Button disabled={busy} onClick={() => action(async () => {
          await request({ op: "retry", version: draft.version, draftId: draft.id }); await refresh();
        })}>{t("Zopakovat odeslání", "Retry submission")}</Button>}
        {draft && proposal && ["live", "closed", "superseded", "feedback"].includes(proposal.state) && <Button disabled={busy} onClick={() => action(async () => {
          await request({ op: proposal.state === "feedback" ? "revise" : "new", version: draft.version, draftId: draft.id }); await refresh();
        })}>{proposal.state === "feedback" ? t("Vrátit do konceptu", "Return to draft") : t("Nová úprava", "Start a new edit")}</Button>}
        {proposal?.reviewUrl && <Button asChild><a href={proposal.reviewUrl} target="_blank" rel="noreferrer">{t("Otevřít schválení", "Open approval")}</a></Button>}
      </div>
    </div>
    <p role="status" className="text-sm text-muted-foreground">{busy ? t("Pracuji…", "Working…") :
      dirty ? t("Neuložené změny", "Unsaved changes") : locked ? status : message || status}</p>
    {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
    {problem && !locked && <Button variant="outline" size="sm" disabled={busy}
      onClick={() => action(() => refresh(undefined, dirty && baseline ? { document, baseline } : undefined))}>{t("Obnovit editor", "Reload the editor")}</Button>}
    {proposal?.feedback && <p className="rounded-md border p-3 text-sm">{proposal.feedback}</p>}
    {stale && !locked && <details className="rounded-md border p-3 text-sm" open>
      <summary>{t("Stránku mezitím někdo upravil. Porovnejte aktuální bloky se svým konceptem.", "Someone edited this page. Compare the latest blocks with your draft.")}</summary>
      <ol className="mt-2 list-decimal space-y-1 pl-5">
        {(localConflict ? baseline ?? data.current : data.current).blocks.map(block => <li key={block.id}>
          {t(...types[block.type])} · {editableFields(block).map(field => textValue(block, field.key)).filter(Boolean).join(" · ")}
        </li>)}
      </ol>
    </details>}
    <div className="flex flex-wrap items-center gap-2 border-b pb-3">
      <Button size="sm" variant={mode === "visual" ? "secondary" : "ghost"} disabled={!data.html} aria-pressed={mode === "visual"}
        onClick={() => setMode("visual")}>{t("Vizuálně", "Visual")}</Button>
      <Button size="sm" variant={mode === "form" ? "secondary" : "ghost"} aria-pressed={mode === "form"}
        onClick={() => setMode("form")}>{t("Formulář", "Form")}</Button>
      <Button variant="ghost" size="icon" disabled={busy || locked || !history.current.past.length} onClick={() => undo(false)} aria-label={t("Zpět", "Undo")}><Undo2 /></Button>
      <Button variant="ghost" size="icon" disabled={busy || locked || !history.current.next.length} onClick={() => undo(true)} aria-label={t("Znovu", "Redo")}><Redo2 /></Button>
      {mode === "visual" && <div className="ml-auto flex gap-1">
        <Button size="icon" variant={!mobile ? "secondary" : "ghost"} aria-pressed={!mobile} aria-label="Desktop" onClick={() => setMobile(false)}><Monitor /></Button>
        <Button size="icon" variant={mobile ? "secondary" : "ghost"} aria-pressed={mobile} aria-label={t("Mobil", "Mobile")} onClick={() => setMobile(true)}><Smartphone /></Button>
      </div>}
    </div>
    {insertAfter !== undefined && !locked && <div ref={firstInsertAction} className="flex flex-wrap items-center gap-2 rounded-md border p-2" role="group" aria-label={t("Vložit blok", "Insert block")}>
      {insertable.map(type => <Button key={type} size="sm" variant="outline"
        disabled={document.blocks.length >= 36 || type === "photo" && document.blocks.filter(block => block.type === "photo").length >= 8}
        onClick={() => insert(type)}>{t(...types[type])}</Button>)}
      <Button size="sm" variant="ghost" onClick={() => setInsertAfter(undefined)}>{t("Zrušit", "Cancel")}</Button>
    </div>}
    {active && <div className="flex flex-wrap items-center gap-2 rounded-md border p-2" role="group" aria-label={t("Nástroje bloku", "Block tools")}>
      <span className="px-2 text-sm font-medium">{t(...types[active.type])}</span>
      <Button size="icon" variant="ghost" aria-label={t("Posunout nahoru", "Move up")} disabled={busy || locked || index <= 0}
        onClick={() => move(active.id, index > 1 ? document.blocks[index - 2].id : null)}><ArrowUp /></Button>
      <Button size="icon" variant="ghost" aria-label={t("Posunout dolů", "Move down")} disabled={busy || locked || index >= document.blocks.length - 1}
        onClick={() => move(active.id, document.blocks[index + 1].id)}><ArrowDown /></Button>
      {active.type !== "intro" && active.type !== "menu" && <Button size="icon" variant="ghost" aria-label={t("Smazat blok", "Remove block")} disabled={busy || locked}
        onClick={() => { change(page => ({ ...page, blocks: page.blocks.filter(block => block.id !== active.id) })); setSelected(document.blocks[Math.max(0, index - 1)].id); }}><Trash2 /></Button>}
      {active.type === "text" && mode === "visual" && <>
        <Button size="icon" variant="ghost" aria-label={t("Tučně", "Bold")} onMouseDown={event => event.preventDefault()} disabled={busy || locked}
          onClick={() => formatted("bold")}><Bold /></Button>
        <Button size="icon" variant="ghost" aria-label={t("Kurzíva", "Italic")} onMouseDown={event => event.preventDefault()} disabled={busy || locked}
          onClick={() => formatted("italic")}><Italic /></Button>
        <Button size="icon" variant="ghost" aria-label={t("Odkaz", "Link")} onMouseDown={event => event.preventDefault()} disabled={busy || locked}
          onClick={() => setLink(activeEditor?.getAttributes("link").href ?? "")}><Link2 /></Button>
      </>}
      {active.type === "photo" && mode === "visual" && <>{choosePhoto(active)}{fieldControl(active, blockFields.photo[1])}</>}
      {active.type === "cta" && mode === "visual" && fieldControl(active, blockFields.cta[3])}
      {link !== null && active.type === "text" && <div className="flex w-full flex-wrap items-end gap-2">
        <div><Label htmlFor="visual-link">{t("Adresa odkazu", "Link address")}</Label><Input autoFocus id="visual-link" value={link} maxLength={500} onChange={event => setLink(event.target.value)} /></div>
        <Button size="sm" onClick={() => {
          const value = link.trim();
          if (value && !/^(?:https?:\/\/|mailto:|tel:|\/(?!\/)|#)/i.test(value)) { setProblem(t("Zadejte platnou adresu odkazu.", "Enter a valid link address.")); return; }
          const chain = activeEditor?.chain().focus().extendMarkRange("link");
          if (value) chain?.setLink({ href: value }).run();
          else chain?.unsetLink().run();
          setLink(null);
        }}>{t("Použít", "Apply")}</Button>
        <Button size="sm" variant="ghost" onClick={() => setLink(null)}>{t("Zrušit", "Cancel")}</Button>
      </div>}
    </div>}
    {mode === "visual" && data.html ? <VisualPageCanvas html={data.html} document={document} resetKey={resetKey} images={images} selected={selected}
      mobile={mobile} disabled={busy || locked} onSelect={id => { if (id !== selected) setLink(null); setSelected(id); }}
      onText={editText}
      onRich={(id, body) => editBlock(id, { body }, id + ":body")}
      onInsert={after => { setInsertAfter(after); requestAnimationFrame(() => firstInsertAction.current?.querySelector("button")?.focus()); }}
      onDrop={move} onUndo={undo}
      onEditor={(id, editor) => { if (editor) editors.current.set(id, editor); else editors.current.delete(id); }} />
      : <div className="space-y-5">
        {!data.html && <p className="text-sm text-muted-foreground">{t("Vizuální náhled čeká na dostupnou sestavenou verzi stránky.", "The visual preview needs a matching page build.")}</p>}
        {document.blocks.map(block => <fieldset key={block.id} className="max-w-2xl space-y-3 rounded-md border p-4" onFocus={() => setSelected(block.id)}>
          <legend className="px-1 text-sm font-medium">{t(...types[block.type])}</legend>
          {editableFields(block).map(field => fieldControl(block, field))}
          {block.type === "photo" && choosePhoto(block)}
        </fieldset>)}
      </div>}
  </section>;
}
