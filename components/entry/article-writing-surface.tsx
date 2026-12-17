"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Globe2, PanelTop } from "lucide-react";
import { useConfig } from "@/contexts/config-context";
import { useLanguage } from "@/contexts/language-context";
import { fetchArticleAppearance } from "@/lib/webs/article-appearance";

function readAppearance(frame: HTMLIFrameElement) {
  const doc = frame.contentDocument;
  const view = frame.contentWindow;
  if (!doc || !view) return null;
  const body = doc.querySelector("[data-editorial-site-body]");
  const title = [...doc.querySelectorAll("h1")].find(node => node.textContent?.includes("WEBSTOKEN_TITLE"));
  const lead = [...doc.querySelectorAll("p")].find(node => node.textContent?.includes("WEBSTOKEN_DESCRIPTION"));
  if (!body || !title) return null;
  const result: Record<string, string> = {};
  function sample(name: string, element: Element | null | undefined) {
    if (!element || !view) return;
    const styles = view.getComputedStyle(element);
    for (const property of ["font-family", "font-size", "font-weight", "line-height", "letter-spacing", "color"]) {
      result["--article-site-" + name + "-" + property] = styles.getPropertyValue(property);
    }
  }
  sample("title", title);
  sample("lead", lead);
  sample("body", body);
  sample("heading", doc.querySelector("[data-editorial-site-heading]"));
  sample("link", doc.querySelector("[data-editorial-site-link]"));
  for (let ancestor: Element | null = body; ancestor; ancestor = ancestor.parentElement) {
    const color = view.getComputedStyle(ancestor).backgroundColor;
    if (color && color !== "rgba(0, 0, 0, 0)" && color !== "transparent") {
      result["--article-site-background"] = color;
      break;
    }
  }
  const measure = body.getBoundingClientRect().width;
  if (measure > 0) result["--article-site-width"] = Math.round(measure) + "px";
  return result as CSSProperties;
}

function importFonts(frame: HTMLIFrameElement) {
  const doc = frame.contentDocument;
  if (!doc) return () => {};
  const faces: FontFace[] = [];
  for (const sheet of doc.styleSheets) {
    let rules;
    try { rules = sheet.cssRules; } catch { continue; }
    for (const rule of rules) {
      if (rule.type !== CSSRule.FONT_FACE_RULE) continue;
      const { style } = rule as CSSFontFaceRule;
      const family = style.getPropertyValue("font-family").replace(/^["']|["']$/g, "");
      const base = new URL(sheet.href ?? doc.baseURI);
      let safe = true;
      const source = style.getPropertyValue("src").replace(/url\((["']?)(.*?)\1\)/g, (_, __, raw) => {
        try {
          const url = new URL(raw, base);
          if (url.protocol !== "https:" || url.origin !== base.origin) { safe = false; return ""; }
          return "url(" + JSON.stringify(url.href) + ")";
        } catch { safe = false; return ""; }
      });
      if (!family || !source || !safe) continue;
      try {
        const face = new FontFace(family, source, {
          weight: style.getPropertyValue("font-weight") || "normal",
          style: style.getPropertyValue("font-style") || "normal",
          unicodeRange: style.getPropertyValue("unicode-range") || "U+0-10FFFF",
        });
        document.fonts.add(face);
        faces.push(face);
      } catch { /* The website's fallback font family still applies. */ }
    }
  }
  return () => { for (const face of faces) document.fonts.delete(face); };
}

export function ArticleWritingSurface({ locale, page, children }: { locale: string; page?: boolean; children: ReactNode }) {
  const { config } = useConfig();
  const { t } = useLanguage();
  const [enabled, setEnabled] = useState(false);
  const [html, setHtml] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const [appearance, setAppearance] = useState<CSSProperties | null>(null);
  const cleanup = useRef<() => void>(() => {});
  useEffect(() => {
    if (!enabled || !config) return;
    const controller = new AbortController();
    fetchArticleAppearance(config, locale, controller.signal)
      .then(result => {
        if (controller.signal.aborted) return;
        if (!result) setError(true);
        else setHtml(result);
      }).catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [enabled, config, locale]);
  useEffect(() => () => cleanup.current(), []);

  function load(frame: HTMLIFrameElement) {
    cleanup.current();
    const initial = readAppearance(frame);
    if (!initial) { setError(true); return; }
    setAppearance(initial);
    const releaseFonts = importFonts(frame);
    const observer = new ResizeObserver(() => setAppearance(readAppearance(frame)));
    observer.observe(frame);
    cleanup.current = () => { observer.disconnect(); releaseFonts(); };
  }
  function chooseWebsiteMode(useWebsite: boolean) {
    if (enabled === useWebsite) return;
    if (!useWebsite) { cleanup.current();setHtml(null);setAppearance(null); }
    setError(false);
    setEnabled(useWebsite);
  }

  return <section className="editorial-manuscript relative min-w-0 rounded-xl border bg-card px-4 py-4 text-card-foreground shadow-xs sm:px-5 sm:py-5"
    aria-labelledby="article-writing-title" data-site-appearance={enabled && appearance ? "" : undefined} style={enabled ? appearance ?? undefined : undefined}>
    <h2 id="article-writing-title" className="sr-only">{page ? t("Obsah stránky", "Page content") : t("Obsah článku", "Article content")}</h2>
    <div className="mb-4 flex flex-wrap items-center gap-2" role="group" aria-label={t("Jak chcete psát", "Writing mode")}>
      <Button size="sm" type="button" variant={!enabled ? "secondary" : "ghost"} aria-pressed={!enabled} onClick={() => chooseWebsiteMode(false)}><PanelTop aria-hidden="true" />{t("Formulář", "Form")}</Button>
      <Button size="sm" type="button" variant={enabled ? "secondary" : "ghost"} aria-pressed={enabled} onClick={() => chooseWebsiteMode(true)}><Globe2 aria-hidden="true" />{t("Ve vzhledu webu", "In website style")}</Button>
      {enabled && !appearance && <span role="status" className="text-sm text-muted-foreground">{error
        ? t("Šablona webu není dostupná.", "Website template unavailable.")
        : t("Načítá se vzhled webu…", "Loading website appearance…")}</span>}
    </div>
    <div className="article-writing-column w-full space-y-5">{children}</div>
    {enabled && html && <iframe srcDoc={html} sandbox="allow-same-origin" referrerPolicy="no-referrer" tabIndex={-1}
      aria-hidden="true" title={t("Šablona článku", "Article template")}
      className="pointer-events-none invisible absolute inset-x-0 top-0 h-px w-full border-0" onLoad={event => load(event.currentTarget)} />}
  </section>;
}
