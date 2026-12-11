import { z } from "zod";

const id = z.string().regex(/^[a-z][a-z0-9-]{0,63}$/);
const inboxId = z.string().regex(/^[a-z][a-z0-9_-]{0,63}$/);
const text = z.string().trim().min(1).max(100);
const path = z.string().max(200).regex(/^\/(?!\/)[a-zA-Z0-9/_-]*(?:#[a-zA-Z][a-zA-Z0-9_-]*)?$/);
const steps = z.array(z.object({name:text,nameEn:text.optional(),fields:z.array(text).min(1).max(20),fieldsEn:z.array(text).min(1).max(20).optional()})).min(1).max(12);
export const cmsFormCatalogSchema = z.object({
  website:z.string().url().max(200).optional(),
  items:z.array(z.object({id,name:text,nameEn:text.optional(),mode:z.enum(["template","paldock","booking"]),paths:z.array(path).max(12),inbox:inboxId.optional(),onRejected:id.optional(),simulation:z.object({path,variant:id}).optional(),steps})).max(50).optional(),
});

type ManifestItem = NonNullable<z.infer<typeof cmsFormCatalogSchema>["items"]>[number];
export type CatalogForm = Omit<ManifestItem,"mode"> & {mode: ManifestItem["mode"] | "managed" | "observed"};

export function formDisplayName(id: string, storedName: string | undefined, language: string) {
  if (storedName && storedName !== id) return storedName;
  const known = id === "zadost" || id === "application" ? ["Žádost", "Application"]
    : id === "kontakt" || id === "contact" ? ["Kontakt", "Contact"] : undefined;
  if (known) return known[language === "cs" ? 0 : 1]!;
  const words = id.replace(/[_-]+/g, " ");
  return words.charAt(0).toLocaleUpperCase(language) + words.slice(1);
}

export function catalogWebsiteLink(website: string | undefined, target: string) {
  if (!website || !path.safeParse(target).success) return undefined;
  try {
    const base = new URL(website);
    if (base.protocol !== "https:" || base.username || base.password) return undefined;
    const url = new URL(target, base.origin);
    return url.origin === base.origin ? url.href : undefined;
  } catch { return undefined; }
}

export function catalogSimulationLink(website: string | undefined, simulation: CatalogForm["simulation"]) {
  if (!simulation || !id.safeParse(simulation.variant).success) return undefined;
  const href=catalogWebsiteLink(website,simulation.path);
  if (!href) return undefined;
  const url=new URL(href);
  url.searchParams.set("demo",simulation.variant);
  return url.href;
}

export function formCatalog(raw: unknown, contactEditable: boolean, recorded: {form: string; name: string}[] = []) {
  const parsed = cmsFormCatalogSchema.safeParse(raw);
  const data = parsed.success ? parsed.data : undefined;
  const items = new Map<string,CatalogForm>();
  if (contactEditable) items.set("kontakt",{id:"kontakt",name:"Kontakt",nameEn:"Contact",mode:"managed",paths:["/kontakt/"],inbox:"kontakt",steps:[]});
  for (const form of data?.items ?? []) if (!items.has(form.id)) items.set(form.id,form);
  const represented = new Set([...items.values()].map(item => item.inbox));
  if (contactEditable) represented.add("contact");
  // Keep forms from existing evidence visible until their site declares them, without guessing editability.
  for (const record of recorded) if (!represented.has(record.form) && inboxId.safeParse(record.form).success && !items.has(record.form)) {
    items.set(record.form,{id:record.form,name:record.name||record.form,mode:"observed",paths:[],inbox:record.form,steps:[]});
  }
  return {website:data?.website,items:[...items.values()]};
}
