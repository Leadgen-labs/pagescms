const articlePathPattern = /^blog\/([a-z]{2}(?:-[a-z]{2})?)\/[^/\\\p{Cc}]+\.md$/u;
const editorialPagePathPattern = /^stranky\/redakcni\/([a-z]{2}(?:-[a-z]{2})?)\/[a-z0-9]+(?:-[a-z0-9]+)*\.json$/;

export function editorialCollectionInfo(name: string) {
  const match = /^(blog|redakcni-stranky)-([a-z]{2}(?:-[a-z]{2})?)$/.exec(name);
  if (!match) return null;
  return { page: match[1] === "redakcni-stranky", locale: match[2] };
}

export function editorialCollection(repo: string, branch: string, name: string, path?: string) {
  return repo.toLowerCase().startsWith("webs-obsah-")
    && branch === "main"
    && Boolean(editorialCollectionInfo(name))
    && (!path || editorialEntryPath(path, name));
}

export function editorialArticlePath(path: string, name?: string) {
  const locale = path.match(articlePathPattern)?.[1];
  return Boolean(locale && (!name || name === `blog-${locale}`));
}

export function editorialEntryPath(path: string, name?: string) {
  const locale = path.match(editorialPagePathPattern)?.[1];
  return locale ? !name || name === `redakcni-stranky-${locale}` : editorialArticlePath(path, name);
}

export const articleRevisionPattern = /^[0-9a-f]{32}$/;

export type ArticleReceipt = {
  state: "pending" | "draft" | "scheduled" | "live" | "archived";
  publishedAt: string | null;
  previewUrl: string | null;
  publicUrl: string | null;
};

const pragueDateFormat = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Prague",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function pragueDateTime(date = new Date()) {
  return pragueDateFormat.format(date).replace(" ", "T");
}
