"use client";

import type { Editor } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import { NodeSelection } from "@tiptap/pm/state";
import { useEditorState } from "@tiptap/react";
import { Code, Columns2, Heading, Image, List, ListOrdered, Minus, PanelTop, Pilcrow, Quote, Table } from "lucide-react";
import { useUi } from "@/components/use-ui";
import { BlockOutline, type OutlineItem } from "./block-outline";
import { moveArticleBlock, selectArticleBlock } from "./article-block-operations";

export function ArticleOutline({ editor, onClose }: { editor: Editor; onClose: () => void }) {
  const ui = useUi();
  const { doc, selection } = useEditorState({ editor, selector: ({ editor }) => ({
    doc: editor.state.doc, selection: editor.state.selection,
  }), equalityFn: (before, after) => Boolean(before && after && before.doc === after.doc && before.selection.eq(after.selection)) });
  let selected: string | undefined;
  const details = {
    paragraph: ["Text", Pilcrow], heading: ["Heading", Heading], image: ["Image", Image], horizontalRule: ["Separator", Minus],
    bulletList: ["Bulleted list", List], orderedList: ["Numbered list", ListOrdered], blockquote: ["Quote", Quote],
    codeBlock: ["Code block", Code], table: ["Table", Table], articleRecommendation: ["Recommendation", PanelTop],
    articleColumn: ["Column", Columns2], articleColumns: ["Columns", Columns2],
  } as const;
  function collect(parent: Node, start: number): OutlineItem[] {
    const items: OutlineItem[] = [];
    parent.forEach((node, offset, index) => {
      const pos = start + offset;
      const id = String(pos);
      if (selection instanceof NodeSelection ? selection.from === pos : selection.from > pos && selection.from < pos + node.nodeSize) selected = id;
      const kind = node.type.name as keyof typeof details;
      const [name, Icon] = details[kind] ?? details.paragraph;
      const container = ["articleColumns", "articleColumn"].includes(kind);
      const caption = kind === "articleColumn" ? ui(name) + " " + (index + 1)
        : container ? ui(name) : node.attrs.alt || node.attrs.heading || node.textContent;
      const nodeLabel = kind === "heading" ? ui("Heading " + node.attrs.level) : ui(name);
      items.push({
        id, label: nodeLabel, detail: typeof caption === "string" ? caption.trim().slice(0, 100) : undefined,
        icon: <Icon />, isContainer: kind === "articleColumn", movable: kind !== "articleColumn",
        children: container ? collect(node, pos + 1) : undefined,
      });
    });
    return items;
  }
  const items = collect(doc, 0);
  return <BlockOutline items={items} selected={selected} revision={doc} onClose={onClose} disabled={!editor.isEditable}
    labels={{
      title: ui("Block list"), close: ui("Close block list"), move: ui("Move selected block"), cancel: ui("Cancel move"),
      destination: ui("Choose a destination block or column"), rejected: ui("The block cannot be moved there"), empty: ui("No blocks yet"),
      placement: ui("Placement relative to target"), before: ui("Before target"), after: ui("After target"),
    }}
    onSelect={id => selectArticleBlock(editor, Number(id))}
    onMove={(source, target, side) => moveArticleBlock(editor, Number(source), Number(target), side)} />;
}
