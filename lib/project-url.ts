/** Short editorial links use the content repositories in the organization. */
const OWNER = "leadgen-labs-cz";
const PREFIX = "webs-obsah-";
const RESERVED = new Set(["api", "client-onboarding", "admin", "auth", "sign-in", "settings", "_next", "leadgen-labs", OWNER]);
// Keep retired repository sections mapped to the project so they resolve to 404.
const SECTIONS = new Set(["mcp-server", "prehled", "pristupy", "collection", "file", "pages", "scheduled", "media", "configuration", "actions", "cache", "settings", "submissions", "transfer", "stav-webu", "nastaveni-webu", "ai-kredit"]);
const validSlug = (slug: string) => /^[a-z0-9][a-z0-9-]{1,40}$/.test(slug) && !RESERVED.has(slug);

export function publicProjectPath(pathname: string): string {
  const match = pathname.match(/^\/leadgen-labs(?:-cz)?\/webs-obsah-([a-z0-9-]+)\/main(?:\/(.*))?$/i);
  if (!match || !validSlug(match[1].toLowerCase())) return pathname;
  const slug = match[1].toLowerCase();
  const suffix = (match[2] ?? "").replace(/\/$/, "");
  if (!suffix || suffix === "prehled") return "/" + slug;
  return "/" + slug + "/" + (suffix === "collaborators" ? "pristupy" : suffix);
}

export function internalProjectPath(pathname: string): string {
  const match = pathname.match(/^\/([a-z0-9-]+)(?:\/(.*))?$/);
  if (!match || !validSlug(match[1])) return pathname;
  const suffix = (match[2] ?? "").replace(/\/$/, "");
  if (suffix && !SECTIONS.has(suffix.split("/")[0])) return pathname;
  const section = !suffix || suffix === "prehled" ? "prehled" : suffix === "pristupy" ? "collaborators" : suffix;
  return "/" + OWNER + "/" + PREFIX + match[1] + "/main/" + section;
}
