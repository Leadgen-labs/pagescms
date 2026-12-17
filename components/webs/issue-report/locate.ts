import type { ReportContext } from "@/lib/webs/issue-report/contract";

export function locateReport(context: ReportContext, original: boolean) {
  const { region, viewport, element } = context;
  const selector = element?.selector;
  const target = selector && /^body(?: > [a-z0-9]*:nth-child\([1-9]\d{0,3}\)){1,12}$/.test(selector) ?
    document.querySelector(selector) : null;
  const sameViewport = viewport.width === innerWidth && viewport.height === innerHeight;
  const exactRegion = original && region && (sameViewport || !target) ? region : undefined;
  if (!exactRegion && !target?.getClientRects().length) return false;

  if (exactRegion) {
    window.scrollTo({
      left: viewport.scrollX + exactRegion.x + exactRegion.width / 2 - innerWidth / 2,
      top: viewport.scrollY + exactRegion.y + exactRegion.height / 2 - innerHeight / 2,
      behavior: "instant",
    });
  } else {
    target?.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
  }
  const bounds = exactRegion ? {
    x: viewport.scrollX + exactRegion.x - scrollX, y: viewport.scrollY + exactRegion.y - scrollY,
    width: exactRegion.width, height: exactRegion.height,
  } : target!.getBoundingClientRect();
  const left = Math.max(2, bounds.x);
  const top = Math.max(2, bounds.y);
  const width = Math.min(innerWidth - 2, bounds.x + bounds.width) - left;
  const height = Math.min(innerHeight - 2, bounds.y + bounds.height) - top;
  if (width <= 0 || height <= 0) return false;
  document.querySelector(".webs-report-highlight")?.remove();
  const highlight = document.createElement("div");
  highlight.dataset.websReportUi = "";
  highlight.className = "webs-report-highlight";
  highlight.setAttribute("aria-hidden", "true");
  Object.assign(highlight.style, { left: left + "px", top: top + "px", width: width + "px", height: height + "px" });
  document.body.append(highlight);
  const controller = new AbortController();
  const clear = () => { highlight.remove(); controller.abort(); };
  // The initial scroll event can be dispatched on the next frame.
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const options = { signal: controller.signal, once: true, capture: true };
    window.addEventListener("scroll", clear, options);
    window.addEventListener("resize", clear, options);
  }));
  setTimeout(clear, 2800);
  return true;
}
