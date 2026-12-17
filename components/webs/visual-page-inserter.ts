import { columnChoices } from "@/components/ui/editor/article-blocks";
import { toggleBlockPicker } from "@/components/ui/editor/block-picker";
import type { ColumnLayout } from "@/components/ui/editor/article-columns";
import { allBlocks, insertable, types, type Insertable, type PageDocument, type VisualSlot } from "./visual-page-model";

type Insert = (type: Insertable, after: string | null, slot: VisualSlot, layout?: ColumnLayout) => void;
const icons = { paragraph: "paragraph", heading: "heading", subheading: "heading3", photo: "image", cta: "recommendation" } as const;

export function openVisualInserter(anchor: HTMLButtonElement, document: PageDocument, after: string | null, slot: VisualSlot,
  t: (cs: string, en: string) => string, insert: Insert) {
  const blocks = allBlocks(document);
  toggleBlockPicker(anchor, {
    title: t("Přidat blok", "Add block"), search: t("Hledat bloky", "Search blocks"),
    empty: t("Žádné odpovídající bloky", "No matching blocks"),
    choices: insertable.filter(type => !slot || type !== "columns").map(type => ({
      key: type, icon: icons[type as keyof typeof icons], label: t(...types[type]),
      disabled: blocks.length >= 36 || type === "photo" && blocks.filter(block => block.type === "photo").length >= 8,
    })),
    onChoose(key) {
      if (key === "columns") return {
        title: t("Vyberte rozložení sloupců", "Choose column layout"), choices: columnChoices(),
        onChoose(layout) { insert("columns", after, slot, layout as ColumnLayout); },
      };
      insert(key as Insertable, after, slot);
    },
  });
}
