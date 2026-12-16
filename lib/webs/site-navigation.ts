export type SiteNavigation = { url: string; defaultLocale: string; routes: string[] };

export function websiteUrl(value: unknown) {
  const url = typeof value === "string" ? URL.parse(value) : null;
  return url && (url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password ? url : null;
}

// do5minut uses these imported source names in its Astro route files.
// home-sections.json is shared by several routes and is not a page source.
const legacyStaticRoutes: Record<string, string> = {
  "odeslani-zadosti-puvodni": "odeslani-zadosti",
  "kontakt-puvodni": "kontakt",
  "informace-o-cookies-puvodni": "informace-o-cookies",
  "ochrana-osobnich-udaju-puvodni": "ochrana-osobnich-udaju",
  "o-nas-puvodni": "o-nas",
  "toto-je-prazdna-stranka-puvodni": "toto-je-prazdna-stranka",
};

// These Astro templates explicitly render their text through md(). Other
// legacy page fields remain plain or structured as declared by the site.
export function legacyMarkdownPageBody(repo: string, file?: string) {
  return repo === "webs-obsah-do5minut" && (
    file === "stranky/cs/informace-o-cookies-puvodni.json" ||
    file === "stranky/cs/ochrana-osobnich-udaju-puvodni.json"
  ) ? "text" : undefined;
}

export function staticPageUrl(navigation: SiteNavigation | undefined, file: string | undefined, repo?: string) {
  const site = websiteUrl(navigation?.url);
  const match = file?.match(/^stranky\/([a-z]{2}(?:-[a-z]{2})?)\/([a-z0-9][a-z0-9_-]*(?:\/[a-z0-9][a-z0-9_-]*)*)\.json$/);
  if (!site || !navigation || !match || ["spolecne", "home-sections"].includes(match[2])) return null;
  const locale = match[1];
  const source = match[2];
  const mapped = repo === "webs-obsah-do5minut" && locale === "cs" && Object.hasOwn(legacyStaticRoutes, source)
    ? legacyStaticRoutes[source] : source;
  const routeSource = repo === "webs-obsah-do5minut" && locale === "cs"
    ? mapped.replace(/^migrace\//, "") : mapped;
  const page = routeSource.replace(/(?:^|\/)index$/, "");
  const prefix = locale === navigation.defaultLocale ? "" : `/${locale}`;
  const path = `${prefix}/${page ? `${page}/` : ""}`;
  return navigation.routes.some(route => route === path || route + "/" === path) ? new URL(path, site).href : null;
}

export function annotationPath(path?: string) {
  if (!path || !/^\/(?!\/)/.test(path) || path.includes("\\")) return undefined;
  const parsed = URL.parse(path, "https://page.invalid");
  return parsed?.origin === "https://page.invalid" ? parsed.pathname.replace(/\/+$/, "") || "/" : undefined;
}

export function annotationReviewUrl(value?: string) {
  const url = websiteUrl(value);
  if (!url) return;
  url.hash = "annotations";
  return url.href;
}

export function openAnnotations(path?: string, reviewUrl?: string, source?: string) {
  window.dispatchEvent(new CustomEvent("webs-open-chat", { detail: { annotations: true, path, reviewUrl, source } }));
}
