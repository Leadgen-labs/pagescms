import type { Editor, JSONContent } from "@tiptap/core";
import { Fragment, type Node } from "@tiptap/pm/model";
import { closeHistory } from "@tiptap/pm/history";
import { NodeSelection, Selection, type Transaction } from "@tiptap/pm/state";
import { columnCount, reshapeColumns, type ColumnLayout } from "./article-columns";

export function dispatchArticleStructure(editor: Editor, transaction: Transaction) {
  const { view } = editor;
  view.dispatch(closeHistory(transaction).scrollIntoView());
  // Close the group on both sides so typing into the inserted block is a separate Undo.
  view.dispatch(closeHistory(view.state.tr));
  view.focus();
}

export function articleBlockRange(doc: Node, pos: number) {
  if (pos < 0 || pos > doc.content.size) return;
  const place = doc.resolve(pos);
  if (place.textOffset || !["doc", "articleColumn", "articleColumns"].includes(place.parent.type.name)) return;
  const node = place.nodeAfter;
  if (!node) return;
  return { place, node, from: pos, to: pos + node.nodeSize };
}

export function selectArticleBlock(editor: Editor, pos: number) {
  const range = articleBlockRange(editor.state.doc, pos);
  if (!range) return;
  const { state, view } = editor;
  view.dispatch(state.tr.setSelection(NodeSelection.isSelectable(range.node)
    ? NodeSelection.create(state.doc, pos) : Selection.near(state.doc.resolve(pos + 1))).scrollIntoView());
  view.focus();
}

export function articleInsertionBoundary(editor: Editor) {
  const selection = editor.state.selection;
  if (selection instanceof NodeSelection && selection.node.type.name === "articleColumn") return selection.to - 1;
  const { $from, $to } = editor.state.selection;
  const pos = editor.state.selection instanceof NodeSelection ? $from : $to;
  for (let depth = pos.depth; depth >= 0; depth--) {
    const parent = pos.node(depth);
    if (parent.type.name === "doc" || parent.type.name === "articleColumn") {
      if (pos.depth > depth) return pos.after(depth + 1);
      if (pos.nodeAfter && editor.state.selection instanceof NodeSelection && pos.nodeAfter.type.name !== "articleColumn") {
        return pos.pos + pos.nodeAfter.nodeSize;
      }
      return pos.pos;
    }
  }
  return editor.state.doc.content.size;
}

export function insertArticleBlock(editor: Editor, pos: number, json: JSONContent) {
  if (!editor.isEditable || pos < 0 || pos > editor.state.doc.content.size) return false;
  const { state } = editor;
  const place = state.doc.resolve(pos);
  if (place.textOffset || !["doc", "articleColumn"].includes(place.parent.type.name)) return false;
  const node = state.schema.nodeFromJSON(json);
  const blank = place.parent.childCount === 1 && place.parent.firstChild?.type.name === "paragraph" && !place.parent.firstChild.content.size;
  const start = blank ? place.start() : pos;
  const end = blank ? place.end() : pos;
  const index = state.doc.resolve(start).index();
  if (!place.parent.canReplace(index, state.doc.resolve(end).index(), Fragment.from(node))) return false;
  const tr = state.tr.replaceWith(start, end, node);
  tr.setSelection(Selection.near(tr.doc.resolve(start + (node.isAtom ? 0 : 1)), 1));
  dispatchArticleStructure(editor, tr);
  return true;
}

export function duplicateArticleBlock(editor: Editor, pos: number) {
  if (!editor.isEditable) return;
  const range = articleBlockRange(editor.state.doc, pos);
  if (!range || range.node.type.name === "articleColumn") return;
  const { state } = editor;
  // Upload placeholders have one stable internal ID, so never clone them mid-upload.
  let pending = range.node.attrs.uploading || range.node.attrs.uploadId;
  range.node.descendants(node => { if (node.attrs.uploading || node.attrs.uploadId) pending = true; });
  if (pending) return;
  const tr = state.tr.insert(range.to, range.node);
  tr.setSelection(NodeSelection.create(tr.doc, range.to));
  dispatchArticleStructure(editor, tr);
}

export function resizeArticleColumns(editor: Editor, pos: number, layout: ColumnLayout) {
  if (!editor.isEditable) return;
  const range = articleBlockRange(editor.state.doc, pos);
  if (!range || range.node.type.name !== "articleColumns" || range.node.attrs.layout === layout) return;
  const kind = columnCount(layout) > range.node.childCount ? "add" : "remove";
  const columns = columnCount(layout) === range.node.childCount ? range.node.children : reshapeColumns(
    range.node.children, range.node.childCount - 1, kind, () => emptyArticleColumn(editor), mergeArticleColumns);
  updateColumnGroup(editor, range, columns, layout);
}

function emptyArticleColumn(editor: Editor) {
  return editor.state.schema.nodes.articleColumn.createAndFill()!;
}

function mergeArticleColumns(left: Node, right: Node) {
  const meaningful = (column: Node) => column.childCount !== 1 || column.firstChild?.type.name !== "paragraph" || !!column.firstChild.content.size;
  return meaningful(right) ? left.copy(meaningful(left) ? left.content.append(right.content) : right.content) : left;
}

function updateColumnGroup(editor: Editor, range: NonNullable<ReturnType<typeof articleBlockRange>>, columns: readonly Node[], layout: ColumnLayout, selected?: number) {
  const { state } = editor;
  const resized = range.node.type.create({ layout }, columns);
  const tr = state.tr.replaceWith(range.from, range.to, resized);
  const pos = selected === undefined ? range.from : range.from + 1 + columns.slice(0, selected).reduce((sum, node) => sum + node.nodeSize, 0);
  tr.setSelection(NodeSelection.create(tr.doc, pos));
  dispatchArticleStructure(editor, tr);
}

export function selectedArticleColumnCount(editor: Editor) {
  const selection = editor.state.selection;
  return selection instanceof NodeSelection && selection.node.type.name === "articleColumn" ? selection.$from.parent.childCount : 0;
}

export function changeSelectedArticleColumn(editor: Editor, kind: "add" | "remove") {
  const selection = editor.state.selection;
  if (!editor.isEditable || !(selection instanceof NodeSelection) || selection.node.type.name !== "articleColumn") return;
  const range = articleBlockRange(editor.state.doc, selection.$from.before());
  if (!range || range.node.type.name !== "articleColumns") return;
  const index = selection.$from.index();
  const columns = reshapeColumns(range.node.children, index, kind, () => emptyArticleColumn(editor), mergeArticleColumns);
  if (columns.length === range.node.childCount) return;
  updateColumnGroup(editor, range, columns, columns.length === 3 ? "33-33-33" : "50-50",
    kind === "add" ? index + 1 : Math.max(0, index - 1));
}

export function moveArticleBlock(editor: Editor, source: number, target: number, side: "before" | "after" | "inside") {
  if (!editor.isEditable) return false;
  const { state } = editor;
  const moving = articleBlockRange(state.doc, source);
  const destination = articleBlockRange(state.doc, target);
  if (!moving || !destination || moving.node.type.name === "articleColumn" || moving.from === destination.from) return false;
  if (side === "inside" && destination.node.type.name !== "articleColumn") return false;
  const boundary = side === "before" ? destination.from : side === "after" ? destination.to : destination.to - 1;
  if (boundary >= moving.from && boundary <= moving.to) return false;
  const tr = state.tr.delete(moving.from, moving.to);
  const insertAt = tr.mapping.map(boundary, side === "before" ? -1 : 1);
  const at = tr.doc.resolve(insertAt);
  if (at.textOffset || !["doc", "articleColumn"].includes(at.parent.type.name)) return false;
  const blank = at.parent.type.name === "articleColumn" && at.parent.childCount === 1
    && at.parent.firstChild?.type.name === "paragraph" && !at.parent.firstChild.content.size;
  const index = blank ? 0 : at.index();
  if (!at.parent.canReplace(index, blank ? 1 : index, Fragment.from(moving.node))) return false;
  const start = blank ? at.start() : insertAt;
  tr.replaceWith(start, blank ? at.end() : start, moving.node);
  tr.setSelection(NodeSelection.create(tr.doc, start));
  dispatchArticleStructure(editor, tr);
  return true;
}
