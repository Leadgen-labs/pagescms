import type { Block, Photo } from "./visual-page-model";

const source = (image: Photo, images: Record<string, string>) =>
  images[image.digest] ?? `/media/visual/${image.digest}.${image.format}`;

export function syncStructuredBlock(doc: Document, node: HTMLElement, block: Block, images: Record<string, string>,
  t: (cs: string, en: string) => string) {
  if (block.type === "spacer") {
    node.dataset.visualSize = block.size;
    node.removeAttribute("aria-hidden");
    node.tabIndex = 0;
    node.setAttribute("aria-label", t("Mezera", "Spacer"));
    return;
  }
  if (block.type === "separator") {
    node.tabIndex = 0;
    node.setAttribute("aria-label", t("Oddělovač", "Separator"));
    return;
  }
  if (block.type === "gallery") {
    const gallery = node.querySelector<HTMLElement>("[data-visual-gallery]");
    if (!gallery) return;
    if (!block.images.length) {
      if (!gallery.querySelector("[data-visual-empty-photo]")) {
        const prompt = doc.createElement("div");
        prompt.dataset.visualEmptyPhoto = "";
        prompt.textContent = t("Přidejte fotky v nastavení galerie.", "Add photos in the gallery settings.");
        gallery.replaceChildren(prompt);
      }
      return;
    }
    if (gallery.children.length !== block.images.length || !gallery.firstElementChild?.hasAttribute("data-visual-gallery-item")) {
      gallery.replaceChildren(...block.images.map((_, i) => {
        const tile = doc.createElement("div");
        tile.dataset.visualGalleryItem = String(i);
        tile.append(doc.createElement("img"));
        return tile;
      }));
    }
    block.images.forEach(({ image, alt }, i) => {
      const el = gallery.children[i].querySelector("img")!;
      const url = source(image, images);
      if (el.getAttribute("src") !== url) el.setAttribute("src", url);
      el.alt = alt;
    });
    return;
  }
  if (block.type === "list") {
    const previous = node.querySelector<HTMLElement>("[data-visual-list]");
    if (!previous) return;
    const tag = block.ordered ? "ol" : "ul";
    const signature = tag + ":" + block.items.length;
    if (node.dataset.visualStructure === signature) return;
    const list = doc.createElement(tag);
    list.className = previous.className;
    list.dataset.visualList = "";
    block.items.forEach((value, i) => {
      const li = doc.createElement("li");
      const span = doc.createElement("span");
      span.dataset.visualField = `item.${i}`;
      span.textContent = value;
      li.append(span);
      list.append(li);
    });
    previous.replaceWith(list);
    node.dataset.visualStructure = signature;
    return;
  }
  if (block.type === "table") {
    const table = node.querySelector<HTMLTableElement>("[data-visual-table]");
    if (!table) return;
    const signature = [block.header, block.rows.length, block.rows[0]?.length].join(":");
    table.parentElement?.setAttribute("aria-label", block.caption || t("Datová tabulka", "Data table"));
    if (node.dataset.visualStructure !== signature) {
      table.replaceChildren();
      const header = block.header ? table.createTHead() : null;
      const body = table.createTBody();
      block.rows.forEach((cells, i) => {
        const head = Boolean(header && i === 0);
        const row = (head ? header! : body).insertRow();
        cells.forEach((value, j) => {
          const cell = doc.createElement(head ? "th" : "td");
          if (head) cell.setAttribute("scope", "col");
          const span = doc.createElement("span");
          span.dataset.visualField = `cell.${i}.${j}`;
          span.textContent = value;
          cell.append(span);
          row.append(cell);
        });
      });
      node.dataset.visualStructure = signature;
    }
    if (block.caption) table.createCaption().textContent = block.caption;
    else table.deleteCaption();
  }
}
