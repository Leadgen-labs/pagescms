export type SiteNavigation = { url: string; defaultLocale: string; routes: string[] };

export function websiteUrl(value: unknown) {
  const url = typeof value === "string" ? URL.parse(value) : null;
  return url && (url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password ? url : null;
}

export function staticPageUrl(navigation: SiteNavigation | undefined, file: string | undefined) {
  const site = websiteUrl(navigation?.url);
  const match = file?.match(/^stranky\/([a-z]{2}(?:-[a-z]{2})?)\/([a-z0-9][a-z0-9_-]*(?:\/[a-z0-9][a-z0-9_-]*)*)\.json$/);
  if (!site || !navigation || !match || match[2] === "spolecne") return null;
  const locale = match[1];
  const page = match[2].replace(/(?:^|\/)index$/, "");
  const prefix = locale === navigation.defaultLocale ? "" : `/${locale}`;
  const path = `${prefix}/${page ? `${page}/` : ""}`;
  return navigation.routes.includes(path) ? new URL(path, site).href : null;
}

export function openAnnotations(path?: string) {
  window.dispatchEvent(new CustomEvent("webs-open-chat", { detail: { annotations: true, path } }));
}
