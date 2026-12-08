"use client";

import { useEffect, useRef } from "react";
import { Editor, type JSONContent } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { editableFields, textValue, type Block, type PageDocument, type RichDocument } from "./visual-page-model";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/contexts/language-context";

export type VisualPageCanvasProps = {
  html: string;
  document: PageDocument;
  images: Record<string, string>;
  selected: string;
  mobile: boolean;
  disabled: boolean;
  onSelect: (id: string) => void;
  onText: (id: string, key: string, value: string) => void;
  onRich: (id: string, body: RichDocument) => void;
  onInsert: (after: string | null) => void;
  onDrop: (id: string, after: string | null) => void;
  onUndo: (redo: boolean) => void;
  onEditor: (id: string, editor: Editor | null) => void;
};

const frameCss = `
  [data-visual-block]{position:relative}
  [data-visual-block][data-active]{outline:1px solid #2563eb;outline-offset:-1px}
  [data-visual-block] [contenteditable=true],[data-visual-block] [contenteditable="plaintext-only"]{cursor:text;outline-offset:4px;min-height:1em}
  [data-visual-block] [contenteditable="plaintext-only"]:hover:not(:focus){outline:1px dashed #2563eb;border-radius:2px}
  [data-visual-block] [contenteditable]:focus-visible{outline:2px solid #2563eb;border-radius:2px}
  [data-visual-block] [data-visual-field]:empty::before{content:attr(aria-label);opacity:.5;pointer-events:none}
  [data-visual-rich] .tiptap{white-space:pre-wrap;overflow-wrap:anywhere;min-height:2em}
  [data-visual-gap]{min-height:24px;display:grid;place-items:center;position:relative;background:inherit}
  [data-visual-gap]::before{content:"";position:absolute;inset:50% 1rem auto;border-top:1px solid #aeb9ca}
  [data-visual-gap] button,[data-visual-drag]{z-index:1;display:grid;place-items:center;min-width:30px;min-height:30px;border:1px solid #aeb9ca;border-radius:6px;background:#fff;color:#1b334d;font:600 16px system-ui;cursor:pointer}
  [data-visual-gap][data-over]::before{border-top:3px solid #2563eb}
  [data-visual-drag]{position:absolute;right:9px;top:9px;cursor:grab}
  [data-visual-drag]::before{content:"";width:12px;height:18px;background:radial-gradient(circle,#1b334d 1px,transparent 1.5px) 0 0/6px 6px}
  [data-visual-empty-photo]{padding:2rem;text-align:center;border:1px dashed #aeb9ca;border-radius:8px;font:1rem system-ui;cursor:pointer}
  [data-visual-gap] [hidden],[data-visual-block] [hidden],[data-visual-gap][hidden]{display:none}
`;

const starter = StarterKit.configure({
  blockquote: false, bulletList: false, orderedList: false, listItem: false, listKeymap: false,
  code: false, codeBlock: false, heading: false, horizontalRule: false, strike: false, underline: false,
  undoRedo: false, link: { openOnClick: false, autolink: false, linkOnPaste: false },
});

function adjustedText(block: Block, key: string) {
  const value = textValue(block, key);
  return block.type === "intro" && key === "nadpis"
    ? value.replace(/(^|[\s(„"])([vkszaiouVKSZAIOU])\s+(?=\S)/g, "$1$2\u00a0") : value;
}

function richContent(value: JSONContent): RichDocument {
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
  const nodes = new Map(Array.from(root.querySelectorAll<HTMLElement>(":scope > [data-visual-block]"))
    .map(node => [node.dataset.visualBlock!, node]));
  const templates = new Map(Array.from(scope.querySelectorAll<HTMLTemplateElement>("template[data-visual-template]"))
    .map(template => [template.dataset.visualTemplate!, template]));
  const editors = new Map<string, Editor>();
  const gaps = new Map<string | null, HTMLElement>();
  let dragging = "";
  const style = doc.createElement("style");
  style.textContent = frameCss;
  if (scope.nodeType === 9) doc.head.append(style);
  else scope.append(style);
  function gap(after: string | null) {
    const previous = gaps.get(after);
    if (previous) return previous;
    const element = doc.createElement("div");
    element.dataset.visualGap = "";
    const button = doc.createElement("button");
    button.type = "button";
    button.textContent = "+";
    button.setAttribute("aria-label", t("Přidat blok", "Add block"));
    button.addEventListener("click", () => get().onInsert(after));
    element.append(button);
    element.addEventListener("dragover", event => {
      if (!dragging || dragging === after || get().disabled) return;
      event.preventDefault();
      element.dataset.over = "";
    });
    element.addEventListener("dragleave", () => { delete element.dataset.over; });
    element.addEventListener("drop", event => {
      if (!dragging || dragging === after || get().disabled) return;
      event.preventDefault();
      delete element.dataset.over;
      get().onDrop(dragging, after);
    });
    gaps.set(after, element);
    return element;
  }

  function initialize(block: Block, node: HTMLElement) {
    node.dataset.visualBlock = block.id;
    for (const anchor of node.querySelectorAll("a[href]")) anchor.removeAttribute("href");
    node.addEventListener("click", () => get().onSelect(block.id));
    node.addEventListener("focusin", () => get().onSelect(block.id));
    const handle = doc.createElement("button");
    handle.type = "button";
    handle.draggable = true;
    handle.dataset.visualDrag = "";
    handle.setAttribute("aria-label", t("Přetáhnout blok", "Drag block"));
    handle.addEventListener("dragstart", event => {
      if (get().disabled) { event.preventDefault(); return; }
      dragging = block.id;
      event.dataTransfer?.setData("text/plain", block.id);
      if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
    });
    handle.addEventListener("dragend", () => {
      dragging = "";
      for (const element of gaps.values()) delete element.dataset.over;
    });
    node.append(handle);

    const fields = editableFields(block);
    for (const element of node.querySelectorAll<HTMLElement>("[data-visual-field]")) {
      const field = fields.find(field => field.key === element.dataset.visualField);
      if (!field) continue;
      element.setAttribute("role", "textbox");
      element.setAttribute("aria-label", t(field.cs, field.en));
      element.setAttribute("aria-multiline", String(Boolean(field.multiline)));
      element.tabIndex = 0;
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
        const latest = get().document.blocks.find(item => item.id === block.id);
        if (latest) element.textContent = adjustedText(latest, field.key);
      });
      element.addEventListener("keydown", event => {
        if (!field.multiline && event.key === "Enter" && !event.isComposing) event.preventDefault();
      });
      element.addEventListener("paste", event => {
        if (get().disabled) return;
        event.preventDefault();
        const input = event.clipboardData?.getData("text/plain") ?? "";
        doc.execCommand("insertText", false, field.multiline ? input : input.replace(/[\r\n]+/g, " "));
        update();
      });
    }

    if (block.type === "text") {
      const element = node.querySelector<HTMLElement>("[data-visual-rich]");
      if (!element) return;
      element.replaceChildren();
      const editor = new Editor({
        element, extensions: [starter], content: block.body, injectCSS: false,
        editable: !get().disabled,
        editorProps: { attributes: { role: "textbox", "aria-label": t("Obsah textového bloku", "Text block content"), "aria-multiline": "true" } },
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

  const initialized = new Set<string>();
  function sync(forceText = false) {
    const { document, selected, disabled, images } = get();
    const ids = new Set(document.blocks.map(block => block.id));
    for (const [id, node] of nodes) {
      if (ids.has(id)) continue;
      editors.get(id)?.destroy();
      if (editors.delete(id)) get().onEditor(id, null);
      initialized.delete(id);
      node.remove();
      gaps.get(id)?.remove();
      gaps.delete(id);
      nodes.delete(id);
    }
    const order: HTMLElement[] = [gap(null)];
    for (const block of document.blocks) {
      let node = nodes.get(block.id);
      if (!node) {
        const template = templates.get(block.type);
        if (!template?.content.firstElementChild) continue;
        node = template.content.firstElementChild.cloneNode(true) as HTMLElement;
        nodes.set(block.id, node);
      }
      if (!initialized.has(block.id)) {
        initialize(block, node);
        initialized.add(block.id);
      }
      const active = selected === block.id;
      node.toggleAttribute("data-active", active);
      const handle = node.querySelector<HTMLButtonElement>("[data-visual-drag]");
      if (handle) handle.hidden = !active || disabled;
      for (const element of node.querySelectorAll<HTMLElement>("[data-visual-field]")) {
        const value = adjustedText(block, element.dataset.visualField ?? "");
        element.contentEditable = disabled ? "false" : "plaintext-only";
        element.setAttribute("aria-readonly", String(disabled));
        if ((forceText || scope.activeElement !== element) && element.textContent !== value) element.textContent = value;
      }
      if (block.type === "text") {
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
      order.push(node, gap(block.id));
    }
    let cursor = root.firstElementChild;
    for (const node of order) {
      if (node.hasAttribute("data-visual-gap")) node.hidden = disabled;
      if (cursor === node) cursor = cursor.nextElementSibling;
      else root.insertBefore(node, cursor);
    }
  }
  const keyboard = (event: KeyboardEvent) => {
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
    disconnect() {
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
    latest.current = props;
    const force = reset.current !== props.resetKey;
    reset.current = props.resetKey;
    session.current?.sync(force);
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
