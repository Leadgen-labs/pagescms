import { columnChoices } from "@/components/ui/editor/article-blocks";
import type { ColumnLayout } from "@/components/ui/editor/article-columns";
import { blockType, isChildBlock, isRichBlock, spacingOptions, type Block, type Spacing } from "./visual-page-model";
import { type BlockPickerChoice, type BlockPickerField, type BlockPickerStage } from "@/components/ui/editor/block-picker";

type Translate = (cs: string, en: string) => string;
export type TableCell = { row: number; column: number };
export type TableCommand = "add-row" | "remove-row" | "add-column" | "remove-column";
export type CanvasAction =
  | { kind: "table"; command: TableCommand; cell: TableCell }
  | { kind: "table-header"; cell: TableCell }
  | { kind: "spacing"; value: Spacing }
  | { kind: "columns"; value: ColumnLayout }
  | { kind: "field"; field: string; value: string }
  | { kind: "open-media" }
  | { kind: "gallery-move"; index: number; direction: -1 | 1 }
  | { kind: "gallery-remove"; index: number }
  | { kind: "list-item"; index: number }
  | { kind: "rich-format"; format: "bold" | "italic" }
  | { kind: "rich-link"; value: string }
  | { kind: "block-action"; command: "up" | "down" | "duplicate" | "remove" };

export function contextLabel(block: Block, t: Translate) {
  switch (block.type) {
    case "table": return { label: t("Nástroje tabulky", "Table tools"), icon: "table" };
    case "gallery": return { label: t("Nástroje galerie", "Gallery tools"), icon: "gallery" };
    case "photo": return { label: t("Nástroje fotky", "Photo tools"), icon: "image" };
    case "group": return { label: t("Rozestup skupiny", "Group spacing"), icon: "group" };
    case "columns": return { label: t("Nastavení sloupců", "Column settings"), icon: "columns" };
    case "spacer": return { label: t("Výška mezery", "Spacer height"), icon: "spacer" };
    default: {
      const [cs, en] = blockType(block);
      return { label: t(`Nastavení bloku – ${cs}`, `Block settings – ${en}`), icon: "settings" };
    }
  }
}

export function validVisualLink(value: string) {
  const href = value.trim();
  if (!href) return true;
  if (/\s|\\/.test(href)) return false;
  if (/^https?:\/\//i.test(href)) {
    try { return Boolean(new URL(href).hostname); } catch { return false; }
  }
  return /^\/(?!\/)|^#|^(?:mailto:|tel:).+/i.test(href);
}

export function visualContextStage(options: {
  block: Block; t: Translate; select: (action: CanvasAction) => void; cell?: TableCell;
  photoIndex?: number; canUseMedia: boolean; canMoveUp: boolean; canMoveDown: boolean;
  link?: string; bold?: boolean; italic?: boolean;
}): BlockPickerStage {
  const { block, t, select } = options;
  const title = t(...blockType(block));
  const actions = (label: string, choices: BlockPickerChoice[], choose: BlockPickerStage["onChoose"]): BlockPickerStage =>
    ({ title: label, choices, onChoose: choose });
  const key = (key: string, cs: string, en: string, icon = key, disabled = false, checked?: boolean): BlockPickerChoice =>
    ({ key, label: t(cs, en), icon, disabled, checked });
  const more = key("more", "Další možnosti bloku", "More block options", "settings");
  function field(label: string, value: string, max: number, commit: (text: string) => void, href = false): BlockPickerField {
    return { title, field: {
      label, value, max, apply: t("Použít", "Apply"), cancel: t("Zrušit", "Cancel"),
      validate: href ? text => validVisualLink(text) ? undefined : t("Zadejte platnou adresu odkazu.", "Enter a valid link address.") : undefined,
      commit: text => commit(href ? text.trim() : text),
    } };
  }
  const common = [
    key("up", "Posunout nahoru", "Move up", "up", !options.canMoveUp),
    key("down", "Posunout dolů", "Move down", "down", !options.canMoveDown),
    ...(isChildBlock(block) ? [key("duplicate", "Duplikovat blok", "Duplicate block"), key("remove", "Smazat blok", "Remove block")] : []),
  ];
  const moreStage = () => actions(t("Další možnosti bloku", "More block options"), common, choice => {
    if (choice === "up" || choice === "down" || choice === "duplicate" || choice === "remove") select({ kind: "block-action", command: choice });
  });
  function spacingStage(current: Spacing, label: string, includeMore = false) {
    return actions(label, [
      ...Object.entries(spacingOptions).map(([value, name]) => ({ key: value, label: t(...name), icon: "spacer", checked: value === current })),
      ...(includeMore ? [more] : []),
    ], value => {
      if (value === "more") return moreStage();
      if (value === "tight" || value === "normal" || value === "loose") select({ kind: "spacing", value });
    });
  }
  if (block.type === "group" || block.type === "spacer") return spacingStage(
    block.type === "group" ? block.spacing : block.size,
    block.type === "group" ? t("Rozestup mezi bloky", "Block spacing") : t("Výška mezery", "Spacer height"),
    true,
  );
  if (block.type === "columns") return actions(title, [
    key("layout", "Rozložení sloupců", "Column layout", "columns"),
    key("spacing", "Rozestup mezi bloky", "Block spacing", "spacer"), more,
  ], value => {
    if (value === "more") return moreStage();
    if (value === "spacing") return spacingStage(block.spacing ?? "normal", t("Rozestup mezi bloky", "Block spacing"));
    if (value === "layout") return actions(t("Rozložení sloupců", "Column layout"),
      columnChoices().map(choice => ({ ...choice, checked: choice.key === block.layout })), layout => {
        select({ kind: "columns", value: layout as ColumnLayout });
      });
  });
  if (block.type === "table") {
    const row = Math.min(block.rows.length - 1, options.cell?.row ?? 0);
    const column = Math.min(block.rows[0].length - 1, options.cell?.column ?? 0);
    return actions(t(`Tabulka · řádek ${row+1}, sloupec ${column+1}`, `Table · row ${row+1}, column ${column+1}`), [
      key("add-row", "Přidat řádek", "Add row", "plus", block.rows.length >= 30),
      key("add-column", "Přidat sloupec", "Add column", "plus", block.rows[0].length >= 12),
      key("remove-row", "Odstranit řádek", "Remove row", "remove", block.rows.length <= 1 || block.header && row === 0),
      key("remove-column", "Odstranit sloupec", "Remove column", "remove", block.rows[0].length <= 1),
      key("header", "První řádek jako záhlaví", "First row as header", "table", false, block.header),
      key("caption", "Popis tabulky", "Table caption", "edit"), more,
    ], choice => {
      if (choice === "more") return moreStage();
      if (choice === "caption") return field(t("Popis tabulky", "Table caption"), block.caption, 180,
        value => select({ kind: "field", field: "caption", value }));
      if (choice === "header") { select({ kind: "table-header", cell: { row, column } }); return; }
      if (choice === "add-row" || choice === "remove-row" || choice === "add-column" || choice === "remove-column") {
        select({ kind: "table", command: choice, cell: { row, column } });
      }
    });
  }
  if (block.type === "gallery") {
    const index = Math.min(options.photoIndex ?? 0, block.images.length - 1);
    const image = block.images[index];
    return actions(image ? t(`Galerie · fotka ${index+1} z ${block.images.length}`, `Gallery · photo ${index+1} of ${block.images.length}`) : title,
      [key("media", "Přidat fotky", "Add photos", "gallery", !options.canUseMedia),
        ...(image ? [
          key("alt", "Alternativní text", "Alternative text", "edit"),
          key("left", "Posunout fotku doleva", "Move photo left", "left", index === 0),
          key("right", "Posunout fotku doprava", "Move photo right", "right", index === block.images.length - 1),
          key("remove-photo", "Odebrat fotku", "Remove photo", "remove"),
        ] : []), more],
      choice => {
        if (choice === "more") return moreStage();
        if (choice === "media") { select({ kind: "open-media" }); return; }
        if (!image) return;
        if (choice === "alt") return field(t("Alternativní text", "Alternative text"), image.alt, 240,
          value => select({ kind: "field", field: `photo.${index}`, value }));
        if (choice === "left" || choice === "right") select({ kind: "gallery-move", index, direction: choice === "left" ? -1 : 1 });
        if (choice === "remove-photo") select({ kind: "gallery-remove", index });
      });
  }
  if (block.type === "photo") return actions(title, [
    key("media", "Vybrat fotku", "Choose photo", "image", !options.canUseMedia),
    key("alt", "Alternativní text", "Alternative text", "edit"), more,
  ], choice => {
    if (choice === "more") return moreStage();
    if (choice === "alt") return field(t("Alternativní text", "Alternative text"), block.alt, 240,
      value => select({ kind: "field", field: "alt", value }));
    if (choice === "media") select({ kind: "open-media" });
  });
  if (block.type === "button" || block.type === "cta") return actions(title, [
    key("href", "Cíl tlačítka", "Button destination", "link"), more,
  ], choice => choice === "more" ? moreStage() : field(t("Cíl tlačítka", "Button destination"), block.href, 500,
    value => select({ kind: "field", field: "href", value }), true));
  if (block.type === "list") return actions(title, [
    key("item", "Přidat položku", "Add item", "plus", block.items.length >= 30), more,
  ], choice => {
    if (choice === "more") return moreStage();
    select({ kind: "list-item", index: block.items.length - 1 });
  });
  if (isRichBlock(block)) return actions(title, [
    key("bold", "Tučně", "Bold", "bold", false, options.bold),
    key("italic", "Kurzíva", "Italic", "italic", false, options.italic),
    key("link", "Odkaz", "Link", "link"), more,
  ], choice => {
    if (choice === "more") return moreStage();
    if (choice === "link") return field(t("Adresa odkazu", "Link address"), options.link ?? "", 500,
      value => select({ kind: "rich-link", value }), true);
    if (choice === "bold" || choice === "italic") select({ kind: "rich-format", format: choice });
  });
  return moreStage();
}
