import { internalProjectPath } from "@/lib/project-url";
import {
  REPORT_IMAGE_BASE64_MAX, REPORT_IMAGE_EDGE_MAX, reportComponents, reportHtmlTags,
} from "@/lib/webs/issue-report/contract";
import type { ReportContext, ReportRect } from "@/lib/webs/issue-report/contract";

const sections: Record<string, ReportContext["screen"]> = {
  prehled: "overview", media: "media", file: "file", submissions: "submissions",
  collaborators: "access", configuration: "configuration", actions: "actions",
  cache: "cache", transfer: "transfer",
};

export function captureScreen(path: string, repo: string): ReportContext["screen"] | undefined {
  const [owner, name, branch, section, ...tail] = internalProjectPath(path).toLowerCase().replace(/\/$/, "").split("/").slice(1);
  if (!owner || !["leadgen-labs", "leadgen-labs-cz"].includes(owner) || name !== repo.toLowerCase() || branch !== "main") return;
  if (section === "collection") {
    if (tail.length === 1 && tail[0]) return "collection";
    if ((tail.length === 2 && tail[1] === "new") || (tail.length === 3 && tail[1] === "edit" && tail[2])) return "entry";
    return;
  }
  if (!section) return "overview";
  if ((section === "media" || section === "file") && tail.length === 1 && tail[0]) return sections[section];
  if (!tail.length && section !== "media" && section !== "file" && Object.hasOwn(sections, section)) return sections[section];
}

export const rectBetween = (x: number, y: number, endX: number, endY: number): ReportRect => {
  const left = Math.floor(Math.min(x, endX));
  const top = Math.floor(Math.min(y, endY));
  return { x: left, y: top, width: Math.ceil(Math.max(x, endX)) - left, height: Math.ceil(Math.max(y, endY)) - top };
};

function structuralSelector(element: Element) {
  const segments: string[] = [];
  let current = element;
  while (current !== document.body) {
    const parent = current.parentElement;
    if (!parent || segments.length === 12) return;
    const position = Array.prototype.indexOf.call(parent.children, current) + 1;
    if (position < 1 || position > 9999) return;
    // Tags and ordinal positions are enough to find the element on this build.
    const tag = reportHtmlTags.find(value => value === current.localName) ?? "";
    segments.unshift(tag + ":nth-child(" + position + ")");
    current = parent;
  }
  return ["body", ...segments].join(" > ");
}

export function readContext(screen: ReportContext["screen"], build: string, region?: ReportRect, preview?: ReportContext["preview"]): ReportContext {
  const ua = navigator.userAgent;
  const browser = /Edg/i.test(ua) ? "Edge" : /Firefox|FxiOS/i.test(ua) ? "Firefox" :
    /Chrome|CriOS/i.test(ua) ? "Chrome" : /Safari/i.test(ua) ? "Safari" : "Other";
  let element: ReportContext["element"];
  if (region) {
    const hits = document.elementsFromPoint(region.x + region.width / 2, region.y + region.height / 2);
    for (const hit of hits) {
      if (hit.closest("[data-webs-report-ui]")) continue;
      const anchor = hit.closest("[data-webs-report-component],[role=menu],[role=dialog],button,a,input" +
        (preview ? ",header,nav,main,section,footer,form" : "") ) ?? hit;
      const declared = anchor.getAttribute("data-webs-report-component");
      const role = anchor.getAttribute("role");
      const component = reportComponents.find(value => value === declared) ??
        (role === "menu" || role === "dialog" ? role : anchor.matches("button,a,input") ? "control" :
          anchor.matches("header") ? "header" : "content");
      const target = preview ? hit.closest("h1,h2,h3,h4,h5,h6,p,li,button,a,img,input,textarea,select,svg,video,iframe") ?? anchor : anchor;
      const tag = preview ? reportHtmlTags.find(value => value === target.localName) : undefined;
      const bounds = target.getBoundingClientRect();
      const left = Math.max(0, bounds.left);
      const top = Math.max(0, bounds.top);
      const right = Math.min(innerWidth, bounds.right);
      const bottom = Math.min(innerHeight, bounds.bottom);
      if (right > left && bottom > top) {
        const selector = preview ? structuralSelector(target) : undefined;
        element = { component, bounds: rectBetween(left, top, right, bottom), ...(tag ? { tag } : {}), ...(selector ? { selector } : {}) };
      }
      break;
    }
  }
  return {
    screen, build, browser, preview, time: new Date().toISOString(), region, element,
    viewport: { width: innerWidth, height: innerHeight, scrollX: Math.round(scrollX), scrollY: Math.round(scrollY) },
  };
}

const privateElements = [
  "input", "textarea", "select", "option", "[contenteditable]", "[data-webs-report-sensitive]",
  "img", "picture", "svg", "canvas", "video", "audio", "iframe", "object", "embed",
].join(",");

// Only these static interface labels can retain their original characters.
// Repository names, editor text, menu data, submissions and arbitrary DOM text
// are masked even if a CMS component lacks a sensitivity annotation.
const safeLabels = new Set([
  "Přehled", "Overview", "Obsah", "Content", "Média", "Media", "Přístupy", "Access",
  "Nastavení", "Settings", "Akce", "Actions", "Formuláře a poptávky", "Forms and leads",
  "Zavřít", "Close", "Zrušit", "Cancel", "Uložit", "Save", "Nápověda", "Help",
  "Export a import", "Export and import", "Nový článek", "New article",
]);

function textIsSafe(node: Text, preservePublicCopy: boolean, publicContent?: PublicPreview) {
  const parent = node.parentElement;
  return Boolean(parent && !parent.closest(privateElements) &&
    ((!parent.closest("form,[data-webs-report-sensitive]") && publicContent?.text.has(node.data.trim())) ||
      (preservePublicCopy && parent.closest("[data-webs-report-public-copy]")) ||
      (parent.closest("[data-webs-report-component=sidebar], [data-webs-report-component=header], button, [role=menuitem]") &&
        safeLabels.has(node.textContent?.trim() ?? ""))));
}

function publicPreviewImage(element: Element) {
  if (element.localName !== "img" ||
      element.hasAttribute("srcset") || element.closest("picture,form,[data-webs-report-sensitive]")) return false;
  const source = element.getAttribute("src");
  return Boolean(source && /^\/_astro\/[a-z0-9_-]+\.[a-z0-9_-]{8,}\.(?:avif|jpe?g|png|webp)$/i.test(source));
}

type PublicPreview = { text: Set<string>; images: Set<string> };

async function publicPreviewContent(): Promise<PublicPreview> {
  const content: PublicPreview = { text: new Set(), images: new Set() };
  try {
    const response = await fetch(location.origin + location.pathname, {
      credentials: "omit", redirect: "error", signal: AbortSignal.timeout(4000),
    });
    if (!response.ok || !response.headers.get("content-type")?.startsWith("text/html")) return content;
    const html = await response.text();
    const source = document.createElement("template");
    source.innerHTML = html;
    const walker = document.createTreeWalker(source.content, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement;
      const copy = node.textContent?.trim();
      if (copy && parent && !parent.closest(privateElements + ",form,script,style,noscript,template")) {
        content.text.add(copy);
      }
    }
    for (const image of source.content.querySelectorAll("img")) {
      const src = image.getAttribute("src");
      if (src && publicPreviewImage(image)) content.images.add(src);
    }
  } catch { /* The existing conservative masking still applies. */ }
  return content;
}

function rectangles(preservePublicCopy: boolean, publicContent?: PublicPreview) {
  const masks: DOMRect[] = [];
  for (const element of document.querySelectorAll(privateElements)) {
    if (!element.closest("[data-webs-report-ui]") && !(publicPreviewImage(element) && publicContent?.images.has(element.getAttribute("src") ?? ""))) {
      masks.push(...element.getClientRects());
    }
  }
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node as Text;
    if (!text.textContent?.trim() || text.parentElement?.closest("style,script,[data-webs-report-ui]") || textIsSafe(text, preservePublicCopy, publicContent)) continue;
    const range = document.createRange();
    range.selectNodeContents(text);
    masks.push(...range.getClientRects());
  }
  return masks;
}

const colorProperties = [
  "color", "background-color", "border-top-color", "border-right-color",
  "border-bottom-color", "border-left-color", "outline-color", "text-decoration-color",
];

function normalizeColors(clone: Document) {
  const pixels = clone.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const win = clone.defaultView;
  if (!pixels || !win) throw new Error("Capture colors unavailable");
  const normalized = new Map<string, string>();
  for (const node of clone.querySelectorAll<HTMLElement>("html, body, body *")) {
    if (!node.style) continue;
    const computed = win.getComputedStyle(node);
    const changes = colorProperties.flatMap(property => {
      const value = computed.getPropertyValue(property);
      if (!/^(?:oklch|oklab|lch|lab|color|color-mix|hwb)\(/.test(value)) return [];
      if (!normalized.has(value)) {
        pixels.clearRect(0, 0, 1, 1);
        pixels.fillStyle = value;
        pixels.fillRect(0, 0, 1, 1);
        const [red, green, blue, alpha] = pixels.getImageData(0, 0, 1, 1).data;
        normalized.set(value, `rgba(${red}, ${green}, ${blue}, ${alpha / 255})`);
      }
      return [[property, normalized.get(value)!]];
    });
    for (const [property, value] of changes) node.style.setProperty(property, value, "important");
  }
}

export const loadRenderer = () => import("html2canvas");

export async function captureRegion(region: ReportRect, viewport: ReportContext["viewport"], preservePublicCopy = false, customerPreview = false) {
  const [{ default: renderer }, publicContent] = await Promise.all([
    loadRenderer(), customerPreview ? publicPreviewContent() : undefined,
  ]);
  if (innerWidth !== viewport.width || innerHeight !== viewport.height ||
      Math.round(scrollX) !== viewport.scrollX || Math.round(scrollY) !== viewport.scrollY ||
      (visualViewport && Math.abs(visualViewport.scale - 1) > 0.01)) throw new Error("Viewport changed");
  const rawX = scrollX;
  const rawY = scrollY;
  const masks = rectangles(preservePublicCopy, publicContent);
  const scale = Math.min(devicePixelRatio || 1, 2, REPORT_IMAGE_EDGE_MAX / Math.max(region.width, region.height));
  const canvas = await renderer(document.documentElement, {
    x: rawX + region.x, y: rawY + region.y, width: region.width, height: region.height,
    scrollX: rawX, scrollY: rawY, windowWidth: viewport.width, windowHeight: viewport.height,
    backgroundColor: "#ffffff", scale, allowTaint: false, useCORS: false, logging: false,
    ignoreElements: element => element.matches("[data-webs-report-ui], iframe,object,embed"),
    onclone(clone) {
      const walker = clone.createTreeWalker(clone.body, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const text = node as Text;
        if (text.parentElement?.closest("style,script") || textIsSafe(text, preservePublicCopy, publicContent)) continue;
        text.data = text.data.replace(/\S/g, "\u00a0");
      }
      // Retain already public, fingerprinted images on the reviewed website. CMS field content stays masked.
      for (const node of clone.querySelectorAll("[data-webs-capture-image]")) node.removeAttribute("data-webs-capture-image");
      if (publicContent) for (const image of clone.images) {
        if (publicPreviewImage(image) && publicContent.images.has(image.getAttribute("src") ?? "")) {
          image.setAttribute("data-webs-capture-image", "");
        }
      }
      const style = clone.createElement("style");
      style.textContent = `
        * { background-image: none !important; mask-image: none !important;
          border-image: none !important; list-style-image: none !important; text-shadow: none !important;
          box-shadow: none !important; animation: none !important; transition: none !important; }
        *::before, *::after, *::marker { content: none !important; }
        :is(${privateElements}):not([data-webs-capture-image]) { visibility: hidden !important; opacity: 0 !important; }
      `;
      clone.head.appendChild(style);
      normalizeColors(clone);
    },
  });
  const pixels = canvas.getContext("2d");
  if (!pixels || !canvas.width || !canvas.height) throw new Error("Capture unavailable");
  pixels.resetTransform();
  pixels.fillStyle = "#000";
  for (const mask of masks) {
    if (!mask.width || !mask.height) continue;
    const left = Math.floor((mask.left - region.x - 2) * scale);
    const top = Math.floor((mask.top - region.y - 2) * scale);
    const right = Math.ceil((mask.right - region.x + 2) * scale);
    const bottom = Math.ceil((mask.bottom - region.y + 2) * scale);
    pixels.fillRect(left, top, right - left, bottom - top);
  }
  return canvas;
}

function opaqueCanvas(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const pixels = canvas.getContext("2d", { alpha: false });
  if (!pixels || !width || !height) throw new Error("Image unavailable");
  pixels.fillStyle = "#fff";
  pixels.fillRect(0, 0, width, height);
  return { canvas, pixels };
}

export async function uploadedImage(file: File) {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 12_000_000) throw new Error("Image unsupported");
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, REPORT_IMAGE_EDGE_MAX / Math.max(bitmap.width, bitmap.height));
    const { canvas, pixels } = opaqueCanvas(Math.max(1, Math.round(bitmap.width * scale)), Math.max(1, Math.round(bitmap.height * scale)));
    pixels.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    bitmap.close();
  }
}

export function flatten(source: HTMLCanvasElement) {
  let canvas = source;
  for (let attempt = 0; attempt < 10; attempt++) {
    const png = canvas.toDataURL("image/png").split(",")[1];
    if (png && png.length <= REPORT_IMAGE_BASE64_MAX) return png;
    const next = opaqueCanvas(Math.max(1, Math.floor(canvas.width * 0.75)), Math.max(1, Math.floor(canvas.height * 0.75)));
    next.pixels.drawImage(canvas, 0, 0, next.canvas.width, next.canvas.height);
    canvas = next.canvas;
  }
  throw new Error("Image too large");
}
