import { Extension, type Editor, type JSONContent } from "@tiptap/core";
import { Fragment } from "@tiptap/pm/model";
import { Plugin, Selection } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

const paragraph = { type: "paragraph" };
const nodes: Record<string, JSONContent> = {
  text: paragraph,
  heading: { type: "heading", attrs: { level: 2 } },
  bullet: { type: "bulletList", content: [{ type: "listItem", content: [paragraph] }] },
  ordered: { type: "orderedList", content: [{ type: "listItem", content: [paragraph] }] },
  quote: { type: "blockquote", content: [paragraph] },
  table: { type: "table", content: ["tableHeader", "tableCell", "tableCell"].map(type => ({
    type: "tableRow", content: Array.from({ length: 3 }, () => ({ type, content: [paragraph] })),
  })) },
  recommendation: { type: "articleRecommendation" },
};

function move(editor: Editor, index: number, direction: -1 | 1) {
  const { state, view } = editor;
  const first = Math.min(index, index + direction);
  const second = first + 1;
  if (first < 0 || second >= state.doc.childCount) return;
  const before = state.doc.child(first);
  const after = state.doc.child(second);
  let start = 0;
  for (let i = 0; i < first; i++) start += state.doc.child(i).nodeSize;
  const moved = start + (direction === 1 ? after.nodeSize : 0);
  const transaction = state.tr.replaceWith(start, start + before.nodeSize + after.nodeSize, Fragment.fromArray([after, before]));
  transaction.setSelection(Selection.near(transaction.doc.resolve(moved + 1)));
  view.dispatch(transaction.scrollIntoView());
  view.focus();
}

type Options = {
  labels: () => { add: string; up: string; down: string; choices: Record<string, string> };
  image: (position: () => number | undefined) => void;
};

export const ArticleBlocks = Extension.create<Options>({
  name: "articleBlocks",
  addProseMirrorPlugins() {
    const { editor, options } = this;
    return [new Plugin({
      props: {
        decorations(state) {
          if (!editor.isEditable) return null;
          const placements: Decoration[] = [];
          const make = (offset: number, index: number) => Decoration.widget(offset, (view, getPos) => {
            const doc = view.dom.ownerDocument;
            const bar = doc.createElement("div");
            bar.className = "article-block-actions";
            bar.contentEditable = "false";
            const labels = options.labels();
            const position = () => typeof getPos === "function" ? getPos() : undefined;
            const select = doc.createElement("select");
            select.setAttribute("aria-label", labels.add);
            select.title = labels.add;
            const initial = doc.createElement("option");
            initial.textContent = "+";
            initial.value = "";
            select.append(initial);
            for (const [key, label] of Object.entries(labels.choices)) {
              const option = doc.createElement("option");
              option.value = key;
              option.textContent = label;
              select.append(option);
            }
            select.addEventListener("change", () => {
              const choice = select.value;
              select.value = "";
              const pos = position();
              if (!editor.isEditable || pos === undefined) return;
              if (choice === "image") options.image(position);
              else if (nodes[choice]) editor.chain().insertContentAt(pos, nodes[choice], { updateSelection: true }).focus().run();
            });
            bar.append(select);
            for (const direction of [-1, 1] as const) {
              if (index < 0 || index + direction < 0 || index + direction >= view.state.doc.childCount) continue;
              const button = doc.createElement("button");
              button.type = "button";
              button.textContent = direction === -1 ? "↑" : "↓";
              button.title = button.ariaLabel = direction === -1 ? labels.up : labels.down;
              button.addEventListener("click", () => {
                const pos = position();
                if (!editor.isEditable || pos === undefined) return;
                move(editor, editor.state.doc.resolve(pos).index() - 1, direction);
              });
              bar.append(button);
            }
            return bar;
          }, {
            key: `article-block-actions-${index}-${index === state.doc.childCount - 1}`,
            side: -1,
            stopEvent: () => true,
          });
          placements.push(make(0, -1));
          state.doc.forEach((node, offset, index) => placements.push(make(offset + node.nodeSize, index)));
          return DecorationSet.create(state.doc, placements);
        },
      },
    })];
  },
});
