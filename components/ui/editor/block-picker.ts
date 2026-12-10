const paths: Record<string, string> = {
  plus: "M12 5v14M5 12h14", up: "m6 11 6-6 6 6M12 5v14", down: "m6 13 6 6 6-6M12 5v14",
  remove: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 10v7m4-7v7",
  duplicate: "M9 8h11v12H9zM15 5V3H4v12h2",
  code: "m9 6-6 6 6 6m6-12 6 6-6 6",
  separator: "M4 12h16",
  spacer: "M4 4h16M4 20h16m5-9 3-3 3 3m-6 2 3 3 3-3",
  group: "M3 5h18v14H3zM7 9h10m-10 4h7",
  gallery: "M3 7h15v14H3zM7 3h14v14M3 17l5-5 5 5 2-2 3 3",
  left: "M19 12H5m7-7-7 7 7 7", right: "M5 12h14m-7-7 7 7-7 7",
  edit: "m4 16 11-11 4 4L8 20H4v-4Zm9-9 4 4",
  link: "M10 13l4-4M7 15l-2 2a3 3 0 0 0 4 4l4-4m-2-2 4-4m-4-4 4-4a3 3 0 0 1 4 4l-2 2",
  bold: "M6 4h7a4 4 0 0 1 0 8H6Zm0 8h8a4 4 0 0 1 0 8H6Z",
  italic: "M15 4 9 20M10 4h10M4 20h10",
  settings: "M4 7h16M4 17h16m-11-3v6m6-16v6",
  heading3: "M4 5v14M13 5v14M4 12h9M17 8h4l-3 4h3v6h-4",
  text: "M4 5h16M4 10h16M4 15h16M4 20h10", heading: "M5 5v14M15 5v14M5 12h10M19 19h2",
  paragraph: "M13 5v14m4-14v14M8 5h12M13 13H8a4 4 0 0 1 0-8",
  bullet: "M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01",
  ordered: "M9 6h11M9 12h11M9 18h11M4 4v4M3 8h2M3 12c2-2 4 0 0 3h3",
  quote: "M10 6H5v7h5l-3 5M19 6h-5v7h5l-3 5",
  image: "M3 4h18v16H3zM3 16l5-5 5 5 3-3 5 5M15 8h.01",
  table: "M3 4h18v16H3zM3 9h18M3 14h18M9 4v16M15 4v16",
  recommendation: "M4 4h16v16H4zM8 9h8M8 14h5",
  columns: "M3 4h18v16H3zM12 4v16", "50-50": "M3 4h18v16H3zM12 4v16",
  "33-67": "M3 4h18v16H3zM9 4v16", "67-33": "M3 4h18v16H3zM15 4v16",
  "33-33-33": "M3 4h18v16H3zM9 4v16M15 4v16",
};

export function blockIcon(doc: Document, name: string) {
  const svg = doc.createElementNS("http://www.w3.org/2000/svg", "svg");
  for (const [key, value] of Object.entries({ viewBox: "0 0 24 24", width: "18", height: "18", fill: "none",
    stroke: "currentColor", "stroke-width": "1.75", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" })) {
    svg.setAttribute(key, value);
  }
  const path = doc.createElementNS(svg.namespaceURI, "path");
  path.setAttribute("d", paths[name] ?? paths.text);
  svg.append(path);
  return svg;
}

export const blockPickerCss = `
  .cms-block-picker { box-sizing:border-box; position:fixed; z-index:100; margin:0; inset:auto; padding:.75rem;
    width:min(19rem,calc(100vw - 24px)); max-height:calc(100vh - 24px); overflow:auto;
    border:1px solid var(--border,#b6c1ce); border-radius:.625rem; background:var(--popover,#fff);
    color:var(--popover-foreground,#172c45); box-shadow:0 6px 20px rgb(15 23 42 / .16);
    font:500 .875rem/1.35 var(--font-sans,system-ui),sans-serif; text-align:start; }
  .cms-block-picker:not(:popover-open) { display:none; }
  .cms-block-picker__title { display:block; margin:0 0 .45rem; font-weight:650; }
  .cms-block-picker__search { width:100%; box-sizing:border-box; border:1px solid var(--border,#b6c1ce);
    color:inherit; background:transparent; border-radius:.375rem; padding:.5rem .625rem; font:inherit; margin-bottom:.5rem; }
  .cms-block-picker__choices { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:.25rem; }
  .cms-block-picker__choices button { display:flex; text-align:start; align-items:center; gap:.45rem; min-height:2.5rem;
    padding:.3rem .4rem; border:0; border-radius:.375rem; cursor:pointer; color:inherit; background:transparent; font:inherit; }
  .cms-block-picker__choices svg { flex:none; }
  .cms-block-picker__choices button:hover { background:var(--accent,#eaf1fa); color:var(--accent-foreground,#172c45); }
  .cms-block-picker :focus-visible { outline:2px solid var(--ring,#2563eb); outline-offset:1px; }
  .cms-block-picker__choices button:disabled { opacity:.5; cursor:default; }
  .cms-block-picker__choices button[aria-pressed=true] { background:var(--accent,#eaf1fa); box-shadow:inset 0 0 0 1px var(--ring,#2563eb); }
  .cms-block-picker__empty { grid-column:1 / -1; margin:.25rem 0; }
  .cms-block-picker__field label { display:block; margin-bottom:.35rem; }
  .cms-block-picker__field-actions { display:flex; flex-wrap:wrap; gap:.375rem; justify-content:flex-end; }
  .cms-block-picker__field-actions button { min-height:2rem; padding:.3rem .6rem; border:1px solid var(--border,#b6c1ce);
    border-radius:.375rem; color:inherit; background:transparent; font:inherit; cursor:pointer; }
  .cms-block-picker__field-actions .cms-block-picker__apply { background:var(--primary,#1b476e); color:var(--primary-foreground,#fff); }
  .cms-block-picker__error { color:var(--destructive,#a02118); margin:0 0 .45rem; }
`;

export type BlockPickerChoice = { key: string; label: string; disabled?: boolean; icon?: string; checked?: boolean };
export type BlockPickerStage = { title: string; search?: string; empty?: string; choices: BlockPickerChoice[];
  onChoose: (key: string) => BlockPickerStage | BlockPickerField | void };
export type BlockPickerField = { title: string; field: { label: string; value: string; max: number; apply: string; cancel: string;
  validate?: (value: string) => string | undefined; commit: (value: string) => void } };

let count = 0;
const openPickers = new WeakMap<Document, { anchor: HTMLElement; close: () => void }>();
const normalized = (value: string) => value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

export function toggleBlockPicker(anchor: HTMLElement, first: BlockPickerStage, restoreFocus = () => anchor.focus({ preventScroll: true })) {
  const doc = anchor.ownerDocument;
  const root = anchor.getRootNode();
  const win = doc.defaultView!;
  const previous = openPickers.get(doc);
  const wasOpen = previous?.anchor === anchor;
  previous?.close();
  if (wasOpen) return;
  const unavailable = () => anchor.matches(":disabled,[contenteditable=false]") || !anchor.isConnected;
  if (unavailable()) return;
  const panel = doc.createElement("div");
  panel.className = "cms-block-picker";
  panel.id = "cms-block-picker-" + ++count;
  panel.setAttribute("popover", "manual");
  panel.setAttribute("role", "dialog");
  anchor.setAttribute("aria-controls", panel.id);
  if (anchor.tagName === "BUTTON") anchor.setAttribute("aria-expanded", "true");
  const lifecycle = new AbortController();
  const signal = lifecycle.signal;
  const observer = new MutationObserver(() => {
    if (unavailable() || !anchor.getClientRects().length) close();
  });
  let visibilityFrame = 0;
  function close(focus = false) {
    if (signal.aborted) return;
    if (anchor.tagName === "BUTTON") anchor.setAttribute("aria-expanded", "false");
    anchor.removeAttribute("aria-controls");
    lifecycle.abort();
    observer.disconnect();
    win.cancelAnimationFrame(visibilityFrame);
    panel.remove();
    openPickers.delete(doc);
    if (focus && !unavailable()) restoreFocus();
  }
  function place() {
    const box = anchor.getBoundingClientRect();
    const height = doc.documentElement.clientHeight;
    const width = doc.documentElement.clientWidth;
    if (!box.width || box.bottom < 0 || box.top > height) { close(); return; }
    const below = height - box.bottom - 12;
    const above = box.top - 12;
    const natural = panel.scrollHeight + 2;
    const down = natural + 6 <= below || below >= above;
    panel.style.maxHeight = Math.max(0, (down ? below : above) - 6) + "px";
    panel.style.left = Math.max(12, Math.min(box.left, width - panel.offsetWidth - 12)) + "px";
    panel.style.top = (down ? box.bottom + 6 : box.top - panel.offsetHeight - 6) + "px";
  }
  function render(stage: BlockPickerStage | BlockPickerField) {
    panel.replaceChildren();
    panel.setAttribute("aria-label", stage.title);
    const title = doc.createElement("strong");
    title.className = "cms-block-picker__title";
    title.textContent = stage.title;
    panel.append(title);
    if ("field" in stage) {
      const { field } = stage;
      const form = doc.createElement("div");
      form.className = "cms-block-picker__field";
      const label = doc.createElement("label");
      const input = doc.createElement("input");
      input.className = "cms-block-picker__search";
      input.id = panel.id + "-field";
      input.value = field.value;
      input.maxLength = field.max;
      label.htmlFor = input.id;
      label.textContent = field.label;
      const error = doc.createElement("p");
      error.className = "cms-block-picker__error";
      error.id = input.id + "-error";
      error.setAttribute("role", "alert");
      error.hidden = true;
      input.setAttribute("aria-describedby", error.id);
      const actions = doc.createElement("div");
      actions.className = "cms-block-picker__field-actions";
      const cancel = doc.createElement("button");
      cancel.type = "button";
      cancel.textContent = field.cancel;
      cancel.addEventListener("click", () => close(true));
      const submit = doc.createElement("button");
      submit.type = "button";
      submit.className = "cms-block-picker__apply";
      submit.textContent = field.apply;
      actions.append(cancel, submit);
      form.append(label, input, error, actions);
      panel.append(form);
      function apply() {
        const message = field.validate?.(input.value);
        if (message) {
          error.textContent = message;
          error.hidden = false;
          input.setAttribute("aria-invalid", "true");
          place();
          input.focus({ preventScroll: true });
          return;
        }
        field.commit(input.value);
        close(panel.matches(":focus-within"));
      }
      // The visual surface deliberately disables native form submission.
      submit.addEventListener("click", apply);
      input.addEventListener("keydown", event => {
        if (event.key !== "Enter" || event.isComposing) return;
        event.preventDefault();
        apply();
      });
      place();
      input.focus({ preventScroll: true });
      input.select();
      return;
    }
    const { choices, onChoose, empty: emptyMessage } = stage;
    const input = stage.search ? doc.createElement("input") : null;
    if (input) {
      input.type = "search";
      input.className = "cms-block-picker__search";
      input.placeholder = stage.search!;
      input.setAttribute("aria-label", stage.search!);
      panel.append(input);
      input.addEventListener("input", populate);
    }
    const grid = doc.createElement("div");
    grid.className = "cms-block-picker__choices";
    panel.append(grid);
    function populate() {
      grid.replaceChildren();
      const filter = normalized(input?.value.trim() ?? "");
      for (const choice of choices.filter(item => normalized(item.label).includes(filter))) {
        const button = doc.createElement("button");
        button.type = "button";
        button.disabled = Boolean(choice.disabled);
        if (choice.checked !== undefined) button.setAttribute("aria-pressed", String(choice.checked));
        button.append(blockIcon(doc, choice.icon ?? choice.key), doc.createTextNode(choice.label));
        button.addEventListener("click", () => {
          const next = onChoose(choice.key);
          if (next) render(next);
          else close(panel.matches(":focus-within"));
        });
        grid.append(button);
      }
      if (!grid.childElementCount) {
        const empty = doc.createElement("p");
        empty.className = "cms-block-picker__empty";
        empty.setAttribute("role", "status");
        empty.textContent = emptyMessage ?? "";
        grid.append(empty);
      }
      place();
    }
    populate();
    (input ?? grid.querySelector("button:not(:disabled)"))?.focus({ preventScroll: true });
  }
  ((root as ShadowRoot).host ? root as ShadowRoot : doc.body).append(panel);
  panel.showPopover();
  openPickers.set(doc, { anchor, close });
  doc.addEventListener("pointerdown", event => {
    const path = event.composedPath();
    if (!path.includes(panel) && !path.includes(anchor)) close();
  }, { capture: true, signal });
  doc.addEventListener("focusin", event => {
    const path = event.composedPath();
    if (!path.includes(panel) && !path.includes(anchor)) close();
  }, { capture: true, signal });
  panel.addEventListener("keydown", event => {
    if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); close(true); }
    if (event.key === "Enter" && !event.isComposing && (event.target as HTMLInputElement).type === "search") {
      event.preventDefault();
      panel.querySelector<HTMLButtonElement>(".cms-block-picker__choices button:not(:disabled)")?.click();
      return;
    }
    if (event.key === "Tab") {
      const controls = Array.from(panel.querySelectorAll<HTMLElement>("input, button:not(:disabled)"));
      const index = controls.indexOf(event.target as HTMLElement);
      if (controls.length && (event.shiftKey ? index === 0 : index === controls.length - 1)) {
        event.preventDefault();
        controls[event.shiftKey ? controls.length - 1 : 0].focus();
      }
    }
    if (!["ArrowDown", "ArrowUp"].includes(event.key) || (event.target as HTMLInputElement).tagName === "INPUT"
      && (event.target as HTMLInputElement).type !== "search") return;
    const options = Array.from(panel.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"));
    if (!options.length) return;
    const index = options.indexOf(event.target as HTMLButtonElement);
    const next = index < 0 ? (event.key === "ArrowDown" ? 0 : options.length - 1)
      : (index + (event.key === "ArrowDown" ? 1 : -1) + options.length) % options.length;
    event.preventDefault();
    options[next].focus();
  }, { signal });
  doc.addEventListener("scroll", place, { capture: true, signal });
  win.addEventListener("resize", place, { signal });
  win.visualViewport?.addEventListener("resize", place, { signal });
  observer.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ["hidden", "disabled", "contenteditable"] });
  render(first);
  // Let a newly mounted mobile keyboard settle before measuring again.
  visibilityFrame = win.requestAnimationFrame(() => { if (!signal.aborted) place(); });
}

export function closeBlockPicker(doc: Document) {
  openPickers.get(doc)?.close();
}
