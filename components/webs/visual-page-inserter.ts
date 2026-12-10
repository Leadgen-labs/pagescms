import { columnChoices } from "@/components/ui/editor/article-blocks";
import { toggleBlockPicker } from "@/components/ui/editor/block-picker";
import type { ColumnLayout } from "@/components/ui/editor/article-columns";
import { allBlocks, blockTypes, insertable, photosIn, type Insertable, type PageDocument, type VisualSlot } from "./visual-page-model";

type Insert = (type: Insertable, after: string | null, slot: VisualSlot, layout?: ColumnLayout) => void;
const icons = { paragraph: "paragraph", heading: "heading", subheading: "heading3", photo: "image", cta: "recommendation",
  list: "bullet", orderedList: "ordered", button: "recommendation" } as const;

export function openVisualInserter(anchor: HTMLElement, document: PageDocument, after: string | null, slot: VisualSlot,
  t: (cs: string, en: string) => string, insert: Insert, slash?: { literal: () => void; restoreFocus: () => void }) {
  const blocks = allBlocks(document);
  const atBlockLimit = blocks.length - (slash ? 1 : 0) >= 36;
  const atPhotoLimit = blocks.flatMap(photosIn).length >= 8;
  toggleBlockPicker(anchor, {
    title: t("Přidat blok", "Add block"), search: t("Hledat bloky", "Search blocks"),
    empty: t("Žádné odpovídající bloky", "No matching blocks"),
    choices: [...insertable.map(type => ({
      key: type, icon: icons[type as keyof typeof icons], label: t(...blockTypes[type]),
      disabled: atBlockLimit || (type === "photo" || type === "gallery") && atPhotoLimit,
    })), ...(slash ? [{ key: "literal-slash", icon: "paragraph", label: t("Vložit lomítko jako text", "Insert slash as text") }] : [])],
    onChoose(key) {
      if (key === "literal-slash") { slash?.literal(); return; }
      if (key === "columns") return {
        title: t("Vyberte rozložení sloupců", "Choose column layout"), choices: columnChoices(),
        onChoose(layout) { insert("columns", after, slot, layout as ColumnLayout); },
      };
      insert(key as Insertable, after, slot);
    },
  }, slash?.restoreFocus);
}
