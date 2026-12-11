"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { Editor } from "@tiptap/core";
import { ArrowDown, ArrowUp, ArrowUpRight, Bold, Columns2, Copy, Heading, Image, Italic, Link2, ListTree, MessageSquare, Monitor, PanelTop, Pilcrow, Plus, Redo2, Smartphone, Trash2, Undo2 } from "lucide-react";
import useSWR from "swr";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { MediaDialog } from "@/components/media/media-dialog";
import { useConfig } from "@/contexts/config-context";
import { useLanguage } from "@/contexts/language-context";
import { VisualPageCanvas } from "./visual-page-canvas";
import { allBlocks, blockFields, blockSlot, changeSlot, createBlock, editableFields, hasContent, hasSlot, isRichBlock, serialize, slotBlocks, textValue, types, updateTextValue, type Block, type Insertable, type PageDocument, type VisualSlot } from "./visual-page-model";
import { columnCount, reshapeColumns, type ColumnLayout } from "@/components/ui/editor/article-columns";
import { columnChoices } from "@/components/ui/editor/article-blocks";
import { blockPickerCss } from "@/components/ui/editor/block-picker";
import { BlockOutline, type OutlineItem, type OutlineSide } from "@/components/ui/editor/block-outline";
import { openVisualInserter } from "./visual-page-inserter";
import { VisualRichField } from "./visual-rich-field";
import { openAnnotations, staticPageUrl, websiteUrl, type SiteNavigation } from "@/lib/webs/site-navigation";
import { publicProjectPath } from "@/lib/project-url";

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
  const router = useRouter();
  const projectBase = config && `/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}`;
  const { data: navigation } = useSWR(projectBase ? `/api${projectBase}/webs-overview?view=navigation` : null, async url => {
    const response = await fetch(url, { method: "POST", cache: "no-store" });
    if (!response.ok) return null;
    const data = await response.json() as SiteNavigation;
    return data && Array.isArray(data.routes) && typeof data.defaultLocale === "string" ? data : null;
  }, { revalidateOnFocus: false });
  const publicSite = websiteUrl(navigation?.url);
  const activePageUrl = staticPageUrl(navigation ?? undefined, path);
  const contentPages = ((config?.object.content ?? []) as Array<{ type: string; name: string; path?: string; label?: string }>).filter(item =>
    item.type === "file" && staticPageUrl(navigation ?? undefined, item.path));
  const [data, setData] = useState<Data | false | null>(null);
  const [document, setDocument] = useState<PageDocument>();
  const current = useRef<PageDocument | undefined>(undefined);
  const history = useRef(emptyHistory());
  const editors = useRef(new Map<string, Editor>());
  const pendingPhotos = useRef(new Set<string>());
  const [images, setImages] = useState<Record<string, string>>({});
  const [resetKey, setResetKey] = useState(0);
  const [mode, setMode] = useState<"visual" | "form" | "split">("visual");
  const [mobile, setMobile] = useState(false);
  const [selected, setSelected] = useState("");
  const [outline, setOutline] = useState(false);
  const [outlinedColumn, setOutlinedColumn] = useState<NonNullable<VisualSlot>>();
  const [reveal, setReveal] = useState<{ id: string; edit?: boolean }>();
  const outlineToggle = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [problem, setProblem] = useState("");
  const [link, setLink] = useState<string | null>(null);
  const [localConflict, setLocalConflict] = useState(false);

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
    setSelected(id => allBlocks(document).some(block => block.id === id) ? id : document.blocks[0]?.id ?? "");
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
    for (const block of document ? allBlocks(document) : []) {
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
  const active = document && allBlocks(document).find(block => block.id === selected);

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
    change(page => changeSlot(page, blockSlot(page, id), blocks => blocks.map(block => block.id === id ? { ...block, ...patch } as Block : block)), group);
  }

  function editText(id: string, key: string, value: string) {
    change(page => changeSlot(page, blockSlot(page, id), blocks => blocks.map(block => block.id === id ? updateTextValue(block, key, value) : block)), id + ":" + key);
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
    setSelected(id => allBlocks(next).some(block => block.id === id) ? id : next.blocks[0].id);
  }

  function move(id: string, after: string | null, slot: VisualSlot) {
    const now = current.current;
    if (!now || locked || busy || id === after || !hasSlot(now, slot)) return false;
    const source = blockSlot(now, id);
    const block = slotBlocks(now, source).find(item => item.id === id);
    const destination = slotBlocks(now, slot);
    if (!block || (slot && (block.type === "intro" || block.type === "menu" || block.type === "columns"))) return false;
    if (after !== null && !destination.some(item => item.id === after)) return false;
    if (JSON.stringify(source) === JSON.stringify(slot) && destination[destination.findIndex(item => item.id === id) - 1]?.id === (after ?? undefined)) return false;
    change(page => {
      const removed = changeSlot(page, source, blocks => blocks.filter(item => item.id !== id));
      return changeSlot(removed, slot, blocks => {
        const index = after === null ? 0 : blocks.findIndex(item => item.id === after) + 1;
        return [...blocks.slice(0, index), block, ...blocks.slice(index)];
      });
    });
    return true;
  }

  function insert(type: Insertable, after: string | null, slot: VisualSlot, layout?: ColumnLayout) {
    if (!current.current || locked || busy || (slot && type === "columns") || !hasSlot(current.current, slot)
      || (after !== null && !slotBlocks(current.current, slot).some(block => block.id === after))) return;
    const all = allBlocks(current.current);
    if (all.length >= 36 || (type === "photo" && all.filter(item => item.type === "photo").length >= 8)) return;
    const block = createBlock(type, layout);
    change(page => changeSlot(page, slot, blocks => {
      const index = after === null ? 0 : blocks.findIndex(item => item.id === after) + 1;
      return [...blocks.slice(0, index), block, ...blocks.slice(index)];
    }));
    setOutlinedColumn(undefined);
    setSelected(block.id);
    if (type === "paragraph" || type === "heading" || type === "subheading") setReveal({ id: block.id, edit: true });
  }

  function duplicate(block: Block) {
    const page = current.current;
    if (!page || locked || busy || block.type === "intro" || block.type === "menu") return;
    const all = allBlocks(page);
    const children = block.type === "columns" ? block.columns.flat() : [];
    if (all.length + 1 + children.length > 36 ||
      all.filter(item => item.type === "photo").length + (block.type === "photo" ? 1 : children.filter(item => item.type === "photo").length) > 8) {
      setProblem(t("Byl dosažen limit bloků nebo fotek.", "The block or photo limit has been reached."));
      return;
    }
    const id = crypto.randomUUID();
    const copy = block.type === "columns"
      ? { ...block, id, columns: block.columns.map(list => list.map(child => ({ ...child, id: crypto.randomUUID() }))) }
      : { ...block, id };
    change(doc => changeSlot(doc, blockSlot(doc, block.id), list => list.flatMap(item => item.id === block.id ? [item, copy] : [item])));
    setSelected(id);
    setReveal({ id });
  }

  function resize(block: Extract<Block, { type: "columns" }>, layout: ColumnLayout) {
    if (block.layout === layout) return;
    const columns = block.columns.map(list => [...list]);
    if (columnCount(layout) > columns.length) columns.push([]);
    if (columnCount(layout) < columns.length) {
      const last = columns.pop()!;
      columns[columns.length - 1].push(...last);
    }
    editBlock(block.id, { layout, columns });
  }

  function changeColumn(block: Extract<Block, { type: "columns" }>, index: number, kind: "add" | "remove") {
    const columns = reshapeColumns(block.columns, index, kind, () => [], (left, right) => [...left, ...right]);
    if (columns.length === block.columns.length) return;
    editBlock(block.id, { layout: columns.length === 3 ? "33-33-33" : "50-50", columns });
    setOutlinedColumn({ parent: block.id, column: kind === "add" ? index + 1 : Math.max(0, index - 1) });
  }

  function outlineSlot(id: string): VisualSlot {
    const column = /^col:([^:]+):(\d+)$/.exec(id);
    return column ? { parent: column[1], column: Number(column[2]) } : null;
  }

  function moveFromOutline(source: string, target: string, side: OutlineSide) {
    const page = current.current;
    if (!page) return false;
    const targetColumn = outlineSlot(target);
    if (side === "inside" && !targetColumn) return false;
    const slot = targetColumn ?? blockSlot(page, target);
    const list = slotBlocks(page, slot);
    const index = list.findIndex(item => item.id === target);
    if (!targetColumn && index < 0) return false;
    const after = targetColumn ? list.at(-1)?.id : list[side === "before" ? index - 1 : index]?.id;
    const moved = move(source, after ?? null, slot);
    if (moved) { setOutlinedColumn(undefined); setSelected(source); setReveal({ id: source }); }
    return moved;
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
        editBlock(block.id, { image: photo });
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
  const scope = blockSlot(document, selected);
  const column = outlinedColumn?.parent === selected && hasSlot(document, outlinedColumn) ? outlinedColumn : undefined;
  const siblings = slotBlocks(document, scope);
  const index = siblings.findIndex(block => block.id === selected);
  const activeEditor = active && editors.current.get(active.id);
  const showCanvas = mode !== "form" && Boolean(data.html);
  const outlineItems = (blocks: Block[]): OutlineItem[] => blocks.map(block => {
    const Icon = block.type === "columns" ? Columns2 : block.type === "photo" ? Image
      : block.type === "heading" || block.type === "subheading" ? Heading : isRichBlock(block) ? Pilcrow : PanelTop;
    return {
      id: block.id, label: t(...types[block.type]), icon: <Icon />,
      detail: "heading" in block ? block.heading : block.type === "photo" ? block.alt : block.type === "paragraph"
        ? block.body.content?.flatMap(p => p.content ?? []).map(node => node.text ?? "").join("").slice(0, 100) : undefined,
      children: block.type === "columns" ? block.columns.map((list, i) => ({
        id: `col:${block.id}:${i}`, label: t("Sloupec", "Column") + " " + (i + 1), icon: <Columns2 />,
        isContainer: true, movable: false, children: outlineItems(list),
      })) : undefined,
    };
  });
  const compareBlocks = (blocks: Block[]) => <ol className="mt-1 list-decimal space-y-1 pl-5">
    {blocks.map(block => <li key={block.id}>
      {t(...types[block.type])}
      {block.type === "columns" ? <> · {columnChoices().find(choice => choice.key === block.layout)?.label}<ol className="list-none pl-3">
        {block.columns.map((list, i) => <li key={i}>{t("Sloupec", "Column")} {i + 1}{compareBlocks(list)}</li>)}
      </ol></> : (() => {
        const fields = editableFields(block).map(field => textValue(block, field.key));
        if (block.type === "photo" && block.image) fields.push(block.image.source);
        if (isRichBlock(block)) fields.push((block.body.content ?? []).map(p => (p.content ?? []).map(node => {
          if (node.type === "hardBreak") return " / ";
          return (node.marks ?? []).reduce((value, mark) => {
            if (mark.type === "link") return `${value} (${mark.attrs?.href ?? ""})`;
            if (mark.type === "bold") return `**${value}**`;
            if (mark.type === "italic") return `_${value}_`;
            return value;
          }, node.text ?? "");
        }).join("")).join(" / "));
        const summary = fields.filter(Boolean).join(" · ");
        return summary && <> · {summary}</>;
      })()}
    </li>)}
  </ol>;
  const formatted = (kind: "bold" | "italic") => {
    const editor = active && editors.current.get(active.id);
    if (kind === "bold") editor?.chain().focus().toggleBold().run();
    else editor?.chain().focus().toggleItalic().run();
  };
  return <section className="mx-auto max-w-[100rem] space-y-4 p-4 sm:p-6">
    <style>{blockPickerCss}</style>
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold">{title || t("Úvodní stránka", "Homepage")}</h1>
        <p className="text-sm text-muted-foreground">{t("Čeština", "Czech")}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {publicSite && <Button asChild size="sm" variant="outline"><a href={publicSite.href} target="_blank" rel="noreferrer"><ArrowUpRight aria-hidden="true" />{t("Otevřít celý web", "Open full website")}</a></Button>}
        <Button type="button" size="sm" variant="outline" onClick={() => openAnnotations(websiteUrl(activePageUrl)?.pathname)}><MessageSquare aria-hidden="true" />{t("Anotace", "Annotations")}</Button>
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
        {proposal?.reviewUrl && <Button asChild><a href={proposal.reviewUrl} target="_blank" rel="noreferrer">{t("Schvalovací náhled", "Approval preview")}</a></Button>}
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
      {compareBlocks((localConflict ? baseline ?? data.current : data.current).blocks)}
    </details>}
    <div className="flex flex-wrap items-center gap-2 border-b pb-3">
      <Button type="button" size="icon" aria-label={t("Otevřít nabídku bloků", "Open block inserter")}
        title={t("Otevřít nabídku bloků", "Open block inserter")} aria-haspopup="dialog" aria-expanded="false" disabled={busy || locked}
        onClick={event => openVisualInserter(event.currentTarget, document,
          column ? slotBlocks(document, column).at(-1)?.id ?? null : active?.id ?? document.blocks.at(-1)?.id ?? null,
          column ?? scope, t, insert)}>
        <Plus />
      </Button>
      <Button ref={outlineToggle} type="button" size="icon" variant={outline ? "secondary" : "ghost"} aria-expanded={outline}
        aria-label={t("Seznam bloků", "Block list")} title={t("Seznam bloků", "Block list")}
        onClick={() => setOutline(value => !value)}><ListTree /></Button>
      {projectBase && contentPages.length > 1 && <select value={contentPages.find(page => page.path === path)?.name ?? ""}
        className="min-h-8 max-w-full rounded-md border bg-background px-2 text-sm" disabled={busy || (dirty && (locked || stale))}
        aria-label={t("Stránky webu", "Website pages")}
        onChange={event => {
          const next = contentPages.find(page => page.name === event.target.value);
          if (!next || next.path === path) return;
          void action(async () => {
            if (dirty) await save();
            router.push(publicProjectPath(`${projectBase}/file/${encodeURIComponent(next.name)}`));
          });
        }}>
        {!contentPages.some(page => page.path === path) && <option value="">{t("Vybrat stránku", "Choose a page")}</option>}
        {contentPages.map(page => <option key={page.name} value={page.name}>{page.label || page.name}</option>)}
      </select>}
      <Button size="sm" variant={mode === "visual" ? "secondary" : "ghost"} disabled={!data.html} aria-pressed={mode === "visual"}
        onClick={() => setMode("visual")}>{t("Vizuálně", "Visual")}</Button>
      <Button size="sm" variant={mode === "form" ? "secondary" : "ghost"} aria-pressed={mode === "form"}
        onClick={() => setMode("form")}>{t("Formulář", "Form")}</Button>
      <Button type="button" size="sm" variant={mode === "split" ? "secondary" : "ghost"} disabled={!data.html} aria-pressed={mode === "split"}
        onClick={() => setMode("split")}>{t("Vedle formuláře", "Side by side")}</Button>
      <Button variant="ghost" size="icon" disabled={busy || locked || !history.current.past.length} onClick={() => undo(false)} aria-label={t("Zpět", "Undo")}><Undo2 /></Button>
      <Button variant="ghost" size="icon" disabled={busy || locked || !history.current.next.length} onClick={() => undo(true)} aria-label={t("Znovu", "Redo")}><Redo2 /></Button>
      {showCanvas && <div className="ml-auto flex gap-1">
        <Button size="icon" variant={!mobile ? "secondary" : "ghost"} aria-pressed={!mobile} aria-label="Desktop" onClick={() => setMobile(false)}><Monitor /></Button>
        <Button size="icon" variant={mobile ? "secondary" : "ghost"} aria-pressed={mobile} aria-label={t("Mobil", "Mobile")} onClick={() => setMobile(true)}><Smartphone /></Button>
      </div>}
    </div>
    {active?.type === "columns" && column && <div className="flex flex-wrap items-center gap-2 rounded-md border p-2" role="group"
      aria-label={t("Nástroje sloupce", "Column tools")}>
      <span className="px-2 text-sm font-medium">{t("Sloupec", "Column")} {column.column + 1}</span>
      <Button type="button" size="sm" variant="ghost" disabled={busy || locked || active.columns.length >= 3}
        onClick={() => changeColumn(active, column.column, "add")}>{t("Přidat sloupec", "Add column")}</Button>
      <Button type="button" size="sm" variant="ghost" disabled={busy || locked || active.columns.length <= 2}
        onClick={() => changeColumn(active, column.column, "remove")}>{t("Odstranit sloupec", "Remove column")}</Button>
    </div>}
    {active && !column && <div className="flex flex-wrap items-center gap-2 rounded-md border p-2" role="group" aria-label={t("Nástroje bloku", "Block tools")}>
      <span className="px-2 text-sm font-medium">{t(...types[active.type])}</span>
      <Button size="icon" variant="ghost" aria-label={t("Posunout nahoru", "Move up")} disabled={busy || locked || index <= 0}
        onClick={() => move(active.id, index > 1 ? siblings[index - 2].id : null, scope)}><ArrowUp /></Button>
      <Button size="icon" variant="ghost" aria-label={t("Posunout dolů", "Move down")} disabled={busy || locked || index >= siblings.length - 1}
        onClick={() => move(active.id, siblings[index + 1].id, scope)}><ArrowDown /></Button>
      {active.type !== "intro" && active.type !== "menu" && <Button size="icon" variant="ghost" aria-label={t("Smazat blok", "Remove block")} disabled={busy || locked}
        onClick={() => {
          change(page => changeSlot(page, scope, blocks => blocks.filter(block => block.id !== active.id)));
          setSelected(siblings[index - 1]?.id ?? siblings[index + 1]?.id ?? scope?.parent ?? "");
        }}><Trash2 /></Button>}
      {active.type !== "intro" && active.type !== "menu" && <Button type="button" size="icon" variant="ghost"
        aria-label={t("Duplikovat blok", "Duplicate block")} title={t("Duplikovat blok", "Duplicate block")} disabled={busy || locked}
        onClick={() => duplicate(active)}><Copy /></Button>}
      {active.type === "columns" && <select value={active.layout} className="h-9 max-w-full rounded-md border bg-background px-2 text-sm"
        disabled={busy || locked} aria-label={t("Vyberte rozložení sloupců", "Choose column layout")}
        onChange={event => resize(active, event.target.value as ColumnLayout)}>
        {columnChoices().map(choice => <option key={choice.key} value={choice.key}>{choice.label}</option>)}
      </select>}
      {isRichBlock(active) && showCanvas && <>
        <Button size="icon" variant="ghost" aria-label={t("Tučně", "Bold")} onMouseDown={event => event.preventDefault()} disabled={busy || locked}
          onClick={() => formatted("bold")}><Bold /></Button>
        <Button size="icon" variant="ghost" aria-label={t("Kurzíva", "Italic")} onMouseDown={event => event.preventDefault()} disabled={busy || locked}
          onClick={() => formatted("italic")}><Italic /></Button>
        <Button size="icon" variant="ghost" aria-label={t("Odkaz", "Link")} onMouseDown={event => event.preventDefault()} disabled={busy || locked}
          onClick={() => setLink(activeEditor?.getAttributes("link").href ?? "")}><Link2 /></Button>
      </>}
      {active.type === "photo" && mode === "visual" && <>{choosePhoto(active)}{fieldControl(active, blockFields.photo[1])}</>}
      {active.type === "cta" && mode === "visual" && fieldControl(active, blockFields.cta[3])}
      {link !== null && isRichBlock(active) && <div className="flex w-full flex-wrap items-end gap-2">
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
    <div className={outline ? "grid min-w-0 items-start gap-3 lg:grid-cols-[minmax(10rem,14rem)_minmax(0,1fr)]" : "min-w-0"}>
    {outline && <BlockOutline items={outlineItems(document.blocks)} selected={column ? `col:${column.parent}:${column.column}` : selected} disabled={busy || locked}
      onClose={() => { setOutline(false); outlineToggle.current?.focus(); }}
      onSelect={id => {
        const targetColumn = outlineSlot(id) ?? undefined;
        const block = targetColumn?.parent ?? id;
        if (block !== selected) setLink(null);
        setSelected(block);
        setOutlinedColumn(targetColumn);
        setReveal({ id: block });
        if (!showCanvas) requestAnimationFrame(() => window.document.getElementById("visual-fields-" + block)?.scrollIntoView?.({ block: "nearest" }));
      }} onMove={moveFromOutline} labels={{
        title: t("Seznam bloků", "Block list"), close: t("Zavřít seznam bloků", "Close block list"),
        move: t("Přesunout vybraný blok", "Move selected block"), cancel: t("Zrušit přesun", "Cancel move"),
        destination: t("Vyberte cílový blok nebo sloupec", "Choose a destination block or column"),
        rejected: t("Sem blok přesunout nelze", "The block cannot be moved there"), empty: t("Zatím žádné bloky", "No blocks yet"),
        placement: t("Umístění vůči cíli", "Placement relative to target"),
        before: t("Před cílový blok", "Before target"), after: t("Za cílový blok", "After target"),
      }} />}
    <div className={mode === "split" ? "grid min-w-0 items-start gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]" : "min-w-0"}>
    {showCanvas && data.html && <VisualPageCanvas html={data.html} document={document} resetKey={resetKey} images={images} selected={selected}
      reveal={reveal}
      mobile={mobile} disabled={busy || locked} onSelect={id => { if (id !== selected) setLink(null); setOutlinedColumn(undefined); setSelected(id); }}
      onText={editText}
      onRich={(id, body) => editBlock(id, { body }, id + ":body")}
      onInsert={insert}
      onDrop={move} onUndo={undo}
      onEditor={(id, editor) => { if (editor) editors.current.set(id, editor); else editors.current.delete(id); }} />}
    {(!showCanvas || mode === "split") && <div className="min-w-0 space-y-3">
        {mode === "split" && <h2 className="text-sm font-semibold">{t("Pole stránky", "Page fields")}</h2>}
        {!data.html && <p className="text-sm text-muted-foreground">{t("Vizuální náhled čeká na dostupnou sestavenou verzi stránky.", "The visual preview needs a matching page build.")}</p>}
        {allBlocks(document).filter(block => mode !== "split" || block.id === selected).map(block => <fieldset key={block.id} id={"visual-fields-" + block.id} className="max-w-2xl space-y-3 rounded-md border p-4" onFocus={() => { setOutlinedColumn(undefined); setSelected(block.id); }}>
          <legend className="px-1 text-sm font-medium">{t(...types[block.type])}</legend>
          {editableFields(block).map(field => fieldControl(block, field))}
          {isRichBlock(block) && <VisualRichField value={block.body} disabled={busy || locked} paragraph={block.type === "paragraph"}
            onChange={body => editBlock(block.id, { body }, block.id + ":body")} onUndo={undo} />}
          {block.type === "photo" && choosePhoto(block)}
        </fieldset>)}
      </div>}
    </div>
    </div>
  </section>;
}
