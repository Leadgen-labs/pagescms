import { Mark } from "@tiptap/core";

export const textTones = {
  blue: { cs: "Modrá", en: "Blue", hex: "#1d4ed8" },
  green: { cs: "Zelená", en: "Green", hex: "#167348" },
  red: { cs: "Červená", en: "Red", hex: "#b42318" },
  purple: { cs: "Fialová", en: "Purple", hex: "#6e35ac" },
} as const;
type Tone = keyof typeof textTones;
const isTone = (value: unknown): value is Tone => typeof value === "string" && Object.hasOwn(textTones,value);
const recognize = /^<span data-webs-tone="(blue|green|red|purple)">([^\r\n]*?)<\/span>/;

export const TextTone = Mark.create({
  name:"websTone",
  addAttributes() { return { tone:{ default:"blue", rendered:false, parseHTML:element=>element.getAttribute("data-webs-tone") } }; },
  parseHTML() { return [{tag:"span[data-webs-tone]",getAttrs:node=>isTone(node.getAttribute("data-webs-tone"))?null:false}]; },
  renderHTML({ mark }) {
    const tone=isTone(mark.attrs.tone)?mark.attrs.tone:"blue";
    return ["span",{"data-webs-tone":tone,style:`color:${textTones[tone].hex}`},0];
  },
  markdownTokenizer:{
    name:"websTone", level:"inline", start:source=>source.indexOf('<span data-webs-tone="'),
    tokenize(source,_tokens,lexer){const match=recognize.exec(source);if(match)return {type:"websTone",raw:match[0],tone:match[1],tokens:lexer.inlineTokens(match[2])};},
  },
  parseMarkdown: (token,helper) => helper.applyMark("websTone",helper.parseInline(token.tokens ?? []),{tone:token.tone}),
  renderMarkdown: (node,helper) => `<span data-webs-tone="${isTone(node.attrs?.tone)?node.attrs.tone:"blue"}">${helper.renderChildren(node)}</span>`,
});
