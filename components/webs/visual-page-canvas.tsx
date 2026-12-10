"use client";

import { useEffect, useRef } from "react";
import { Editor, type JSONContent } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import Placeholder from "@tiptap/extension-placeholder";
import { allBlocks, blockSlots, branchBlocks, editableFields, isChildBlock, isRichBlock, textValue, type Block, type Insertable, type PageDocument, type RichDocument, type VisualSlot } from "./visual-page-model";
import { syncStructuredBlock } from "./visual-page-structured";
import type { ColumnLayout } from "@/components/ui/editor/article-columns";
import { blockIcon, blockPickerCss, closeBlockPicker } from "@/components/ui/editor/block-picker";
import { openVisualInserter } from "./visual-page-inserter";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/contexts/language-context";

export type VisualPageCanvasProps = {
  html: string;
  document: PageDocument;
  images: Record<string, string>;
  selected: string;
  mobile: boolean;
  disabled: boolean;
  reveal?: { id: string; edit?: boolean; field?: string };
  onSelect: (id: string) => void;
  onText: (id: string, key: string, value: string) => void;
  onRich: (id: string, body: RichDocument) => void;
  onInsert: (type: Insertable, after: string | null, slot: VisualSlot, layout?: ColumnLayout) => void;
  onDrop: (id: string, after: string | null, slot: VisualSlot) => void;
  onUndo: (redo: boolean) => void;
  onListItem: (id: string, index: number) => void;
  onTableCell: (id: string, row: number, column: number) => void;
  onEditor: (id: string, editor: Editor | null) => void;
};

const frameCss = `
  [data-visual-block]{position:relative}
  [data-visual-block][data-active]{outline:1px solid #2563eb;outline-offset:-1px}
  [data-visual-block] [contenteditable=true],[data-visual-block] [contenteditable="plaintext-only"]{cursor:text;outline-offset:4px;min-height:1em}
  [data-visual-block] [contenteditable="plaintext-only"]:hover:not(:focus){outline:1px dashed #2563eb;border-radius:2px}
  [data-visual-block] [contenteditable]:focus-visible{outline:2px solid #2563eb;border-radius:2px}
  [data-editing] [data-visual-block] [data-visual-field]:empty::before{content:attr(aria-label);opacity:.5;pointer-events:none}
  [data-visual-rich] .tiptap{white-space:pre-wrap;overflow-wrap:anywhere;min-height:2em}
  [data-visual-rich] .tiptap[contenteditable=true] p.is-editor-empty:first-child::before{content:attr(data-placeholder);float:left;height:0;opacity:.65;pointer-events:none}
  [data-visual-gap]{height:0;position:relative;z-index:5;--handle-y:0px}
  [data-visual-gap]:not(:first-child):not(:last-child){--handle-y:calc(var(--visual-flow-gap, .875rem) / 2)}
  [data-visual-gap]::before{content:"";position:absolute;inset-inline:.75rem;top:var(--handle-y);border-top:1px solid #aeb9ca;pointer-events:none;opacity:0}
  [data-visual-gap] button{position:absolute;right:.375rem;top:var(--handle-y);transform:translateY(-50%)}
  [data-visual-gap]:has(+ :is([data-visual-type="separator"],[data-visual-type="spacer"][data-visual-size="tight"])) button{right:2.625rem}
  [data-visual-base] > [data-visual-gap]:first-child button{transform:none}
  [data-visual-base] > [data-visual-gap]:last-child button{transform:translateY(-100%)}
  [data-visual-gap]:hover::before,[data-visual-gap]:focus-within::before,[data-visual-gap][data-over]::before{opacity:1}
  [data-visual-base][data-dragging] [data-visual-gap]::after{content:"";position:absolute;inset:-.5rem 0;top:calc(var(--handle-y) - .5rem);height:1rem}
  [data-visual-gap] button,[data-visual-drag]{z-index:1;display:grid;place-items:center;min-width:30px;min-height:30px;border:1px solid #aeb9ca;border-radius:6px;background:#fff;color:#1b334d;font:600 16px system-ui;cursor:pointer}
  [data-visual-gap][data-over]::before{border-top:3px solid #2563eb}
  [data-visual-gap] button:hover,[data-visual-gap] button[aria-expanded=true]{background:#eaf1fa}
  [data-visual-drag]{position:absolute;right:9px;top:9px;cursor:grab}
  [data-visual-drag]::before{content:"";width:12px;height:18px;background:radial-gradient(circle,#1b334d 1px,transparent 1.5px) 0 0/6px 6px}
  [data-visual-empty-photo]{padding:2rem;text-align:center;border:1px dashed #aeb9ca;border-radius:8px;font:1rem system-ui;cursor:pointer}
  [data-visual-base]:not([data-editing]) [data-visual-empty-photo]{display:none}
  [data-visual-gap] [hidden],[data-visual-block] [hidden],[data-visual-gap][hidden]{display:none}
  .visual-home-columns{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:clamp(1rem,3vw,2rem);align-items:start}
  .visual-home-columns[data-layout="33-67"]{grid-template-columns:minmax(0,1fr) minmax(0,2fr)}
  .visual-home-columns[data-layout="67-33"]{grid-template-columns:minmax(0,2fr) minmax(0,1fr)}
  .visual-home-columns[data-layout="33-33-33"]{grid-template-columns:repeat(3,minmax(0,1fr))}
  .visual-home-columns > div{min-width:0;overflow-wrap:anywhere}
  @media(max-width:640px){.visual-home-columns[data-layout]{grid-template-columns:minmax(0,1fr)}}
  [data-visual-flow]:has(> [data-visual-gap]:only-child:not([hidden])){min-height:2rem}
  [data-visual-flow]:has(> [data-visual-gap]:only-child) > [data-visual-gap] button{transform:none}
  [data-editing] :is([data-visual-column],[data-visual-group]){outline:1px dashed #aeb9ca;outline-offset:3px}
  [data-editing] .visual-spacer{outline:1px dashed #aeb9ca;outline-offset:-1px}
  [data-editing] .visual-spacer::before{content:attr(aria-label);position:absolute;inset:0;display:grid;place-items:center;font:.8rem system-ui;pointer-events:none}
  .visual-table [data-visual-field]{display:block;min-inline-size:4rem}
  [data-editing] .visual-table [data-visual-field]:empty::before{content:"…"}
  [data-visual-list] [data-visual-field]{display:block}
${blockPickerCss}
`;

export const visualStarterKit = StarterKit.configure({
  blockquote: false, bulletList: false, orderedList: false, listItem: false, listKeymap: false,
  code: false, codeBlock: false, heading: false, horizontalRule: false, strike: false, underline: false,
  undoRedo: false, link: { openOnClick: false, autolink: false, linkOnPaste: false },
});

function adjustedText(block: Block, key: string) {
  const value = textValue(block, key);
  return block.type === "intro" && key === "nadpis"
    ? value.replace(/(^|[\s(„"])([vkszaiouVKSZAIOU])\s+(?=\S)/g, "$1$2\u00a0") : value;
}

export function richContent(value: JSONContent): RichDocument {
  return {
    type: "doc",
    content: (value.content ?? []).map(paragraph => ({
      type: "paragraph",
      ...(paragraph.content?.length ? { content: paragraph.content.map(node => {
        if (node.type !== "text") return { type: "hardBreak" };
        const marks = node.marks?.map(mark => mark.type === "link"
          ? { type: "link", attrs: { href: mark.attrs?.href } } : { type: mark.type });
        return { type: "text", text: node.text, ...(marks?.length ? { marks } : {}) };
      }) } : {}),
    })),
  };
}

export function connectVisualPage(scope: Document | ShadowRoot, get: () => VisualPageCanvasProps, t: (cs: string, en: string) => string) {
  const owner = scope.nodeType === 9 ? scope as Document : scope.ownerDocument;
  const canvas = scope.querySelector<HTMLElement>("[data-visual-base]");
  if (!canvas || !owner) return null;
  const doc = owner;
  const root = canvas;
  const nodes = new Map(Array.from(root.querySelectorAll<HTMLElement>("[data-visual-block]"))
    .map(node => [node.dataset.visualBlock!, node]));
  const templates = new Map(Array.from(scope.querySelectorAll<HTMLTemplateElement>("template[data-visual-template]"))
    .map(template => [template.dataset.visualTemplate!, template]));
  const editors = new Map<string, Editor>();
  const gaps = new Map<string, HTMLElement>();
  let dragging = "";
  const style = doc.createElement("style");
  style.textContent = frameCss;
  if (scope.nodeType === 9) doc.head.append(style);
  else scope.append(style);
  function gap(after: string | null, slot: VisualSlot, used: Set<string>) {
    const key = slot ? `column:${slot.parent}:${slot.column}:${after ?? ""}` : `page:${after ?? ""}`;
    used.add(key);
    const previous = gaps.get(key);
    if (previous) return previous;
    const element = doc.createElement("div");
    element.dataset.visualGap = "";
    const button = doc.createElement("button");
    button.type = "button";
    button.append(blockIcon(doc, "plus"));
    button.setAttribute("aria-label", t("Přidat blok", "Add block"));
    button.setAttribute("aria-haspopup", "dialog");
    button.setAttribute("aria-expanded", "false");
    button.addEventListener("click", () => {
      const state = get();
      if (!state.disabled) openVisualInserter(button, state.document, after, slot, t, state.onInsert);
    });
    element.append(button);
    const canDrop = () => {
      if (!dragging || dragging === after || get().disabled) return false;
      const block = allBlocks(get().document).find(block => block.id === dragging);
      return block && (!slot || isChildBlock(block) && !branchBlocks(block).some(item => item.id === slot.parent));
    };
    element.addEventListener("dragover", event => {
      if (!canDrop()) return;
      event.preventDefault();
      element.dataset.over = "";
    });
    element.addEventListener("dragleave", () => { delete element.dataset.over; });
    element.addEventListener("drop", event => {
      if (!canDrop()) return;
      event.preventDefault();
      delete element.dataset.over;
      get().onDrop(dragging, after, slot);
    });
    gaps.set(key, element);
    return element;
  }

  function initialize(block: Block, node: HTMLElement) {
    node.dataset.visualBlock = block.id;
    node.dataset.visualType = block.type;
    if (!blockSlots(block).length) for (const anchor of node.querySelectorAll("a[href]")) anchor.removeAttribute("href");
    const select = (event: Event) => {
      const target = event.target as Element;
      if (!target.closest?.("[data-visual-gap]") && target.closest?.("[data-visual-block]") === node) get().onSelect(block.id);
    };
    node.addEventListener("click", select);
    node.addEventListener("focusin", select);
    const handle = doc.createElement("button");
    handle.type = "button";
    handle.draggable = true;
    handle.dataset.visualDrag = "";
    handle.setAttribute("aria-label", t("Přetáhnout blok", "Drag block"));
    handle.addEventListener("dragstart", event => {
      if (get().disabled) { event.preventDefault(); return; }
      dragging = block.id;
      root.dataset.dragging = "";
      event.dataTransfer?.setData("text/plain", block.id);
      if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
    });
    handle.addEventListener("dragend", () => {
      dragging = "";
      delete root.dataset.dragging;
      for (const element of gaps.values()) delete element.dataset.over;
    });
    node.append(handle);
    if (isRichBlock(block)) {
      const element = node.querySelector<HTMLElement>("[data-visual-rich]");
      if (!element) return;
      element.replaceChildren();
      const editor = new Editor({
        element, extensions: [visualStarterKit, Placeholder.configure({ placeholder: block.type === "paragraph"
          ? t("Sem napište odstavec…", "Write a paragraph here…")
          : t("Sem napište text pod nadpis…", "Write the text below the heading…"), showOnlyCurrent: false })],
        content: block.body, injectCSS: false,
        editable: !get().disabled,
        editorProps: { attributes: { role: "textbox", "aria-label": block.type === "paragraph" ? t("Text odstavce", "Paragraph text")
          : t("Obsah textového bloku", "Text block content"), "aria-multiline": "true" } },
        onFocus: () => get().onSelect(block.id),
        onUpdate: ({ editor }) => get().onRich(block.id, richContent(editor.getJSON())),
      });
      editors.set(block.id, editor);
      get().onEditor(block.id, editor);
    }
    if (block.type === "photo") {
      const empty = doc.createElement("div");
      empty.dataset.visualEmptyPhoto = "";
      empty.textContent = t("Vyberte fotku v nastavení bloku.", "Choose a photo in the block settings.");
      node.prepend(empty);
    }
  }

  const initializedFields = new WeakSet<HTMLElement>();
  function syncFields(block: Block, node: HTMLElement, disabled: boolean, forceText: boolean) {
    const fields = editableFields(block);
    for (const element of blockSlots(block).length ? [] : node.querySelectorAll<HTMLElement>("[data-visual-field]")) {
      const field = fields.find(field => field.key === element.dataset.visualField);
      if (!field) continue;
      element.contentEditable = disabled ? "false" : "plaintext-only";
      element.setAttribute("aria-readonly", String(disabled));
      const value = adjustedText(block, field.key);
      if ((forceText || scope.activeElement !== element) && element.textContent !== value) element.textContent = value;
      if (initializedFields.has(element)) continue;
      initializedFields.add(element);
      element.setAttribute("role", "textbox");
      element.setAttribute("aria-label", t(field.cs, field.en));
      element.setAttribute("aria-multiline", String(Boolean(field.multiline)));
      element.tabIndex = 0;
      if (block.type === "table") {
        const [, i, j] = field.key.split(".");
        element.addEventListener("focus", () => get().onTableCell(block.id, Number(i), Number(j)));
      }
      const update = () => {
        if (get().disabled) return;
        const raw = field.multiline ? element.innerText : element.textContent ?? "";
        const value = (field.multiline ? raw.replace(/\r/g, "") : raw.replace(/[\r\n]/g, " ")).replace(/\u00a0/g, " ").slice(0, field.max);
        if (raw.length > field.max) {
          element.textContent = value;
          doc.getSelection()?.collapse(element, element.childNodes.length);
        }
        get().onText(block.id, field.key, value);
      };
      element.addEventListener("input", update);
      element.addEventListener("blur", () => {
        const latest = allBlocks(get().document).find(item => item.id === block.id);
        if (latest) element.textContent = adjustedText(latest, field.key);
      });
      element.addEventListener("keydown", event => {
        if (!field.multiline && event.key === "Enter" && !event.isComposing) {
          event.preventDefault();
          if (block.type === "list") get().onListItem(block.id, Number(field.key.split(".")[1]));
        }
      });
      element.addEventListener("paste", event => {
        if (get().disabled) return;
        event.preventDefault();
        const input = event.clipboardData?.getData("text/plain") ?? "";
        doc.execCommand("insertText", false, field.multiline ? input : input.replace(/[\r\n]+/g, " "));
        update();
      });
    }

  }

  const initialized = new Set<string>();
  function sync(forceText = false) {
    const { document, selected, disabled, images } = get();
    root.toggleAttribute("data-editing", !disabled);
    if (disabled) closeBlockPicker(doc);
    const ids = new Set(allBlocks(document).map(block => block.id));
    for (const [id, node] of nodes) {
      if (ids.has(id)) continue;
      editors.get(id)?.destroy();
      if (editors.delete(id)) get().onEditor(id, null);
      initialized.delete(id);
      node.remove();
      nodes.delete(id);
    }
    const usedGaps = new Set<string>();
    function syncList(container: HTMLElement, blocks: Block[], slot: VisualSlot) {
    const order: HTMLElement[] = [gap(null, slot, usedGaps)];
    for (const block of blocks) {
      let node = nodes.get(block.id);
      if (!node) {
        const template = templates.get(block.type);
        if (template?.content.firstElementChild) node = template.content.firstElementChild.cloneNode(true) as HTMLElement;
        else if (block.type === "paragraph" || block.type === "heading" || block.type === "subheading") {
          // A deployment may still serve a page built before the dedicated templates.
          const legacy = templates.get("text")?.content.firstElementChild;
          if (!legacy) continue;
          node = legacy.cloneNode(true) as HTMLElement;
          node.classList.remove("py-16");
          node.classList.add("visual-standalone-copy", "py-3");
          const heading = node.querySelector<HTMLElement>("[data-visual-field=heading]");
          const body = node.querySelector<HTMLElement>("[data-visual-rich]");
          if (block.type === "paragraph") {
            heading?.remove();
            body?.classList.remove("mt-5");
          } else {
            body?.remove();
            if (block.type === "subheading") {
              const subheading = doc.createElement("h3");
              subheading.dataset.visualField = "heading";
              subheading.className = "text-2xl font-bold";
              heading?.replaceWith(subheading);
            }
          }
        } else if (block.type === "columns") {
          node = doc.createElement("section");
          node.className = "mx-auto max-w-6xl px-5 py-12";
          const columns = doc.createElement("div");
          columns.className = "visual-home-columns";
          node.append(columns);
        } else continue;
        nodes.set(block.id, node);
      }
      if (!initialized.has(block.id)) {
        initialize(block, node);
        initialized.add(block.id);
      }
      const active = selected === block.id;
      node.toggleAttribute("data-active", active && !disabled);
      const handle = node.querySelector<HTMLButtonElement>(":scope > [data-visual-drag]");
      if (handle) handle.hidden = !active || disabled;
      syncStructuredBlock(doc, node, block, images, t);
      syncFields(block, node, disabled, forceText);
      if (block.type === "columns") {
        const grid = node.querySelector<HTMLElement>(":scope > .visual-home-columns")!;
        grid.dataset.layout = block.layout;
        if (block.spacing) grid.dataset.visualSpacing = block.spacing;
        else delete grid.dataset.visualSpacing;
        while (grid.children.length > block.columns.length) grid.lastElementChild?.remove();
        block.columns.forEach((list, column) => {
          let child = grid.children[column] as HTMLElement | undefined;
          if (!child) {
            child = doc.createElement("div");
            child.dataset.visualColumn = String(column);
            grid.append(child);
          }
          child.dataset.visualFlow = "column";
          syncList(child, list, { parent: block.id, column });
        });
      }
      if (block.type === "group") {
        const inner = node.querySelector<HTMLElement>(":scope > [data-visual-group]")!;
        inner.dataset.visualSpacing = block.spacing;
        syncList(inner, block.blocks, { parent: block.id, column: 0 });
      }
      if (isRichBlock(block)) {
        const editor = editors.get(block.id);
        if (editor) {
          if (editor.isEditable === disabled) editor.setEditable(!disabled);
          if (JSON.stringify(richContent(editor.getJSON())) !== JSON.stringify(richContent(block.body))) {
            editor.commands.setContent(block.body, { emitUpdate: false });
          }
        }
      }
      if (block.type === "photo") {
        const image = node.querySelector<HTMLImageElement>("[data-visual-photo]");
        const placeholder = node.querySelector<HTMLElement>("[data-visual-empty-photo]");
        const src = block.image ? images[block.image.digest] ?? "/media/visual/" + block.image.digest + "." + block.image.format : "";
        if (image) {
          if (src && image.getAttribute("src") !== src) image.setAttribute("src", src);
          if (!src) image.removeAttribute("src");
          image.alt = block.alt;
          image.hidden = !src;
        }
        if (placeholder) placeholder.hidden = Boolean(src);
      }
      order.push(node, gap(block.id, slot, usedGaps));
    }
    let cursor = container.firstElementChild;
    for (const node of order) {
      if (node.hasAttribute("data-visual-gap")) node.hidden = disabled;
      if (cursor === node) cursor = cursor.nextElementSibling;
      else container.insertBefore(node, cursor);
    }
    while (cursor) {
      const next = cursor.nextElementSibling;
      cursor.remove();
      cursor = next;
    }
    }
    syncList(root, document.blocks, null);
    for (const [key, element] of gaps) {
      if (!usedGaps.has(key)) { element.remove(); gaps.delete(key); }
    }
  }
  const keyboard = (event: KeyboardEvent) => {
    if ((event.target as Element | null)?.closest?.(".cms-block-picker")) return;
    if (event.isComposing || event.altKey || !(event.ctrlKey || event.metaKey)) return;
    const key = event.key.toLowerCase();
    if (key !== "z" && key !== "y" || get().disabled) return;
    event.preventDefault();
    get().onUndo(key === "y" || event.shiftKey);
  };
  const keydown = (event: Event) => keyboard(event as KeyboardEvent);
  scope.addEventListener("keydown", keydown, true);
  return {
    sync,
    reveal(id: string, edit = false, focusField?: string) {
      const node = nodes.get(id);
      node?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
      if (edit && !get().disabled) {
        const field = node?.querySelector<HTMLElement>(focusField ? `[data-visual-field="${focusField}"]` : "[data-visual-field]");
        if (field) field.focus({ preventScroll: true });
        else editors.get(id)?.commands.focus("start", { scrollIntoView: false });
      }
    },
    disconnect() {
      closeBlockPicker(doc);
      scope.removeEventListener("keydown", keydown, true);
      style.remove();
      for (const [id, editor] of editors) {
        editor.destroy();
        get().onEditor(id, null);
      }
    },
  };
}

export function VisualPageCanvas(props: VisualPageCanvasProps & { resetKey: number }) {
  const { t } = useLanguage();
  const frame = useRef<HTMLIFrameElement>(null);
  const session = useRef<ReturnType<typeof connectVisualPage>>(null);
  const latest = useRef(props);
  const reset = useRef(props.resetKey);
  useEffect(() => {
    const reveal = latest.current.reveal !== props.reveal;
    latest.current = props;
    const force = reset.current !== props.resetKey;
    reset.current = props.resetKey;
    session.current?.sync(force);
    if (reveal && props.reveal) session.current?.reveal(props.reveal.id, props.reveal.edit, props.reveal.field);
  }, [props]);
  useEffect(() => () => session.current?.disconnect(), []);
  function load() {
    session.current?.disconnect();
    const doc = frame.current?.contentDocument;
    session.current = doc ? connectVisualPage(doc, () => latest.current, t) : null;
    session.current?.sync(true);
  }
  return <div className="overflow-auto rounded-lg border bg-muted">
    <iframe ref={frame} onLoad={load} title={t("Editor úvodní stránky", "Homepage editor")}
      sandbox="allow-same-origin" referrerPolicy="no-referrer" srcDoc={props.html}
      className={cn("mx-auto block h-[max(28rem,66dvh)] w-full bg-white", props.mobile ? "max-w-[390px]" : "sm:min-w-[800px]")} />
  </div>;
}
