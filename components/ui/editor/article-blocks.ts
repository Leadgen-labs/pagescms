import { Extension, type Editor, type JSONContent } from "@tiptap/core";
import { Fragment } from "@tiptap/pm/model";
import { Plugin, Selection } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { columnLayouts, newColumns, type ColumnLayout } from "./article-columns";
import { blockIcon, blockPickerCss, closeBlockPicker, toggleBlockPicker } from "./block-picker";
import { dispatchArticleStructure, duplicateArticleBlock, insertArticleBlock, resizeArticleColumns } from "./article-block-operations";

const paragraph = { type: "paragraph" };
const nodes: Record<string, JSONContent> = {
  text: paragraph,
  heading: { type: "heading", attrs: { level: 2 } },
  heading3: { type: "heading", attrs: { level: 3 } },
  code: { type: "codeBlock" },
  separator: { type: "horizontalRule" },
  bullet: { type: "bulletList", content: [{ type: "listItem", content: [paragraph] }] },
  ordered: { type: "orderedList", content: [{ type: "listItem", content: [paragraph] }] },
  quote: { type: "blockquote", content: [paragraph] },
  table: { type: "table", content: ["tableHeader", "tableCell", "tableCell"].map(type => ({
    type: "tableRow", content: Array.from({ length: 3 }, () => ({ type, content: [paragraph] })),
  })) },
  recommendation: { type: "articleRecommendation" },
};

function move(editor: Editor, boundary: number, direction: -1 | 1) {
  const { state } = editor;
  const place = state.doc.resolve(boundary);
  const parent = place.parent;
  const index = place.index() - 1;
  const first = Math.min(index, index + direction);
  const second = first + 1;
  if (first < 0 || second >= parent.childCount) return;
  const before = parent.child(first);
  const after = parent.child(second);
  let start = place.start();
  for (let i = 0; i < first; i++) start += parent.child(i).nodeSize;
  const moved = start + (direction === 1 ? after.nodeSize : 0);
  const transaction = state.tr.replaceWith(start, start + before.nodeSize + after.nodeSize, Fragment.fromArray([after, before]));
  transaction.setSelection(Selection.near(transaction.doc.resolve(moved + 1)));
  dispatchArticleStructure(editor, transaction);
}

type Options = {
  labels: () => { add: string; up: string; down: string; remove: string; duplicate: string; search: string; empty: string; layout: string; choices: Record<string, string> };
  image: (position: () => number | undefined) => void;
};

export function columnChoices() {
  return columnLayouts.map(key => ({ key, label: key.split("-").map(n => n + " %").join(" / ") }));
}

export function openArticleInserter(editor: Editor, anchor: HTMLButtonElement, position: () => number | undefined, options: Options) {
  const pos = position();
  if (!editor.isEditable || pos === undefined) return;
  const menu = options.labels();
  const nested = editor.state.doc.resolve(pos).parent.type.name === "articleColumn";
  const insert = (node: JSONContent) => {
    const target = position();
    if (target !== undefined) insertArticleBlock(editor, target, node);
  };
  toggleBlockPicker(anchor, {
    title: menu.add, search: menu.search, empty: menu.empty,
    choices: Object.entries(menu.choices).filter(([id]) => !nested || id !== "columns").map(([key, label]) => ({ key, label })),
    onChoose(choice) {
      if (choice === "columns") return {
        title: menu.layout, choices: columnChoices(),
        onChoose(layout) { insert(newColumns(layout as ColumnLayout)); },
      };
      if (choice === "image") options.image(position);
      else if (nodes[choice]) insert(nodes[choice]);
    },
  });
}

export const ArticleBlocks = Extension.create<Options>({
  name: "articleBlocks",
  addProseMirrorPlugins() {
    const { editor, options } = this;
    return [new Plugin({
      view(view) {
        const doc = view.dom.ownerDocument;
        const style = doc.createElement("style");
        style.textContent = blockPickerCss;
        doc.head.append(style);
        return { destroy() {
          if (view.dom.contains(doc.activeElement)) closeBlockPicker(doc);
          style.remove();
        } };
      },
      props: {
        decorations(state) {
          if (!editor.isEditable) return null;
          const placements: Decoration[] = [];
          const make = (offset: number, index: number, count: number, key: string, preceding?: string) => Decoration.widget(offset, (view, getPos) => {
            const doc = view.dom.ownerDocument;
            const bar = doc.createElement("div");
            bar.className = "article-block-actions";
            bar.contentEditable = "false";
            const labels = options.labels();
            const position = () => typeof getPos === "function" ? getPos() : undefined;
            const add = doc.createElement("button");
            add.type = "button";
            add.dataset.insertBlock = "";
            add.setAttribute("aria-label", labels.add);
            add.setAttribute("aria-haspopup", "dialog");
            add.setAttribute("aria-expanded", "false");
            add.title = labels.add;
            add.append(blockIcon(doc, "plus"));
            add.addEventListener("click", () => openArticleInserter(editor, add, position, options));
            bar.append(add);
            for (const direction of [-1, 1] as const) {
              if (index < 0 || index + direction < 0 || index + direction >= count) continue;
              const button = doc.createElement("button");
              button.type = "button";
              button.append(blockIcon(doc, direction === -1 ? "up" : "down"));
              button.title = button.ariaLabel = direction === -1 ? labels.up : labels.down;
              button.addEventListener("click", () => {
                const pos = position();
                if (!editor.isEditable || pos === undefined) return;
                move(editor, pos, direction);
              });
              bar.append(button);
            }
            if (index >= 0) {
              const duplicate = doc.createElement("button");
              duplicate.type = "button";
              duplicate.title = duplicate.ariaLabel = labels.duplicate;
              duplicate.append(blockIcon(doc, "duplicate"));
              const previousStart = () => {
                const pos = position();
                if (pos === undefined) return;
                const previous = view.state.doc.resolve(pos).nodeBefore;
                if (previous) return pos - previous.nodeSize;
              };
              duplicate.addEventListener("click", () => {
                const pos = previousStart();
                if (pos !== undefined) duplicateArticleBlock(editor, pos);
              });
              bar.append(duplicate);
              if (preceding === "articleColumns") {
                const layout = doc.createElement("button");
                layout.type = "button";
                layout.title = layout.ariaLabel = labels.layout;
                layout.setAttribute("aria-haspopup", "dialog");
                layout.setAttribute("aria-expanded", "false");
                layout.append(blockIcon(doc, "columns"));
                layout.addEventListener("click", () => toggleBlockPicker(layout, {
                  title: labels.layout, choices: columnChoices(),
                  onChoose(value) {
                    const pos = previousStart();
                    if (pos !== undefined) resizeArticleColumns(editor, pos, value as ColumnLayout);
                  },
                }));
                bar.append(layout);
              }
              const remove = doc.createElement("button");
              remove.type = "button";
              remove.title = remove.ariaLabel = labels.remove;
              remove.append(blockIcon(doc, "remove"));
              remove.addEventListener("click", () => {
                const pos = position();
                if (!editor.isEditable || pos === undefined) return;
                const { state } = view;
                const place = state.doc.resolve(pos);
                const previous = place.nodeBefore;
                if (!previous) return;
                const start = pos - previous.nodeSize;
                const transaction = place.parent.childCount > 1
                  ? state.tr.delete(start, pos) : state.tr.replaceWith(start, pos, state.schema.nodes.paragraph.create());
                transaction.setSelection(Selection.near(transaction.doc.resolve(start)));
                dispatchArticleStructure(editor, transaction);
              });
              bar.append(remove);
            }
            return bar;
          }, {
            key: `article-block-actions-${key}-${index === count - 1}-${preceding ?? ""}`,
            side: -1,
            stopEvent: () => true,
          });
          function collect(parent: typeof state.doc, start: number, key: string) {
            placements.push(make(start, -1, parent.childCount, key + "-start"));
            parent.forEach((node, offset, index) => {
              placements.push(make(start + offset + node.nodeSize, index, parent.childCount, key + "-" + index, node.type.name));
              if (node.type.name !== "articleColumns") return;
              node.forEach((column, colOffset, colIndex) => {
                collect(column, start + offset + 2 + colOffset, key + "-" + index + "c" + colIndex);
              });
            });
          }
          collect(state.doc, 0, "root");
          return DecorationSet.create(state.doc, placements);
        },
      },
    })];
  },
});
