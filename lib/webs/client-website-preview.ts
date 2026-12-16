import "server-only";
import { defaultTreeAdapter, html, parse, serialize, type DefaultTreeAdapterTypes } from "parse5";

type ParentNode = DefaultTreeAdapterTypes.ParentNode;

const previewHost = /^[a-z0-9-]+\.crimson-bonus-69e4\.workers\.dev$/;
const omitted = new Set(["script", "noscript", "iframe", "object", "embed", "base"]);
const maxBytes = 500_000;

function stripInteractiveContent(parent: ParentNode) {
  parent.childNodes = parent.childNodes.filter(node => {
    if (!("tagName" in node)) return true;
    if (omitted.has(node.tagName)) return false;
    if (node.tagName === "meta" && node.attrs.some(attribute => attribute.name === "http-equiv")) return false;
    if (node.tagName === "link" && !node.attrs.some(attribute => attribute.name === "rel" && attribute.value === "stylesheet")) return false;
    if (node.tagName === "a" || node.tagName === "area") {
      node.attrs = node.attrs.filter(attribute => attribute.name !== "href" && attribute.name !== "ping");
    }
    stripInteractiveContent(node);
    return true;
  });
}

export async function fetchClientWebsitePreview(url: URL) {
  if (url.protocol !== "https:" || url.port || url.username || url.password || !previewHost.test(url.hostname)) return null;

  const signal = AbortSignal.timeout(4500);
  const options = { cache: "no-store", redirect: "manual", signal } as const;
  let page = new URL(url.origin + "/");
  let response = await fetch(page, options);
  const destination = response.headers.get("location");
  if (response.status >= 300 && response.status < 400 && destination) {
    const next = new URL(destination, page);
    if (next.origin !== page.origin || next.username || next.password) return null;
    await response.body?.cancel();
    page = next;
    response = await fetch(page, options);
  }
  if (!response.ok || !response.headers.get("content-type")?.startsWith("text/html") || !response.body) return null;

  const decoder = new TextDecoder();
  const reader = response.body.getReader();
  let body = "";
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        return null;
      }
      body += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
  const document = parse(body + decoder.decode());
  stripInteractiveContent(document);
  const root = document.childNodes.find(node => "tagName" in node && node.tagName === "html");
  if (!root || !("childNodes" in root)) return null;
  const head = root.childNodes.find(node => "tagName" in node && node.tagName === "head");
  if (!head || !("tagName" in head)) return null;
  const origin = page.origin;
  const policy = `default-src 'none'; style-src 'unsafe-inline' ${origin}; img-src ${origin} data:; font-src ${origin} data:; base-uri ${origin}; form-action 'none'`;
  const prefix = [
    defaultTreeAdapter.createElement("meta", html.NS.HTML, [
      { name: "http-equiv", value: "Content-Security-Policy" }, { name: "content", value: policy },
    ]),
    defaultTreeAdapter.createElement("meta", html.NS.HTML, [
      { name: "name", value: "referrer" }, { name: "content", value: "no-referrer" },
    ]),
    defaultTreeAdapter.createElement("base", html.NS.HTML, [{ name: "href", value: page.href }]),
  ];
  const first = head.childNodes[0];
  for (const node of prefix) {
    if (first) defaultTreeAdapter.insertBefore(head, node, first);
    else defaultTreeAdapter.appendChild(head, node);
  }
  return serialize(document);
}
