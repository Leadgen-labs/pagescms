export const CMS_BRAND = "Mobilut";

export function formatDocumentTitle(title?: string | null) {
  return title ? `${title} | ${CMS_BRAND}` : CMS_BRAND;
}
