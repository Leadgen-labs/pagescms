import type { JSONContent } from "@tiptap/core";

export type Photo = { source: string; digest: string; format: "jpg" | "png" | "webp" };
export type RichDocument = JSONContent & { type: "doc" };
export type Insertable = "text" | "photo" | "cta";
type MenuItem = { nazev: string; poznamka: string; cena: string };
export type Block =
  | { id: string; type: "intro"; stitek: string; nadpis: string; text: string; tlacitko: string; tlacitkoKontakt: string; hodinyPopisek: string; adresaPopisek: string }
  | { id: string; type: "menu"; title: string; items: MenuItem[] }
  | { id: string; type: "text"; heading: string; body: RichDocument }
  | { id: string; type: "photo"; image: Photo | null; alt: string; caption: string }
  | { id: string; type: "cta"; heading: string; text: string; label: string; href: string };
export type PageDocument = { version: 1; blocks: Block[] };
type Field = { key: string; cs: string; en: string; max: number; multiline?: boolean };
export const types: Record<Block["type"], [string, string]> = {
  intro: ["Úvod", "Introduction"],
  menu: ["Nabídka kavárny", "Café menu"],
  text: ["Text", "Text"],
  photo: ["Fotka", "Photo"],
  cta: ["Výzva s tlačítkem", "Call to action"],
};
export const insertable: Insertable[] = ["text", "photo", "cta"];
export const blockFields: Record<Block["type"], Field[]> = {
  intro: [
    { key: "stitek", cs: "Text nad nadpisem", en: "Text above the heading", max: 120 },
    { key: "nadpis", cs: "Hlavní nadpis", en: "Main heading", max: 180 },
    { key: "text", cs: "Text pod nadpisem", en: "Introduction", max: 1500, multiline: true },
    { key: "tlacitko", cs: "Tlačítko k nabídce", en: "Menu button", max: 80 },
    { key: "tlacitkoKontakt", cs: "Tlačítko kontakt", en: "Contact button", max: 80 },
    { key: "hodinyPopisek", cs: "Popisek otevírací doby", en: "Opening hours label", max: 80 },
    { key: "adresaPopisek", cs: "Popisek adresy", en: "Address label", max: 80 },
  ],
  menu: [{ key: "title", cs: "Nadpis nabídky", en: "Menu heading", max: 180 }],
  text: [{ key: "heading", cs: "Nadpis bloku", en: "Block heading", max: 180 }],
  photo: [
    { key: "caption", cs: "Popisek fotky", en: "Photo caption", max: 300 },
    { key: "alt", cs: "Alternativní text", en: "Alternative text", max: 240 },
  ],
  cta: [
    { key: "heading", cs: "Nadpis výzvy", en: "Call to action heading", max: 180 },
    { key: "text", cs: "Doplňující text", en: "Supporting text", max: 1500, multiline: true },
    { key: "label", cs: "Text tlačítka", en: "Button text", max: 80 },
    { key: "href", cs: "Cíl tlačítka", en: "Button destination", max: 500 },
  ],
};

export function editableFields(block: Block): Field[] {
  const fields = blockFields[block.type];
  if (block.type !== "menu") return fields;
  return [...fields, ...block.items.flatMap((_, index) => [
    { key: `item.${index}.nazev`, cs: `Název položky ${index + 1}`, en: `Item ${index + 1} name`, max: 120 },
    { key: `item.${index}.poznamka`, cs: `Popis položky ${index + 1}`, en: `Item ${index + 1} description`, max: 240 },
    { key: `item.${index}.cena`, cs: `Cena položky ${index + 1}`, en: `Item ${index + 1} price`, max: 80 },
  ])];
}

function menuField(key: string) {
  const match = /^item\.(\d+)\.(nazev|poznamka|cena)$/.exec(key);
  return match ? { index: Number(match[1]), field: match[2] as keyof MenuItem } : null;
}

export function textValue(block: Block, key: string) {
  const slot = block.type === "menu" ? menuField(key) : null;
  if (block.type === "menu" && slot) return block.items[slot.index]?.[slot.field] ?? "";
  const value = block[key as keyof Block];
  return typeof value === "string" ? value : "";
}

export function updateTextValue(block: Block, key: string, value: string): Block {
  const slot = block.type === "menu" ? menuField(key) : null;
  if (block.type === "menu" && slot) {
    return { ...block, items: block.items.map((item, index) => index === slot.index ? { ...item, [slot.field]: value } : item) };
  }
  return { ...block, [key]: value };
}

export function createBlock(type: Insertable): Block {
  const id = crypto.randomUUID();
  switch (type) {
    case "text": return { id, type, heading: "", body: { type: "doc", content: [{ type: "paragraph" }] } };
    case "photo": return { id, type, image: null, alt: "", caption: "" };
    case "cta": return { id, type, heading: "", text: "", label: "", href: "" };
  }
}

export function serialize(document: PageDocument | undefined) {
  return JSON.stringify(document);
}

export function hasContent(document: PageDocument) {
  return document.blocks.every(block => {
    if (block.type === "photo") return Boolean(block.image && block.alt.trim());
    if (block.type === "cta") return Boolean(block.heading.trim() && block.label.trim() && block.href.trim());
    if (block.type === "text") return Boolean(block.heading.trim()) || Boolean(block.body.content?.some(
      paragraph => paragraph.content?.some(node => node.text?.trim()),
    ));
    if (block.type === "menu") return Boolean(block.title.trim()) && block.items.every(item => item.nazev.trim());
    return blockFields.intro.every(field => field.key === "stitek" || textValue(block, field.key).trim());
  });
}
