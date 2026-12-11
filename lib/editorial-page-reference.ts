const pagePath = /^stranky\/redakcni\/[a-z]{2}(?:-[a-z]{2})?\/([a-z0-9]+(?:-[a-z0-9]+)*)\.json$/;
const validId = /^(?:legacy-[a-z0-9]+(?:-[a-z0-9]+)*|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/;

export function editorialPageIdentity(path: string, value: unknown): string | undefined {
  const slug = pagePath.exec(path)?.[1];
  if (!slug || slug.length > 100) return undefined;
  const id = value && typeof value === "object" && "page_id" in value ? value.page_id : undefined;
  return typeof id === "string" && id.length <= 107 && validId.test(id) ? id : `legacy-${slug}`;
}
