"use client";
import { useUi, ui as currentUi } from "@/components/use-ui";
import { type HTMLAttributes, useEffect, useRef, useState } from "react";
import type { Editor as TiptapEditor } from "@tiptap/core";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import StarterKit from "@tiptap/starter-kit";
import Placeholder from "@tiptap/extension-placeholder";
import Underline from "@tiptap/extension-underline";
import Link from "@tiptap/extension-link";
import Image from "@tiptap/extension-image";
import { Table } from "@tiptap/extension-table";
import TableRow from "@tiptap/extension-table-row";
import TableHeader from "@tiptap/extension-table-header";
import TableCell from "@tiptap/extension-table-cell";
import { Markdown } from "@tiptap/markdown";
import { DOMSerializer, type Node as ProseMirrorNode } from "@tiptap/pm/model";
import { TextSelection } from "@tiptap/pm/state";
import {
  Bold,
  Columns3,
  Check,
  ChevronDownIcon,
  Code,
  Image as ImageIcon,
  List,
  ListTree,
  ListOrdered,
  Minus,
  Palette,
  Plus,
  Redo2,
  RemoveFormatting,
  Rows3,
  Table as TableIcon,
  Italic,
  Link as LinkIcon,
  Strikethrough,
  Underline as UnderlineIcon,
  Undo2,
  X,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import SlashCommands from "./slash-command/commands";
import { requestImageAndInsert } from "./slash-command/suggestion";
import { ArticleBlocks, openArticleInserter } from "./article-blocks";
import { articleInsertionBoundary, changeSelectedArticleColumn, selectedArticleColumnCount } from "./article-block-operations";
import { ArticleOutline } from "./article-outline";
import { ArticleColumn, ArticleColumns } from "./article-columns";
import { ArticleRecommendation } from "./article-recommendation";
import { TextTone, textTones } from "./text-tone";
import type {
  ImagePickerContext,
  ImagePickerFileResult,
  ImagePickerHandler,
  ImagePickerResult,
  ImagePickerUrlResult,
  SlashImageFallback,
} from "./slash-command/suggestion";

export type EditorFormat = "html" | "markdown";
export type ImageFallbackMode = "data-url" | "prompt-url" | "none";
export type ImageUploadContext = {
  editor: TiptapEditor;
  source: "paste" | "drop" | "slash";
};
export type ImageUploadResult = {
  src: string;
  alt?: string;
  title?: string;
};
export type ImageUploadHandler = (
  file: File,
  context: ImageUploadContext,
) => ImageUploadResult | null | Promise<ImageUploadResult | null>;

const DEFAULT_MAX_IMAGE_BYTES = 1_000_000;
const UPLOADED_IMAGE_PRELOAD_TIMEOUT_MS = 8_000;
const MARKDOWN_TABLE_ROW_PATTERN = /^\s*\|.*\|\s*$/;
const MARKDOWN_TABLE_DELIMITER_CELL_PATTERN = /^:?-{3,}:?$/;
const TABLE_CELL_NBSP_PATTERN = /^(?:&nbsp;|\u00A0)+$/i;
const UploadableImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      uploadId: {
        default: null,
        parseHTML: (element: HTMLElement) => element.getAttribute("data-upload-id"),
        renderHTML: (attributes: { uploadId?: string | null }) =>
          attributes.uploadId ? { "data-upload-id": attributes.uploadId } : {},
      },
      uploading: {
        default: false,
        parseHTML: (element: HTMLElement) => element.getAttribute("data-uploading") === "true",
        renderHTML: (attributes: { uploading?: boolean }) =>
          attributes.uploading ? { "data-uploading": "true" } : {},
      },
      uploadError: {
        default: null,
        parseHTML: (element: HTMLElement) => element.getAttribute("data-upload-error"),
        renderHTML: (attributes: { uploadError?: string | null }) =>
          attributes.uploadError ? { "data-upload-error": attributes.uploadError } : {},
      },
    };
  },
});

export type EditorProps = {
  value?: string;
  onChange?: (value: string) => void;
  disabled?: boolean;
  format?: EditorFormat;
  enableImages?: boolean;
  enableImagePasteDrop?: boolean;
  onUploadImage?: ImageUploadHandler;
  imageFallback?: ImageFallbackMode;
  maxImageBytes?: number;
  onRequestImage?: ImagePickerHandler;
  onPendingUploadsChange?: (count: number) => void;
  className?: string;
  editorClassName?: string;
  articleToolbar?: boolean;
} & Omit<HTMLAttributes<HTMLDivElement>, "onChange" | "className">;
export type {
  ImagePickerContext,
  ImagePickerFileResult,
  ImagePickerHandler,
  ImagePickerResult,
  ImagePickerUrlResult,
  SlashImageFallback,
};

type ToggleAction = {
  label: string;
  icon: LucideIcon;
  isActive: () => boolean;
  run: () => void;
  toggle: true;
};

type PlainAction = {
  label: string;
  icon: LucideIcon;
  run: () => void;
  toggle?: false;
};

type MenuAction = ToggleAction | PlainAction;

type IconButtonOptions = {
  label: string;
  icon: LucideIcon;
  onClick: () => void;
  disabled: boolean;
  toggle?: boolean;
  pressed?: boolean;
  className?: string;
};

type BlockType =
  | "paragraph"
  | "heading1"
  | "heading2"
  | "heading3"
  | "bulletList"
  | "orderedList"
  | "blockquote"
  | "codeBlock";

type ActiveState = {
  blockType: BlockType;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  code: boolean;
  link: boolean;
  tone: string;
  canUndo: boolean;
  canRedo: boolean;
  selectedColumnCount: number;
};

const defaultActiveState: ActiveState = {
  blockType: "paragraph",
  bold: false,
  italic: false,
  underline: false,
  strike: false,
  code: false,
  link: false,
  tone: "",
  canUndo: false,
  canRedo: false,
  selectedColumnCount: 0,
};

type UploadableImageAttrs = {
  src?: unknown;
  alt?: unknown;
  title?: unknown;
  uploadId?: unknown;
  uploading?: unknown;
  uploadError?: unknown;
  [key: string]: unknown;
};

const toUploadableAttrs = (attrs: unknown): UploadableImageAttrs => {
  if (!attrs || typeof attrs !== "object") return {};
  return attrs as UploadableImageAttrs;
};

const splitMarkdownTableCells = (line: string): string[] => {
  const trimmed = line.trim();
  if (trimmed.length < 2 || !trimmed.startsWith("|") || !trimmed.endsWith("|")) return [];

  const row = trimmed.slice(1, -1);
  const cells: string[] = [];
  let start = 0;

  for (let index = 0; index < row.length; index += 1) {
    if (row[index] !== "|") continue;

    let slashCount = 0;
    for (let slashIndex = index - 1; slashIndex >= 0 && row[slashIndex] === "\\"; slashIndex -= 1) {
      slashCount += 1;
    }
    if (slashCount % 2 === 1) continue;

    cells.push(row.slice(start, index));
    start = index + 1;
  }

  cells.push(row.slice(start));
  return cells;
};

const isMarkdownTableDelimiterLine = (line: string): boolean => {
  if (!MARKDOWN_TABLE_ROW_PATTERN.test(line)) return false;
  const cells = splitMarkdownTableCells(line);
  if (!cells.length) return false;
  return cells.every((cell) => MARKDOWN_TABLE_DELIMITER_CELL_PATTERN.test(cell.trim()));
};

const normalizeMarkdownTables = (markdown: string): string =>
  markdown
    .split("\n")
    .map((line) => {
      if (!MARKDOWN_TABLE_ROW_PATTERN.test(line) || isMarkdownTableDelimiterLine(line)) return line;

      const cells = splitMarkdownTableCells(line);
      if (!cells.length) return line;

      const normalizedCells = cells.map((cell) => (TABLE_CELL_NBSP_PATTERN.test(cell.trim()) ? "" : cell.trim()));
      return `| ${normalizedCells.join(" | ")} |`;
    })
    .join("\n");

const blockOptions: Array<{ value: BlockType; label: string }> = [
  { value: "paragraph", label: "Text" },
  { value: "heading1", label: "Heading 1" },
  { value: "heading2", label: "Heading 2" },
  { value: "heading3", label: "Heading 3" },
  { value: "bulletList", label: "Bulleted list" },
  { value: "orderedList", label: "Numbered list" },
  { value: "blockquote", label: "Quote" },
  { value: "codeBlock", label: "Code block" },
];

export function Editor({
  value = "",
  onChange = () => undefined,
  disabled = false,
  format = "html",
  enableImages = true,
  enableImagePasteDrop = false,
  onUploadImage,
  imageFallback = "prompt-url",
  maxImageBytes = DEFAULT_MAX_IMAGE_BYTES,
  onRequestImage,
  onPendingUploadsChange,
  className,
  editorClassName,
  articleToolbar = false,
  ...props
}: EditorProps) {
  const ui = useUi();
  const [showLinkInput, setShowLinkInput] = useState(false);
  const [showTableActions, setShowTableActions] = useState(false);
  const [showAltInput, setShowAltInput] = useState(false);
  const [showBlockOutline, setShowBlockOutline] = useState(false);
  const [toneOpen,setToneOpen] = useState(false);
  const toneSelection = useRef<{doc:ProseMirrorNode;from:number;to:number} | null>(null);
  const toneApplied = useRef(false);
  const outlineToggle = useRef<HTMLButtonElement>(null);
  const [isInTable, setIsInTable] = useState(false);
  const [isOnImage, setIsOnImage] = useState(false);
  const [linkUrl, setLinkUrl] = useState("");
  const [imageAltText, setImageAltText] = useState("");
  const bubbleMenuRef = useRef<HTMLDivElement>(null);
  const linkInputRef = useRef<HTMLInputElement>(null);
  const lastEmittedValueRef = useRef<string>(value);
  const pendingUploadsRef = useRef(0);
  const objectUrlByUploadIdRef = useRef(new Map<string, string>());
  const expectedBlobByUploadIdRef = useRef(new Map<string, string>());
  const tiptapSurfaceClass = cn(
    "border-input placeholder:text-muted-foreground selection:bg-primary selection:text-primary-foreground dark:bg-input/30 min-h-16 w-full rounded-md border bg-transparent px-3 py-2 text-base shadow-xs transition-[color,box-shadow] outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] md:text-sm [&_p.is-empty::before]:text-muted-foreground [&_p.is-empty::before]:content-[attr(data-placeholder)] [&_p.is-empty::before]:pointer-events-none [&_p.is-empty::before]:float-left [&_p.is-empty::before]:h-0 [&_td_p.is-empty::before]:content-none [&_th_p.is-empty::before]:content-none [&_img[data-uploading=true]]:opacity-70 [&_img[data-uploading=true]]:animate-pulse [&_img[data-upload-error]]:ring-2 [&_img[data-upload-error]]:ring-destructive [&_img[data-upload-error]]:ring-offset-2 [&_img[data-upload-error]]:ring-offset-background",
    editorClassName,
  );
  const editorLabel = articleToolbar ? ui("Article body") : undefined;
  const articleBlockOptions = useRef({ onRequestImage, enableImages, imageFallback, insertArticleImage });
  articleBlockOptions.current = { onRequestImage, enableImages, imageFallback, insertArticleImage };
  const blockControls = {
    labels: () => ({
      add: currentUi("Add article block"), up: currentUi("Move block up"), down: currentUi("Move block down"),
      remove: currentUi("Remove block"), duplicate: currentUi("Duplicate block"), search: currentUi("Search blocks"),
      empty: currentUi("No matching blocks"), layout: currentUi("Choose column layout"),
      choices: {
        text: currentUi("Text"), heading: currentUi("Heading 2"), heading3: currentUi("Heading 3"),
        bullet: currentUi("Bulleted list"), ordered: currentUi("Numbered list"), quote: currentUi("Quote"),
        ...(articleBlockOptions.current.enableImages ? { image: currentUi("Image") } : {}),
        table: currentUi("Table"), recommendation: currentUi("Recommendation"), columns: currentUi("Columns"),
        code: currentUi("Code block"), separator: currentUi("Separator"),
      },
    }),
    image: (position: () => number | undefined) => { void articleBlockOptions.current.insertArticleImage(position); },
  };

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        link: false,
        underline: false,
      }),
      Underline,
      Link.configure({
        openOnClick: false,
        enableClickSelection: true,
        HTMLAttributes: {
          rel: null,
          target: null,
        },
      }),
      UploadableImage,
      Table,
      TableRow,
      TableHeader,
      TableCell,
      TextTone,
      Placeholder.configure({
        placeholder: ({
          node,
          editor: currentEditor,
        }: {
          node: ProseMirrorNode;
          editor: TiptapEditor;
        }): string =>
          node.type.name === "paragraph" &&
          !currentEditor.isActive("tableCell") &&
          !currentEditor.isActive("tableHeader")
            ? currentUi("Press '/' for commands")
            : "",
        showOnlyCurrent: true,
        includeChildren: true,
      }),
      Markdown,
      ArticleRecommendation,
      ArticleColumn,
      ArticleColumns,
      ...(articleToolbar ? [ArticleBlocks.configure(blockControls)] : []),
      SlashCommands.configure({
        onRequestImage: enableImages ? (onRequestImage ?? null) : null,
        onInsertLocalImageFile: ({ file, alt, title }) => {
          void insertLocalImageFile(file, "slash", {
            ...(alt ? { alt } : {}),
            ...(title ? { title } : {}),
          });
        },
        enableImages,
        editorialBlocks: articleToolbar,
        imageSlashFallback: imageFallback === "prompt-url" ? "prompt-url" : "none",
      }),
    ],
    content: value || (format === "markdown" ? "" : "<p></p>"),
    contentType: format,
    editorProps: {
      attributes: {
        class: tiptapSurfaceClass,
        ...(editorLabel ? { role: "textbox", "aria-multiline": "true", "aria-label": editorLabel } : {}),
      },
      handleDOMEvents: {
        copy: (_view, event) => {
          if (!editor) return false;

          const copyEvent = event as ClipboardEvent;
          if (!copyEvent.clipboardData || editor.state.selection.empty) return false;

          const selectionFragment = editor.state.selection.content().content;

          if (format === "markdown") {
            const markdown = editor.storage.markdown?.manager?.serialize(selectionFragment.toJSON()) ?? "";
            copyEvent.clipboardData.setData("text/plain", markdown);
            copyEvent.preventDefault();
            return true;
          }

          const serializer = DOMSerializer.fromSchema(editor.state.schema);
          const container = document.createElement("div");
          container.append(serializer.serializeFragment(selectionFragment));
          const html = container.innerHTML;

          copyEvent.clipboardData.setData("text/html", html);
          copyEvent.clipboardData.setData("text/plain", html);
          copyEvent.preventDefault();
          return true;
        },
      },
      handlePaste: (_view, event) => {
        if (!enableImages || !enableImagePasteDrop) return false;
        const files = Array.from(event.clipboardData?.files ?? []).filter((file) =>
          file.type.startsWith("image/"),
        );
        if (!files.length) return false;
        void insertImagesFromFiles(files, "paste");
        return true;
      },
      handleDrop: (view, event, _slice, moved) => {
        if (moved || !enableImages || !enableImagePasteDrop) return false;
        const files = Array.from(event.dataTransfer?.files ?? []).filter((file) =>
          file.type.startsWith("image/"),
        );
        if (!files.length) return false;

        const coords = view.posAtCoords({ left: event.clientX, top: event.clientY });
        if (coords?.pos != null) {
          view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, coords.pos)));
        }

        void insertImagesFromFiles(files, "drop");
        return true;
      },
    },
    editable: !disabled,
    immediatelyRender: false,
    onUpdate: ({ editor: nextEditor, transaction }) => {
      // Mounting editor UI can append an empty trailing paragraph.
      if (!transaction.docChanged) return;
      const nextValue =
        format === "markdown"
          ? normalizeMarkdownTables(nextEditor.getMarkdown())
          : nextEditor
              .getHTML()
              .replace(/\sdata-upload-id="[^"]*"/g, "")
              .replace(/\sdata-uploading="[^"]*"/g, "")
              .replace(/\sdata-upload-error="[^"]*"/g, "");
      lastEmittedValueRef.current = nextValue;
      onChange(nextValue);
    },
  });

  const activeState = (useEditorState({
    editor,
    selector: ({ editor: currentEditor }) => {
      if (!currentEditor) {
        return defaultActiveState;
      }

      const blockType: BlockType = currentEditor.isActive("heading", { level: 1 })
        ? "heading1"
        : currentEditor.isActive("heading", { level: 2 })
          ? "heading2"
          : currentEditor.isActive("heading", { level: 3 })
            ? "heading3"
            : currentEditor.isActive("bulletList")
              ? "bulletList"
              : currentEditor.isActive("orderedList")
                ? "orderedList"
                : currentEditor.isActive("blockquote")
                  ? "blockquote"
                  : currentEditor.isActive("codeBlock")
                    ? "codeBlock"
                    : "paragraph";

      return {
        blockType,
        bold: currentEditor.isActive("bold"),
        italic: currentEditor.isActive("italic"),
        underline: currentEditor.isActive("underline"),
        strike: currentEditor.isActive("strike"),
        code: currentEditor.isActive("code"),
        link: currentEditor.isActive("link"),
        tone: currentEditor.getAttributes("websTone").tone ?? "",
        canUndo: articleToolbar && currentEditor.can().undo(),
        canRedo: articleToolbar && currentEditor.can().redo(),
        selectedColumnCount: articleToolbar ? selectedArticleColumnCount(currentEditor) : 0,
      };
    },
  }) as ActiveState | null) ?? defaultActiveState;

  useEffect(() => {
    if (!editor) return;
    if (value === lastEmittedValueRef.current) return;

    const current = format === "markdown" ? normalizeMarkdownTables(editor.getMarkdown()) : editor.getHTML();
    const hasChanged =
      format === "markdown" ? value.trimEnd() !== current.trimEnd() : value !== current;

    if (hasChanged) {
      editor.commands.setContent(value || (format === "markdown" ? "" : "<p></p>"), {
        emitUpdate: false,
        contentType: format,
      });
      lastEmittedValueRef.current = value;
    }
  }, [editor, value, format]);

  useEffect(() => {
    if (!editor) return;
    editor.setEditable(!disabled);
  }, [editor, disabled]);

  useEffect(() => {
    if (!editor) return;
    editor.setOptions({
      editorProps: {
        attributes: {
          class: tiptapSurfaceClass,
          ...(editorLabel ? { role: "textbox", "aria-multiline": "true", "aria-label": editorLabel } : {}),
        },
      },
    });
  }, [editor, editorLabel, tiptapSurfaceClass]);

  useEffect(() => {
    if ((!showLinkInput && !showTableActions && !showAltInput) || !editor) return;

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;

      const insideBubble = bubbleMenuRef.current?.contains(target) ?? false;
      if (!insideBubble) {
        setShowLinkInput(false);
        setShowTableActions(false);
        setShowAltInput(false);
      }
    };

    document.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
    };
  }, [showLinkInput, showTableActions, showAltInput, editor]);

  useEffect(() => {
    if (!showLinkInput) return;
    const frameId = requestAnimationFrame(() => {
      linkInputRef.current?.focus();
      linkInputRef.current?.select();
    });
    return () => cancelAnimationFrame(frameId);
  }, [showLinkInput]);

  useEffect(() => {
    if (!editor) return;

    const updateTableContext = () => {
      const nextIsInTable =
        editor.isActive("table") ||
        editor.isActive("tableRow") ||
        editor.isActive("tableHeader") ||
        editor.isActive("tableCell");
      const nextIsOnImage = enableImages && editor.isActive("image");

      setIsInTable(nextIsInTable);
      if (!nextIsInTable) setShowTableActions(false);
      setIsOnImage(nextIsOnImage);
      if (!nextIsOnImage) setShowAltInput(false);
    };

    updateTableContext();
    editor.on("selectionUpdate", updateTableContext);
    editor.on("transaction", updateTableContext);

    return () => {
      editor.off("selectionUpdate", updateTableContext);
      editor.off("transaction", updateTableContext);
    };
  }, [editor, enableImages]);

  useEffect(() => {
    onPendingUploadsChange?.(pendingUploadsRef.current);

    return () => {
      for (const url of objectUrlByUploadIdRef.current.values()) {
        URL.revokeObjectURL(url);
      }
      objectUrlByUploadIdRef.current.clear();
      expectedBlobByUploadIdRef.current.clear();
      pendingUploadsRef.current = 0;
      onPendingUploadsChange?.(0);
    };
  }, [onPendingUploadsChange]);

  if (!editor) return null;

  const updatePendingUploads = (delta: number): void => {
    pendingUploadsRef.current = Math.max(0, pendingUploadsRef.current + delta);
    onPendingUploadsChange?.(pendingUploadsRef.current);
  };

  const createUploadId = (): string =>
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `upload-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

  const fileToDataUrl = (file: File): Promise<string> =>
    new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error(ui("Failed to read image file.")));
      reader.onload = () => resolve(String(reader.result ?? ""));
      reader.readAsDataURL(file);
    });

  const preloadImageSource = async (src: string, timeoutMs = UPLOADED_IMAGE_PRELOAD_TIMEOUT_MS): Promise<boolean> =>
    new Promise<boolean>((resolve) => {
      const image = new window.Image();
      let settled = false;
      const timeoutId = window.setTimeout(() => {
        if (settled) return;
        settled = true;
        image.onload = null;
        image.onerror = null;
        resolve(false);
      }, timeoutMs);

      const finish = (ok: boolean): void => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timeoutId);
        image.onload = null;
        image.onerror = null;
        resolve(ok);
      };

      image.onerror = () => finish(false);
      image.onload = () => {
        if (typeof image.decode === "function") {
          void image.decode().then(
            () => finish(true),
            // decode errors can still have a usable image after load; keep it non-blocking.
            () => finish(true),
          );
          return;
        }
        finish(true);
      };

      image.src = src;
      if (image.complete && image.naturalWidth > 0) finish(true);
    });

  const findImageNodeByUploadId = (
    uploadId: string,
  ): { pos: number; attrs: UploadableImageAttrs } | null => {
    let match: { pos: number; attrs: UploadableImageAttrs } | null = null;
    editor.state.doc.descendants((node, pos) => {
      if (node.type.name !== "image") return true;
      const attrs = toUploadableAttrs(node.attrs);
      if (attrs.uploadId === uploadId) {
        match = { pos, attrs };
        return false;
      }
      return true;
    });
    return match;
  };

  const finalizeImageUpload = (
    uploadId: string,
    updater: (currentAttrs: UploadableImageAttrs) => UploadableImageAttrs | null,
  ): boolean => {
    const match = findImageNodeByUploadId(uploadId);
    if (!match) return false;

    const nextAttrs = updater(match.attrs);
    if (!nextAttrs) return false;

    editor.view.dispatch(editor.state.tr.setNodeMarkup(match.pos, undefined, nextAttrs));
    return true;
  };

  const cleanupUpload = (uploadId: string, options?: { revokeBlob?: boolean }): void => {
    const shouldRevoke = options?.revokeBlob ?? true;
    const objectUrl = objectUrlByUploadIdRef.current.get(uploadId);
    if (shouldRevoke && objectUrl) URL.revokeObjectURL(objectUrl);
    if (shouldRevoke) {
      objectUrlByUploadIdRef.current.delete(uploadId);
    }
    expectedBlobByUploadIdRef.current.delete(uploadId);
    updatePendingUploads(-1);
  };

  const insertLocalImageFile = async (
    file: File,
    source: "paste" | "drop" | "slash",
    initialAttrs?: { alt?: string; title?: string },
    position?: number,
  ): Promise<void> => {
    if (!file.type.startsWith("image/")) return;
    const uploadId = createUploadId();
    const blobUrl = URL.createObjectURL(file);
    const fallbackAlt = initialAttrs?.alt ?? file.name;

    objectUrlByUploadIdRef.current.set(uploadId, blobUrl);
    expectedBlobByUploadIdRef.current.set(uploadId, blobUrl);
    updatePendingUploads(1);

    const node = {
        type: "image",
        attrs: {
          src: blobUrl,
          alt: fallbackAlt,
          title: initialAttrs?.title,
          uploadId,
          uploading: true,
          uploadError: null,
        },
    };
    const insert = editor.chain().focus();
    if (position === undefined) insert.insertContent(node).run();
    else insert.insertContentAt(position, node).run();

    try {
      let resolved: ImageUploadResult | null = null;
      if (onUploadImage) {
        resolved = await onUploadImage(file, { editor, source });
      } else if (imageFallback === "data-url") {
        if (file.size <= maxImageBytes) {
          resolved = { src: await fileToDataUrl(file), alt: fallbackAlt };
        }
      }

      if (!resolved?.src) {
        finalizeImageUpload(uploadId, (attrs) => ({
          ...attrs,
          uploading: false,
          uploadError: "Upload failed",
        }));
        cleanupUpload(uploadId, { revokeBlob: false });
        return;
      }

      const preloaded = await preloadImageSource(resolved.src);
      if (!preloaded) {
        finalizeImageUpload(uploadId, (attrs) => ({
          ...attrs,
          uploading: false,
          uploadError: "Image uploaded, but preview failed to load",
        }));
        cleanupUpload(uploadId, { revokeBlob: false });
        return;
      }

      finalizeImageUpload(uploadId, (attrs): UploadableImageAttrs | null => {
        const expectedBlob = expectedBlobByUploadIdRef.current.get(uploadId);
        const currentSrc = typeof attrs.src === "string" ? attrs.src : "";
        if (!expectedBlob || currentSrc !== expectedBlob) return null;

        return {
          ...attrs,
          src: resolved.src,
          alt: resolved.alt ?? (typeof attrs.alt === "string" ? attrs.alt : undefined),
          title: resolved.title ?? (typeof attrs.title === "string" ? attrs.title : undefined),
          uploading: false,
          uploadError: null,
          uploadId: null,
        };
      });

      cleanupUpload(uploadId, { revokeBlob: true });
    } catch (error) {
      finalizeImageUpload(uploadId, (attrs) => ({
        ...attrs,
        uploading: false,
        uploadError: error instanceof Error ? error.message : "Upload failed",
      }));
      cleanupUpload(uploadId, { revokeBlob: false });
    }
  };

  async function insertArticleImage(position: () => number | undefined) {
    if (!editor?.isEditable) return;
    const from = position();
    if (from === undefined) return;
    const options = articleBlockOptions.current;
    const src = !options.onRequestImage && options.imageFallback === "prompt-url" ? window.prompt(ui("Image URL"))?.trim() : undefined;
    const picked = options.onRequestImage
      ? await options.onRequestImage({ editor, range: { from, to: from }, getInsertionPosition: position })
      : src ? { kind: "url" as const, src, alt: undefined, title: undefined } : null;
    const target = position();
    if (!picked || !editor.isEditable || target === undefined) return;
    if (picked.kind === "file") await insertLocalImageFile(picked.file, "slash", picked, target);
    else editor.chain().insertContentAt(target, { type: "image", attrs: { src: picked.src, alt: picked.alt, title: picked.title } }).focus().run();
  }

  const insertImagesFromFiles = async (files: File[], source: "paste" | "drop"): Promise<void> => {
    for (const file of files) {
      await insertLocalImageFile(file, source);
    }
  };

  const setBlockType = (next: BlockType): void => {
    const chain = editor.chain().focus();

    switch (next) {
      case "paragraph":
        chain.setParagraph().run();
        break;
      case "heading1":
        chain.setHeading({ level: 1 }).run();
        break;
      case "heading2":
        chain.setHeading({ level: 2 }).run();
        break;
      case "heading3":
        chain.setHeading({ level: 3 }).run();
        break;
      case "bulletList":
        chain.toggleBulletList().run();
        break;
      case "orderedList":
        chain.toggleOrderedList().run();
        break;
      case "blockquote":
        chain.toggleBlockquote().run();
        break;
      case "codeBlock":
        chain.toggleCodeBlock().run();
        break;
      default:
        break;
    }
  };

  const inlineActions: MenuAction[] = [
    {
      label: "Bold",
      icon: Bold,
      isActive: () => activeState.bold,
      run: () => editor.chain().focus().toggleBold().run(),
      toggle: true,
    },
    {
      label: "Italic",
      icon: Italic,
      isActive: () => activeState.italic,
      run: () => editor.chain().focus().toggleItalic().run(),
      toggle: true,
    },
    {
      label: "Underline",
      icon: UnderlineIcon,
      isActive: () => activeState.underline,
      run: () => editor.chain().focus().toggleUnderline().run(),
      toggle: true,
    },
    {
      label: "Strikethrough",
      icon: Strikethrough,
      isActive: () => activeState.strike,
      run: () => editor.chain().focus().toggleStrike().run(),
      toggle: true,
    },
    {
      label: "Code",
      icon: Code,
      isActive: () => activeState.code,
      run: () => editor.chain().focus().toggleCode().run(),
      toggle: true,
    },
    {
      label: "Remove formatting",
      icon: RemoveFormatting,
      run: () => editor.chain().focus().unsetAllMarks().clearNodes().run(),
    },
  ];

  const openLinkInput = () => {
    if (showLinkInput) {
      setShowLinkInput(false);
      return;
    }
    const linkAttrs = editor.getAttributes("link");
    const href = typeof linkAttrs["href"] === "string" ? linkAttrs["href"] : "";
    setLinkUrl(editor.isActive("link") ? href : "");
    setShowLinkInput(true);
    setShowTableActions(false);
    setShowAltInput(false);
  };

  const toggleTableActions = () => {
    if (!isInTable) return;
    setShowTableActions((current) => !current);
    setShowLinkInput(false);
    setShowAltInput(false);
  };

  const toggleAltInput = () => {
    if (!enableImages || !isOnImage) return;
    if (showAltInput) {
      setShowAltInput(false);
      return;
    }
    const imageAttrs = editor.getAttributes("image");
    const alt = imageAttrs["alt"];
    setImageAltText(typeof alt === "string" ? alt : "");
    setShowAltInput(true);
    setShowLinkInput(false);
    setShowTableActions(false);
  };

  const applyLink = () => {
    const trimmed = linkUrl.trim();
    if (!trimmed) return;
    editor.chain().focus().extendMarkRange("link").setLink({ href: trimmed }).run();
    setShowLinkInput(false);
  };

  const removeLink = () => {
    editor.chain().focus().extendMarkRange("link").unsetLink().run();
    setShowLinkInput(false);
    setLinkUrl("");
  };

  const confirmOrRemoveLink = () => {
    const trimmed = linkUrl.trim();
    if (trimmed || editor.isActive("link")) {
      removeLink();
      return;
    }

    setShowLinkInput(false);
  };

  const applyImageAlt = () => {
    if (!enableImages || !isOnImage) return;
    const trimmed = imageAltText.trim();
    editor
      .chain()
      .focus()
      .updateAttributes("image", {
        alt: trimmed || undefined,
      })
      .run();
    setShowAltInput(false);
  };

  const clearImageAlt = () => {
    if (!enableImages || !isOnImage) return;
    editor.chain().focus().updateAttributes("image", {}).run();
    setImageAltText("");
    setShowAltInput(false);
  };

  const addRow = () => editor.chain().focus().addRowAfter().run();
  const removeRow = () => editor.chain().focus().deleteRow().run();
  const addColumn = () => editor.chain().focus().addColumnAfter().run();
  const removeColumn = () => editor.chain().focus().deleteColumn().run();

  const toolbarButtonClass =
    "inline-flex size-7 items-center justify-center rounded-md transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50";
  const toolbarToggleButtonClass = `${toolbarButtonClass} aria-pressed:bg-accent aria-pressed:text-accent-foreground`;
  const toolbarInputClass =
    "border-input bg-background text-foreground h-7 rounded-md border px-2 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]";

  const renderIconButton = ({
    label,
    icon: Icon,
    onClick,
    disabled,
    toggle = false,
    pressed = false,
    className,
  }: IconButtonOptions) => (
    <button
      key={label}
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={ui(label)}
      aria-pressed={toggle ? pressed : undefined}
      className={`${toggle ? toolbarToggleButtonClass : toolbarButtonClass}${className ? ` ${className}` : ""}`}
      title={ui(label)}
    >
      <Icon className="size-4" />
    </button>
  );

  return (
    <div {...props} className={cn("", className)}>
      {articleToolbar && !disabled && (
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border bg-[var(--editorial-work,var(--muted))] px-2 py-1.5 xl:sticky xl:top-[4.25rem] xl:z-10"
          role="group" aria-label={ui("Text formatting")}>
          <div className="flex items-center gap-0.5 border-r pr-1.5">
            <Button type="button" size="icon" className="size-9" aria-label={ui("Open block inserter")} title={ui("Open block inserter")}
              aria-haspopup="dialog" aria-expanded="false" onMouseDown={event => event.preventDefault()} onClick={event => {
                const doc = editor.state.doc;
                const pos = articleInsertionBoundary(editor);
                openArticleInserter(editor, event.currentTarget, () => editor.state.doc === doc ? pos : undefined, blockControls);
              }}><Plus aria-hidden="true" /></Button>
            <Button ref={outlineToggle} type="button" variant={showBlockOutline ? "secondary" : "ghost"} size="icon" className="size-9"
              aria-label={ui("Block list")} title={ui("Block list")} aria-expanded={showBlockOutline}
              onClick={() => setShowBlockOutline(value => !value)}><ListTree aria-hidden="true" /></Button>
          </div>
          <div className="flex items-center gap-0.5 border-r pr-1.5">
            <Button type="button" variant="ghost" size="icon" className="size-9" disabled={!activeState.canUndo}
              onMouseDown={(event) => event.preventDefault()} onClick={() => editor.chain().focus().undo().run()} aria-label={ui("Undo")} title={ui("Undo")}>
              <Undo2 aria-hidden="true" />
            </Button>
            <Button type="button" variant="ghost" size="icon" className="size-9" disabled={!activeState.canRedo}
              onMouseDown={(event) => event.preventDefault()} onClick={() => editor.chain().focus().redo().run()} aria-label={ui("Redo")} title={ui("Redo")}>
              <Redo2 aria-hidden="true" />
            </Button>
          </div>
          {!!activeState.selectedColumnCount && <div className="flex items-center gap-1 border-r pr-1.5">
            <Button type="button" size="sm" variant="ghost" disabled={activeState.selectedColumnCount >= 3}
              onMouseDown={event => event.preventDefault()} onClick={() => changeSelectedArticleColumn(editor, "add")}>{ui("Add column")}</Button>
            <Button type="button" size="sm" variant="ghost" disabled={activeState.selectedColumnCount <= 2}
              onMouseDown={event => event.preventDefault()} onClick={() => changeSelectedArticleColumn(editor, "remove")}>{ui("Remove column")}</Button>
          </div>}
          <select
            value={activeState.blockType}
            onChange={(event) => setBlockType(event.target.value as BlockType)}
            aria-label={ui("Block style")}
            className="h-9 max-w-full rounded-md border bg-background px-2 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            {blockOptions.map((option) => <option key={option.value} value={option.value}>{ui(option.label)}</option>)}
          </select>
          {[
            ...inlineActions.slice(0, 3),
            { label: "Bulleted list", icon: List, run: () => editor.chain().focus().toggleBulletList().run(), pressed: activeState.blockType === "bulletList" },
            { label: "Numbered list", icon: ListOrdered, run: () => editor.chain().focus().toggleOrderedList().run(), pressed: activeState.blockType === "orderedList" },
            { label: "Insert table", icon: TableIcon, run: () => { if (!editor.isActive("table")) editor.chain().focus().insertTable({rows:3,cols:3,withHeaderRow:true}).run(); } },
            { label: "Link", icon: LinkIcon, run: openLinkInput, pressed: activeState.link || showLinkInput },
            ...(enableImages && onRequestImage ? [{
              label: "Image",
              icon: ImageIcon,
              run: () => {
                const { from } = editor.state.selection;
                void requestImageAndInsert({
                  editor,
                  range: { from, to: from },
                  onRequestImage,
                  imageSlashFallback: "none",
                  onInsertLocalImageFile: ({ file, alt, title }) => insertLocalImageFile(file, "slash", { alt, title }),
                });
              },
            }] : []),
          ].map(({ label, icon: Icon, run, ...action }) => (
            <Button key={label} variant="ghost" type="button" size="icon"
              onMouseDown={(event) => event.preventDefault()} onClick={run}
              aria-label={ui(label)} title={ui(label)}
              aria-pressed={"pressed" in action ? action.pressed : "isActive" in action && action.isActive ? action.isActive() : undefined}
              className="size-9 aria-pressed:bg-primary/10 aria-pressed:text-primary">
              <Icon aria-hidden="true" />
            </Button>
          ))}
          <Popover open={toneOpen} onOpenChange={open=>{
            if (open) { const {doc,selection:{from,to}}=editor.state;toneSelection.current={doc,from,to};toneApplied.current=false; }
            setToneOpen(open);
          }}>
            <PopoverTrigger asChild><Button type="button" size="icon" variant={activeState.tone ? "secondary" : "ghost"} aria-label={ui("Text color")} title={ui("Text color")} onMouseDown={event=>event.preventDefault()}><Palette aria-hidden="true" /></Button></PopoverTrigger>
            <PopoverContent align="start" className="w-36 space-y-0.5 p-1" onCloseAutoFocus={event=>{if(toneApplied.current)event.preventDefault();}}>
              {["",...Object.keys(textTones)].map(key=>{
                const color=Object.hasOwn(textTones,key) ? textTones[key as keyof typeof textTones] : null;
                return <Button key={key} type="button" size="sm" variant="ghost" className="w-full justify-start" aria-pressed={activeState.tone===key} onClick={()=>{
                  const range=toneSelection.current;
                  const command=editor.chain();
                  if (range && range.doc===editor.state.doc) command.setTextSelection({from:range.from,to:range.to});
                  if (color) command.setMark("websTone",{tone:key});else command.unsetMark("websTone");
                  toneApplied.current=true;command.focus().run();setToneOpen(false);
                }}>
                  <span className="size-3 rounded-sm border" style={color ? {background:color.hex} : undefined} aria-hidden="true" />{ui(color?.en ?? "Default color")}
                </Button>;
              })}
            </PopoverContent>
          </Popover>
        </div>
      )}
      <BubbleMenu
        pluginKey="editor-bubble"
        ref={bubbleMenuRef}
        editor={editor}
        className="z-50 w-fit max-w-[95vw] text-popover-foreground outline-hidden"
        options={{
          placement: "top",
          offset: 10,
          flip: { padding: 8 },
          shift: { padding: 8 },
        }}
        shouldShow={({ editor: bubbleEditor, from, to, view, element }) => {
          const hasEditorFocus = view.hasFocus() || element.contains(document.activeElement);
          if (!hasEditorFocus) return false;
          return showLinkInput || showTableActions || showAltInput || (articleToolbar
            ? isInTable || isOnImage
            : !bubbleEditor.state.selection.empty && from !== to);
        }}
      >
        <div className="flex flex-col gap-1">
          {(!articleToolbar || isOnImage || isInTable) && <div className="border-border bg-popover flex flex-nowrap items-center gap-0.5 overflow-x-auto rounded-md border p-1 shadow-sm whitespace-nowrap">
            {!articleToolbar && !isInTable ? (
              <div className="group/native-select relative w-fit">
                <select
                  id="block-style"
                  value={activeState.blockType}
                  onChange={(event) => setBlockType(event.target.value as BlockType)}
                  disabled={disabled}
                  aria-label={ui("Block style")}
                  className="h-7 w-full appearance-none rounded-md border border-transparent bg-transparent px-2 pr-5.5 text-sm shadow-none outline-none hover:bg-accent focus-visible:outline-none focus-visible:ring-0 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {blockOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {ui(option.label)}
                    </option>
                  ))}
                </select>
                <ChevronDownIcon
                  className="text-muted-foreground pointer-events-none absolute top-1/2 right-1.5 size-3.5 -translate-y-1/2 opacity-50"
                  aria-hidden="true"
                />
              </div>
            ) : null}
            {!articleToolbar && inlineActions.map((action) =>
              renderIconButton({
                label: action.label,
                icon: action.icon,
                onClick: action.run,
                disabled,
                toggle: Boolean(action.toggle),
                pressed: action.toggle ? action.isActive() : false,
              }),
            )}
            {!articleToolbar && renderIconButton({
              label: "Link",
              icon: LinkIcon,
              onClick: openLinkInput,
              disabled,
              toggle: true,
              pressed: showLinkInput || activeState.link,
            })}
            {isOnImage ? (
              <button
                type="button"
                aria-label={ui("Image alt text")}
                title={ui("Image alt text")}
                aria-pressed={showAltInput}
                onClick={toggleAltInput}
                disabled={disabled}
                className={`${toolbarToggleButtonClass} size-7 text-xs`}
              >
                ALT
              </button>
            ) : null}
            {isInTable
              ? renderIconButton({
                  label: "Table",
                  icon: TableIcon,
                  onClick: toggleTableActions,
                  disabled,
                  toggle: true,
                  pressed: showTableActions,
                })
              : null}
          </div>}
          {showLinkInput ? (
            <div
              data-state="open"
              className="border-border bg-popover data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[state=open]:slide-in-from-top-1 flex flex-nowrap items-center gap-0.5 overflow-x-auto rounded-md border p-1 shadow-sm duration-200 whitespace-nowrap"
            >
              <input
                id="link-url"
                ref={linkInputRef}
                type="url"
                placeholder="https://example.com"
                value={linkUrl}
                onChange={(event) => setLinkUrl(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    event.stopPropagation();
                    applyLink();
                  }
                }}
                disabled={disabled}
                className={`${toolbarInputClass} min-w-56 flex-1`}
              />
              {renderIconButton({
                label: "Set link",
                icon: Check,
                onClick: applyLink,
                disabled: disabled || !linkUrl.trim(),
              })}
              {renderIconButton({
                label: "Remove link",
                icon: X,
                onClick: confirmOrRemoveLink,
                disabled,
                className: "ml-auto",
              })}
            </div>
          ) : null}
          {showAltInput && isOnImage ? (
            <div
              data-state="open"
              className="border-border bg-popover data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[state=open]:slide-in-from-top-1 flex flex-nowrap items-center gap-0.5 overflow-x-auto rounded-md border p-1 shadow-sm duration-200 whitespace-nowrap"
            >
              <input
                id="image-alt"
                type="text"
                placeholder={ui("Describe image")}
                value={imageAltText}
                onChange={(event) => setImageAltText(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    event.stopPropagation();
                    applyImageAlt();
                  }
                }}
                disabled={disabled}
                className={`${toolbarInputClass} min-w-56 flex-1`}
              />
              {renderIconButton({
                label: "Save alt text",
                icon: Check,
                onClick: applyImageAlt,
                disabled,
              })}
              {renderIconButton({
                label: "Remove alt text",
                icon: X,
                onClick: clearImageAlt,
                disabled,
                className: "ml-auto",
              })}
            </div>
          ) : null}
          {showTableActions && isInTable ? (
            <div
              data-state="open"
              className="border-border bg-popover data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[state=open]:slide-in-from-top-1 inline-flex w-fit flex-nowrap items-center gap-1 overflow-x-auto self-end rounded-md border p-1 shadow-sm duration-200 whitespace-nowrap"
            >
              <span className="text-sm ml-1 text-muted-foreground">{ui("Rows:")}</span>
              {renderIconButton({
                label: "Add row",
                icon: Plus,
                onClick: addRow,
                disabled,
              })}
              {renderIconButton({
                label: "Remove row",
                icon: Minus,
                onClick: removeRow,
                disabled,
              })}
              <span className="bg-border mx-0.5 h-4 w-px" aria-hidden="true" />
              <span className="text-sm text-muted-foreground">{ui("Columns:")}</span>
              {renderIconButton({
                label: "Add column",
                icon: Plus,
                onClick: addColumn,
                disabled,
              })}
              {renderIconButton({
                label: "Remove column",
                icon: Minus,
                onClick: removeColumn,
                disabled,
              })}
            </div>
          ) : null}
        </div>
      </BubbleMenu>
      <div className={cn("min-w-0", articleToolbar && showBlockOutline && "mt-2 grid min-w-0 items-start gap-3 lg:grid-cols-[minmax(10rem,14rem)_minmax(0,1fr)]")}>
        {articleToolbar && showBlockOutline && <ArticleOutline editor={editor} onClose={() => {
          setShowBlockOutline(false);
          outlineToggle.current?.focus();
        }} />}
        <EditorContent editor={editor} className="min-w-0" />
      </div>
    </div>
  );
}
