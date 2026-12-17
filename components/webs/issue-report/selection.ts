import { rectBetween } from "./capture";
import type { ReportRect } from "@/lib/webs/issue-report/contract";

type Point = { x: number; y: number };
type Corner = "start" | "end";
type TouchLabels = { hint: string; use: string; scroll: string; start: string; end: string };

function tappedRegion(point: Point, width: number, height: number) {
  for (const hit of document.elementsFromPoint(point.x, point.y)) {
    if (hit.closest("[data-webs-report-ui]") || hit.matches("html,body")) continue;
    const target = hit.closest("a,button,input,select,textarea,[role=button]") ?? hit;
    const bounds = target.getBoundingClientRect();
    const left = Math.max(0, bounds.left);
    const top = Math.max(0, bounds.top);
    const right = Math.min(width, bounds.right);
    const bottom = Math.min(height, bounds.bottom);
    if (right - left >= 5 && bottom - top >= 5) return rectBetween(left, top, right, bottom);
  }
}

export function selectViewportRegion(
  labels: { hint: string; cancel: string; touch?: TouchLabels },
  onResult: (region?: ReportRect) => void,
) {
  const overlay = document.createElement("div");
  overlay.setAttribute("data-webs-report-ui", "");
  overlay.className = "webs-report-selection";
  overlay.setAttribute("popover", "manual");
  const hint = document.createElement("div");
  hint.className = "webs-report-selection-hint";
  const touch = labels.touch && navigator.maxTouchPoints > 0 ? labels.touch : undefined;
  overlay.classList.toggle("webs-report-touch-selection", Boolean(touch));
  hint.textContent = touch?.hint ?? labels.hint;
  const cancel = document.createElement("button");
  cancel.type = "button";
  cancel.textContent = labels.cancel;
  hint.append(cancel);
  const box = document.createElement("div");
  box.className = "webs-report-selection-box";
  box.hidden = true;
  const surface = document.createElement("div");
  surface.className = "webs-report-selection-surface";
  const use = document.createElement("button");
  use.type = "button";
  use.hidden = true;
  hint.append(use);
  overlay.append(surface, box, hint);
  const handles = new Map<Corner, HTMLButtonElement>();
  if (touch) {
    use.textContent = touch.use;
    const scroll = document.createElement("div");
    scroll.className = "webs-report-selection-scroll";
    scroll.textContent = touch.scroll;
    overlay.append(scroll);
    for (const corner of ["start", "end"] as const) {
      const handle = document.createElement("button");
      handle.type = "button";
      handle.className = "webs-report-selection-handle";
      handle.dataset.corner = corner;
      handle.setAttribute("aria-label", touch[corner]);
      handle.hidden = true;
      handles.set(corner, handle);
      overlay.append(handle);
    }
  }
  document.body.append(overlay);
  try { overlay.showPopover?.(); } catch { /* fixed positioning is sufficient for non-modal pages */ }

  let start: Point | undefined;
  let pointer: number | undefined;
  let selected: ReportRect | undefined;
  let corner: Corner | undefined;
  let disposed = false;
  const width = innerWidth;
  const height = innerHeight;
  const clip = (event: PointerEvent) => ({
    x: Math.min(width, Math.max(0, event.clientX)),
    y: Math.min(height, Math.max(0, event.clientY)),
  });
  const activeRect = (event: PointerEvent) => {
    const to = clip(event);
    return rectBetween(start!.x, start!.y, to.x, to.y);
  };
  function render(region?: ReportRect, adjustable = false) {
    box.hidden = !region;
    use.hidden = !adjustable;
    for (const [key, handle] of handles) {
      handle.hidden = !adjustable;
      if (!region || !adjustable) continue;
      const x = key === "start" ? region.x : region.x + region.width;
      const y = key === "start" ? region.y : region.y + region.height;
      // Keep the grip reachable at viewport boundaries. Dragging uses pointer deltas.
      handle.style.left = `${Math.max(22, Math.min(width - 22, x))}px`;
      handle.style.top = `${Math.max(22, Math.min(height - 22, y))}px`;
    }
    if (region) Object.assign(box.style, {
      left: `${region.x}px`, top: `${region.y}px`, width: `${region.width}px`, height: `${region.height}px`,
    });
  }
  function adjustedRect(event: PointerEvent) {
    const point = clip(event);
    const bounds = selected!;
    const right = bounds.x + bounds.width;
    const bottom = bounds.y + bounds.height;
    const dx = point.x - start!.x;
    const dy = point.y - start!.y;
    return corner === "start"
      ? rectBetween(Math.max(0, Math.min(right - 5, bounds.x + dx)),
        Math.max(0, Math.min(bottom - 5, bounds.y + dy)), right, bottom)
      : rectBetween(bounds.x, bounds.y, Math.min(width, Math.max(bounds.x + 5, right + dx)),
        Math.min(height, Math.max(bounds.y + 5, bottom + dy)));
  }
  function release() {
    start = undefined;
    pointer = undefined;
    corner = undefined;
  }
  function onScroll() {
    if (!touch || start) return complete();
    selected = undefined;
    render();
  }
  function cleanup() {
    if (disposed) return;
    disposed = true;
    overlay.remove();
    window.removeEventListener("keydown", escape, true);
    window.removeEventListener("resize", cancelSelection);
    window.removeEventListener("scroll", onScroll, true);
  }
  function complete(region?: ReportRect) {
    if (disposed) return;
    cleanup();
    onResult(region);
  }
  const cancelSelection = () => complete();
  function escape(event: KeyboardEvent) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopImmediatePropagation();
      complete();
    }
  }

  function begin(event: PointerEvent, grip?: Corner) {
    event.stopPropagation();
    event.preventDefault();
    if (start || event.button !== 0 || !event.isPrimary) return;
    pointer = event.pointerId;
    start = clip(event);
    corner = grip;
    (event.currentTarget as Element).setPointerCapture(pointer);
    if (!grip) render(activeRect(event));
  }
  surface.addEventListener("pointerdown", event => begin(event));
  for (const [key, handle] of handles) handle.addEventListener("pointerdown", event => begin(event, key));
  overlay.addEventListener("pointermove", event => {
    if (!start || event.pointerId !== pointer) return;
    render(corner ? adjustedRect(event) : activeRect(event), Boolean(corner));
  });
  overlay.addEventListener("pointerup", event => {
    event.stopPropagation();
    if (!start || event.pointerId !== pointer) return;
    if (corner) {
      selected = adjustedRect(event);
      release();
      render(selected, true);
      return;
    }
    const region = activeRect(event);
    const tap = labels.touch &&
      Math.hypot(event.clientX - start.x, event.clientY - start.y) < 8;
    release();
    if (tap) {
      // A top-layer popover owns hit testing until it is hidden. Resolve
      // the page element synchronously before restoring the selection UI.
      overlay.style.visibility = "hidden";
      selected = tappedRegion(clip(event), width, height);
      overlay.style.visibility = "";
      if (!touch && selected) return complete(selected);
      render(selected, Boolean(selected));
    } else if (region.width >= 5 && region.height >= 5) {
      complete(region);
    } else {
      render(selected, Boolean(selected));
    }
  });
  overlay.addEventListener("pointercancel", event => {
    if (event.pointerId !== pointer) return;
    if (!touch) return complete();
    release();
    render(selected, Boolean(selected));
  });
  overlay.addEventListener("contextmenu", event => event.preventDefault());
  surface.addEventListener("click", event => { event.preventDefault(); event.stopPropagation(); });
  cancel.addEventListener("click", cancelSelection);
  use.addEventListener("click", () => { if (selected) complete(selected); });
  window.addEventListener("keydown", escape, true);
  window.addEventListener("resize", cancelSelection);
  window.addEventListener("scroll", onScroll, true);
  return cleanup;
}
