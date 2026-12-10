import type { JSONContent } from "@tiptap/core";
import { columnCount, type ColumnLayout } from "@/components/ui/editor/article-columns";

export type Photo = { source: string; digest: string; format: "jpg" | "png" | "webp" };
export type RichDocument = JSONContent & { type: "doc" };
export type Spacing = "tight" | "normal" | "loose";
export type GalleryImage = { image: Photo; alt: string };
export type ChildBlock =
  | { id: string; type: "text"; heading: string; body: RichDocument }
  | { id: string; type: "paragraph"; body: RichDocument }
  | { id: string; type: "heading" | "subheading"; heading: string }
  | { id: string; type: "photo"; image: Photo | null; alt: string; caption: string }
  | { id: string; type: "cta"; heading: string; text: string; label: string; href: string }
  | { id: string; type: "group"; spacing: Spacing; blocks: ChildBlock[] }
  | { id: string; type: "columns"; layout: ColumnLayout; spacing?: Spacing; columns: ChildBlock[][] }
  | { id: string; type: "spacer"; size: Spacing }
  | { id: string; type: "list"; ordered: boolean; items: string[] }
  | { id: string; type: "separator" }
  | { id: string; type: "button"; label: string; href: string }
  | { id: string; type: "gallery"; images: GalleryImage[] }
  | { id: string; type: "table"; caption: string; header: boolean; rows: string[][] };
export type Insertable = ChildBlock["type"] | "orderedList";
export type VisualSlot = { parent: string; column: number } | null;
type MenuItem = { nazev: string; poznamka: string; cena: string };
export type Block =
  | { id: string; type: "intro"; stitek: string; nadpis: string; text: string; tlacitko: string; tlacitkoKontakt: string; hodinyPopisek: string; adresaPopisek: string }
  | { id: string; type: "menu"; title: string; items: MenuItem[] }
  | ChildBlock;
export type PageDocument = { version: 1; blocks: Block[] };
type Field = { key: string; cs: string; en: string; max: number; multiline?: boolean };
export const types: Record<Block["type"], [string, string]> = {
  intro: ["Úvod", "Introduction"],
  menu: ["Nabídka kavárny", "Café menu"],
  text: ["Text s nadpisem", "Text with heading"],
  paragraph: ["Odstavec", "Paragraph"],
  heading: ["Nadpis", "Heading"],
  subheading: ["Podnadpis", "Subheading"],
  photo: ["Fotka", "Photo"],
  cta: ["Výzva s tlačítkem", "Call to action"],
  columns: ["Sloupce", "Columns"],
  group: ["Skupina", "Group"],
  spacer: ["Mezera", "Spacer"],
  list: ["Odrážkový seznam", "Bulleted list"],
  separator: ["Oddělovač", "Separator"],
  button: ["Tlačítko", "Button"],
  gallery: ["Galerie", "Gallery"],
  table: ["Tabulka", "Table"],
};
export const insertable: Insertable[] = ["paragraph", "heading", "subheading", "list", "orderedList", "table", "photo", "gallery",
  "button", "columns", "group", "spacer", "separator", "cta", "text"];
export const blockTypes = { ...types, orderedList: ["Číslovaný seznam", "Numbered list"] as [string, string] };
export const blockType = (block: Block) => block.type === "list" && block.ordered ? blockTypes.orderedList : types[block.type];
export const spacingOptions: Record<Spacing, [string, string]> = {
  tight: ["Malý", "Small"], normal: ["Střední", "Medium"], loose: ["Velký", "Large"],
};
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
  paragraph: [],
  heading: [{ key: "heading", cs: "Nadpis", en: "Heading", max: 180 }],
  subheading: [{ key: "heading", cs: "Podnadpis", en: "Subheading", max: 180 }],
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
  columns: [],
  group: [],
  spacer: [],
  list: [],
  separator: [],
  button: [{ key: "label", cs: "Text tlačítka", en: "Button text", max: 80 },
    { key: "href", cs: "Cíl tlačítka", en: "Button destination", max: 500 }],
  gallery: [],
  table: [{ key: "caption", cs: "Popis tabulky", en: "Table caption", max: 180 }],
};

export const blockSlots = (block: Block): ChildBlock[][] => block.type === "columns" ? block.columns : block.type === "group" ? [block.blocks] : [];
export function branchBlocks(block: Block): Block[] {
  return [block, ...blockSlots(block).flatMap(list => list.flatMap(branchBlocks))];
}
export function allBlocks(document: PageDocument): Block[] {
  return document.blocks.flatMap(branchBlocks);
}

export function blockSlot(document: PageDocument, id: string): VisualSlot {
  for (const block of allBlocks(document)) {
    const column = blockSlots(block).findIndex(list => list.some(child => child.id === id));
    if (column !== -1) return { parent: block.id, column };
  }
  return null;
}

export function slotBlocks(document: PageDocument, slot: VisualSlot): Block[] {
  if (!slot) return document.blocks;
  const parent = allBlocks(document).find(block => block.id === slot.parent);
  return parent ? blockSlots(parent)[slot.column] ?? [] : [];
}

export function hasSlot(document: PageDocument, slot: VisualSlot) {
  if (!slot) return true;
  const block = allBlocks(document).find(block => block.id === slot.parent);
  return Boolean(block && blockSlots(block)[slot.column]);
}
export function isChildBlock(block: Block): block is ChildBlock {
  return block.type !== "intro" && block.type !== "menu";
}

export function isRichBlock(block: Block): block is Extract<ChildBlock, { body: RichDocument }> {
  return block.type === "text" || block.type === "paragraph";
}

export function isEmptyParagraph(block: Block) {
  return block.type === "paragraph" && !block.body.content?.some(paragraph =>
    paragraph.content?.some(node => node.text?.trim()));
}

// Empty writing placeholders belong in a draft, not in the live page or its clean preview.
export function withoutEmptyParagraphs(document: PageDocument): PageDocument {
  const keep = (blocks: Block[]): Block[] => blocks.filter(block => !isEmptyParagraph(block)).map(block => {
    if (block.type === "columns") return { ...block, columns: block.columns.map(list => keep(list).filter(isChildBlock)) };
    if (block.type === "group") return { ...block, blocks: keep(block.blocks).filter(isChildBlock) };
    return block;
  });
  return { ...document, blocks: keep(document.blocks) };
}

export function changeSlot(document: PageDocument, slot: VisualSlot, update: (blocks: Block[]) => Block[]): PageDocument {
  if (!slot) return { ...document, blocks: update(document.blocks) };
  const recurse = (block: Block): Block => {
    const updateList = (list: ChildBlock[], index: number) => block.id === slot.parent && index === slot.column
      ? update(list).filter(isChildBlock) : list.map(recurse).filter(isChildBlock);
    if (block.type === "columns") return { ...block, columns: block.columns.map(updateList) };
    if (block.type === "group") return { ...block, blocks: updateList(block.blocks, 0) };
    return block;
  };
  return { ...document, blocks: document.blocks.map(recurse) };
}

export function layoutFits(blocks: Block[], depth = 0): boolean {
  return depth <= 4 && blocks.every(block => blockSlots(block).every(list => layoutFits(list, depth + 1)));
}

export function photosIn(block: Block): Photo[] {
  return block.type === "photo" && block.image ? [block.image] : block.type === "gallery" ? block.images.map(item => item.image) : [];
}

export function cloneBlock(block: ChildBlock): ChildBlock {
  const id = crypto.randomUUID();
  if (block.type === "columns") return { ...block, id, columns: block.columns.map(list => list.map(cloneBlock)) };
  if (block.type === "group") return { ...block, id, blocks: block.blocks.map(cloneBlock) };
  return { ...block, id };
}

export function editableFields(block: Block): Field[] {
  const fields = blockFields[block.type];
  if (block.type === "list") return block.items.map((_, i) => ({ key: `item.${i}`, cs: `Položka ${i+1}`, en: `Item ${i+1}`, max: 500 }));
  if (block.type === "gallery") return block.images.map((_, i) => ({ key: `photo.${i}`, cs: `Popis obrázku ${i+1}`, en: `Image ${i+1} description`, max: 240 }));
  if (block.type === "table") return [...fields, ...block.rows.flatMap((row, i) => row.map((_, j) => ({
    key: `cell.${i}.${j}`, cs: `Řádek ${i+1}, sloupec ${j+1}`, en: `Row ${i+1}, column ${j+1}`, max: 500,
  })))];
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
  const [kind, i, j] = key.split(".");
  if (block.type === "list" && kind === "item") return block.items[Number(i)] ?? "";
  if (block.type === "gallery" && kind === "photo") return block.images[Number(i)]?.alt ?? "";
  if (block.type === "table" && kind === "cell") return block.rows[Number(i)]?.[Number(j)] ?? "";
  const slot = block.type === "menu" ? menuField(key) : null;
  if (block.type === "menu" && slot) return block.items[slot.index]?.[slot.field] ?? "";
  const value = block[key as keyof Block];
  return typeof value === "string" ? value : "";
}

export function updateTextValue(block: Block, key: string, value: string): Block {
  const [kind, i, j] = key.split(".");
  if (block.type === "list" && kind === "item") return { ...block, items: block.items.map((item, k) => k === Number(i) ? value : item) };
  if (block.type === "gallery" && kind === "photo") return { ...block, images: block.images.map((item, k) => k === Number(i) ? { ...item, alt: value } : item) };
  if (block.type === "table" && kind === "cell") return { ...block, rows: block.rows.map((row, k) => k === Number(i)
    ? row.map((cell, l) => l === Number(j) ? value : cell) : row) };
  const slot = block.type === "menu" ? menuField(key) : null;
  if (block.type === "menu" && slot) {
    return { ...block, items: block.items.map((item, index) => index === slot.index ? { ...item, [slot.field]: value } : item) };
  }
  return { ...block, [key]: value };
}

export function createBlock(type: Insertable, layout: ColumnLayout = "50-50"): Block {
  const id = crypto.randomUUID();
  switch (type) {
    case "text": return { id, type, heading: "", body: { type: "doc", content: [{ type: "paragraph" }] } };
    case "paragraph": return { id, type, body: { type: "doc", content: [{ type: "paragraph" }] } };
    case "heading":
    case "subheading": return { id, type, heading: "" };
    case "photo": return { id, type, image: null, alt: "", caption: "" };
    case "cta": return { id, type, heading: "", text: "", label: "", href: "" };
    case "columns": return { id, type, layout, columns: Array.from({ length: columnCount(layout) }, () => []) };
    case "group": return { id, type, spacing: "normal", blocks: [] };
    case "spacer": return { id, type, size: "normal" };
    case "list":
    case "orderedList": return { id, type: "list", ordered: type === "orderedList", items: [""] };
    case "separator": return { id, type };
    case "button": return { id, type, label: "", href: "" };
    case "gallery": return { id, type, images: [] };
    case "table": return { id, type, caption: "", header: true, rows: [["", ""], ["", ""]] };
  }
}

export function serialize(document: PageDocument | undefined) {
  return JSON.stringify(document);
}

export function hasContent(document: PageDocument) {
  return allBlocks(document).every(block => {
    if (block.type === "columns") return block.columns.some(column => column.length > 0);
    if (block.type === "group") return block.blocks.length > 0;
    if (block.type === "list") return block.items.some(item => item.trim());
    if (block.type === "table") return block.rows.some(row => row.some(cell => cell.trim()));
    if (block.type === "button") return Boolean(block.label.trim() && block.href.trim());
    if (block.type === "gallery") return block.images.length > 0 && block.images.every(item => item.alt.trim());
    if (block.type === "spacer" || block.type === "separator") return true;
    if (block.type === "photo") return Boolean(block.image && block.alt.trim());
    if (block.type === "cta") return Boolean(block.heading.trim() && block.label.trim() && block.href.trim());
    if (block.type === "heading" || block.type === "subheading") return Boolean(block.heading.trim());
    if (isRichBlock(block)) return Boolean(block.type === "text" && block.heading.trim()) || Boolean(block.body.content?.some(
      paragraph => paragraph.content?.some(node => node.text?.trim()),
    ));
    if (block.type === "menu") return Boolean(block.title.trim()) && block.items.every(item => item.nazev.trim());
    return blockFields.intro.every(field => field.key === "stitek" || textValue(block, field.key).trim());
  });
}
