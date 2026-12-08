"use client";

import { Node, mergeAttributes } from "@tiptap/core";
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from "@tiptap/react";
import { useId } from "react";
import { useLanguage } from "@/contexts/language-context";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

const limits = { heading: 150, description: 600, label: 80, href: 500 } as const;
type Recommendation = Record<keyof typeof limits, string>;
const fields = Object.keys(limits) as Array<keyof Recommendation>;
const empty: Recommendation = { heading: "", description: "", label: "", href: "" };

function data(value: unknown): Recommendation | null {
  if (!value || typeof value !== "object") return null;
  const attributes = value as Record<string, unknown>;
  if (fields.some(key => typeof attributes[key] !== "string" || attributes[key].length > limits[key])) return null;
  return Object.fromEntries(fields.map(key => [key, attributes[key]])) as Recommendation;
}

function RecommendationView({ node, updateAttributes, editor }: NodeViewProps) {
  const { t } = useLanguage();
  const id = useId();
  const labels = {
    heading: t("Nadpis doporučení", "Recommendation heading"),
    description: t("Text doporučení", "Recommendation text"),
    label: t("Popisek tlačítka", "Button label"),
    href: t("Adresa odkazu", "Link address"),
  };
  const attrs = data(node.attrs) ?? empty;
  if (!editor.isEditable) {
    return <NodeViewWrapper as="aside" className="webs-article-banner my-6 rounded-lg border p-5">
      {attrs.heading && <p className="webs-article-banner__title font-semibold">{attrs.heading}</p>}
      {attrs.description && <p>{attrs.description}</p>}
      {attrs.label && attrs.href && <span className="webs-article-banner__button">{attrs.label}</span>}
    </NodeViewWrapper>;
  }
  return <NodeViewWrapper as="aside" contentEditable={false} className="my-4 space-y-3 rounded-lg border bg-card p-4 text-card-foreground">
    <p className="text-sm font-semibold">{t("Doporučujeme", "Recommendation")}</p>
    {fields.map(key => {
      const Control = key === "description" ? Textarea : Input;
      return <div key={key} className="space-y-1">
        <Label htmlFor={id + key}>{labels[key]}</Label>
        <Control id={id + key} value={attrs[key]} maxLength={limits[key]}
          onChange={event => updateAttributes({ [key]: event.target.value })} />
      </div>;
    })}
  </NodeViewWrapper>;
}

export const ArticleRecommendation = Node.create({
  name: "articleRecommendation",
  group: "block",
  atom: true,
  addAttributes() {
    return Object.fromEntries(fields.map(key => [key, { default: "", rendered: false }]));
  },
  parseHTML() {
    return [{ tag: "aside[data-article-recommendation]", getAttrs(element) {
      try { return data(JSON.parse(element.getAttribute("data-article-recommendation") ?? "")) || false; }
      catch { return false; }
    } }];
  },
  renderHTML({ node, HTMLAttributes }) {
    const attrs = data(node.attrs) ?? empty;
    return ["aside", mergeAttributes(HTMLAttributes, { "data-article-recommendation": JSON.stringify(attrs) }),
      ["p", attrs.heading], ["p", attrs.description], ["p", attrs.label]];
  },
  addNodeView() {
    return ReactNodeViewRenderer(RecommendationView);
  },
  markdownTokenName: "websRecommendation",
  markdownTokenizer: {
    name: "websRecommendation",
    level: "block",
    start: ":::webs-recommendation",
    tokenize(source) {
      const match = /^:::webs-recommendation[ \t]*\r?\n([^\r\n]{1,8500})\r?\n:::[ \t]*(?:\r?\n|$)/.exec(source);
      if (!match) return;
      try {
        const attrs = data(JSON.parse(match[1]));
        if (attrs) return { type: "websRecommendation", raw: match[0], attrs };
      } catch { /* Invalid directives keep their ordinary Markdown rendering. */ }
    },
  },
  parseMarkdown(token, helpers) {
    return helpers.createNode("articleRecommendation", data(token.attrs) ?? empty);
  },
  renderMarkdown(node) {
    return ":::webs-recommendation\n" + JSON.stringify(data(node.attrs) ?? empty) + "\n:::";
  },
});
