import { Node, type JSONContent, type MarkdownToken } from "@tiptap/core";

export const columnLayouts = ["50-50", "33-67", "67-33", "33-33-33"] as const;
export type ColumnLayout = typeof columnLayouts[number];
const validLayout = (value: unknown): value is ColumnLayout => columnLayouts.some(layout => layout === value);
export const columnCount = (layout: ColumnLayout) => layout === "33-33-33" ? 3 : 2;
export function reshapeColumns<T>(original: readonly T[], index: number, action: "add" | "remove", empty: () => T, merge: (left: T, right: T) => T) {
  const columns = [...original];
  if (index < 0 || index >= columns.length) return columns;
  if (action === "add" && columns.length === 2) columns.splice(index + 1, 0, empty());
  if (action === "remove" && columns.length === 3) {
    const first = Math.max(0, index - 1);
    columns.splice(first, 2, merge(columns[first], columns[first + 1]));
  }
  return columns;
}
const paragraph = { type: "paragraph" };
let lexingColumnContent = false;

export function newColumns(layout: ColumnLayout): JSONContent {
  return { type: "articleColumns", attrs: { layout }, content: Array.from({ length: columnCount(layout) },
    () => ({ type: "articleColumn", content: [paragraph] })) };
}

export const ArticleColumn = Node.create({
  name: "articleColumn",
  content: "(paragraph | heading | bulletList | orderedList | blockquote | image | table | articleRecommendation | codeBlock | horizontalRule)+",
  isolating: true,
  parseHTML: () => [{ tag: "div[data-article-column]" }],
  renderHTML: () => ["div", { "data-article-column": "" }, 0],
});

export const ArticleColumns = Node.create({
  name: "articleColumns",
  group: "block",
  content: "articleColumn{2,3}",
  isolating: true,
  defining: true,
  addAttributes: () => ({ layout: { default: "50-50", rendered: false } }),
  parseHTML: () => [{ tag: "div[data-article-columns]", getAttrs(element) {
    const layout = element.getAttribute("data-article-columns");
    return validLayout(layout) ? { layout } : false;
  } }],
  renderHTML: ({ node }) => ["div", { "data-article-columns": node.attrs.layout }, 0],
  markdownTokenName: "websColumns",
  markdownTokenizer: {
    name: "websColumns",
    level: "block",
    start: ":::webs-columns",
    tokenize(source, _tokens, lexer) {
      if (lexingColumnContent) return;
      const match = /^:::webs-columns[ \t]*\r?\n([^\r\n]+)\r?\n:::[ \t]*(?:\r?\n|$)/.exec(source);
      if (!match) return;
      try {
        const { layout, columns } = JSON.parse(match[1]);
        if (!validLayout(layout) || !Array.isArray(columns) || columns.length !== columnCount(layout)
          || !columns.every(column => typeof column === "string")) return;
        // A layout contains ordinary blocks, not another layout.
        lexingColumnContent = true;
        const children = columns.map(column => lexer.blockTokens(column));
        return { type: "websColumns", raw: match[0], layout, children };
      } catch { /* Leave invalid directives as ordinary Markdown. */ }
      finally { lexingColumnContent = false; }
    },
  },
  parseMarkdown(token, helpers) {
    return helpers.createNode("articleColumns", { layout: token.layout }, (token.children as MarkdownToken[][]).map(tokens => {
      const content = helpers.parseChildren(tokens);
      return helpers.createNode("articleColumn", {}, content.length ? content : [paragraph]);
    }));
  },
  renderMarkdown(node, helpers) {
    const columns = (node.content ?? []).map(column => helpers.renderChildren(column.content ?? [], "\n\n").trim());
    return ":::webs-columns\n" + JSON.stringify({ layout: node.attrs?.layout ?? "50-50", columns }) + "\n:::";
  },
});
