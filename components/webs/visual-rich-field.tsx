"use client";

import { useEffect, useRef } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import { Bold, Italic } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/contexts/language-context";
import { richContent, visualStarterKit } from "./visual-page-canvas";
import type { RichDocument } from "./visual-page-model";

export function VisualRichField({ value, disabled, onChange, onUndo, paragraph = false }: {
  value: RichDocument; disabled: boolean; onChange: (value: RichDocument) => void; onUndo: (redo: boolean) => void; paragraph?: boolean;
}) {
  const { t } = useLanguage();
  const change = useRef(onChange);
  change.current = onChange;
  const editor = useEditor({
    immediatelyRender: false, extensions: [visualStarterKit], content: value, editable: !disabled,
    editorProps: { attributes: { role: "textbox", "aria-multiline": "true", "aria-label": paragraph ? t("Text odstavce", "Paragraph text")
      : t("Obsah textového bloku", "Text block content"),
      class: "tiptap min-h-24 rounded-md border p-3 text-sm focus-visible:outline-2 focus-visible:outline-ring [&_a]:underline [&_p+p]:mt-2" } },
    onUpdate: ({ editor }) => change.current(richContent(editor.getJSON())),
  });
  useEffect(() => {
    if (!editor) return;
    editor.setEditable(!disabled);
    if (JSON.stringify(richContent(editor.getJSON())) !== JSON.stringify(value)) editor.commands.setContent(value, { emitUpdate: false });
  }, [editor, disabled, value]);
  return <div onKeyDown={event => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey || !["z", "y"].includes(event.key.toLowerCase())) return;
    event.preventDefault();
    onUndo(event.key.toLowerCase() === "y" || event.shiftKey);
  }} className="space-y-1">
    <span className="text-sm font-medium">{t("Obsah", "Content")}</span>
    {!disabled && <div className="flex items-center gap-1">
      <Button type="button" size="icon" variant="ghost" aria-label={t("Tučně", "Bold")} onMouseDown={event => event.preventDefault()}
        onClick={() => editor?.chain().focus().toggleBold().run()}><Bold /></Button>
      <Button type="button" size="icon" variant="ghost" aria-label={t("Kurzíva", "Italic")} onMouseDown={event => event.preventDefault()}
        onClick={() => editor?.chain().focus().toggleItalic().run()}><Italic /></Button>
    </div>}
    <EditorContent editor={editor} />
  </div>;
}
