/** Editorial URLs use the file stem, not the human-facing title. */
export function contentSlug(path: string): string {
  const stem = path.split("/").pop()?.replace(/\.[^.]+$/, "") ?? "";
  if (/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(stem)) return stem;
  return stem.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}
