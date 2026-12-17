export type Selection = { x: number; y: number; width: number; height: number };
export type Mark = { point: string; image?: string; message: string };

export function selectArea(doc: Document, onSelect: (node: Element, rect: Selection) => void) {
  const view = doc.defaultView!;
  const style = doc.createElement("style");
  style.textContent = "body * {cursor:crosshair!important; user-select:none!important} [data-selected-annotation]{outline:3px solid #087443!important;outline-offset:3px}";
  doc.head.append(style);
  const box = doc.createElement("div");
  box.style.cssText = "position:fixed;pointer-events:none;z-index:2147483647;border:2px solid #087443;background:#08744320";
  let start: { x:number; y:number; node:Element } | undefined;
  function region(event: PointerEvent) {
    const x = Math.max(0, Math.min(view.innerWidth, event.clientX));
    const y = Math.max(0, Math.min(view.innerHeight, event.clientY));
    return { x: Math.min(start!.x,x), y: Math.min(start!.y,y),
      width: Math.abs(x-start!.x), height: Math.abs(y-start!.y) };
  }
  doc.addEventListener("click", event => { event.preventDefault(); event.stopPropagation(); }, true);
  doc.addEventListener("dragstart", event => event.preventDefault(), true);
  doc.addEventListener("pointerdown", event => {
    if (!event.isPrimary || event.button !== 0) return;
    const node = event.target as Element;
    start = { x:event.clientX, y:event.clientY, node };
    node.setPointerCapture(event.pointerId);
  }, true);
  doc.addEventListener("pointermove", event => {
    if (!start || !event.isPrimary) return;
    const rect = region(event);
    if (rect.width < 5 || rect.height < 5) return;
    Object.assign(box.style, { left:rect.x+"px", top:rect.y+"px", width:rect.width+"px", height:rect.height+"px" });
    if (!box.isConnected) doc.body.append(box);
  }, true);
  doc.addEventListener("pointercancel", () => { start = undefined; box.remove(); });
  doc.addEventListener("pointerup", event => {
    if (!start || !event.isPrimary) return;
    box.remove();
    const { node } = start;
    let rect = region(event);
    start = undefined;
    if (rect.width < 5 || rect.height < 5) {
      const bounds = node.getBoundingClientRect();
      const x = Math.max(0, bounds.left), y = Math.max(0, bounds.top);
      rect = { x, y, width: Math.min(view.innerWidth,bounds.right)-x, height: Math.min(view.innerHeight,bounds.bottom)-y };
    }
    if (rect.width >= 1 && rect.height >= 1) onSelect(node, rect);
  }, true);
}

function canvas(width:number, height:number) {
  const result = document.createElement("canvas");
  result.width = width;
  result.height = height;
  const ctx = result.getContext("2d", {alpha:false})!;
  ctx.fillStyle = "white";
  ctx.fillRect(0,0,width,height);
  return ctx;
}

function encode(ctx:CanvasRenderingContext2D) {
  for (const quality of [0.86,0.72,0.55,0.4]) {
    const data = ctx.canvas.toDataURL("image/jpeg",quality).split(",")[1];
    if (data && data.length <= 800000) return data;
  }
  throw Error("Image too large");
}

export async function capture(doc:Document, rect:Selection) {
  const view = doc.defaultView!;
  const {innerWidth:width, innerHeight:height, scrollX, scrollY} = view;
  const {default: render} = await import("html2canvas-pro");
  const scale = Math.min(2, 1600 / Math.max(width,height));
  const shot = await render(doc.documentElement, {
    x:scrollX, y:scrollY, width, height, scrollX, scrollY, scale,
    windowWidth:width, windowHeight:height, useCORS:true, logging:false, imageTimeout:4000,
    onclone(clone) {
      clone.querySelector("[data-selected-annotation]")?.removeAttribute("data-selected-annotation");
      for (const field of clone.querySelectorAll<HTMLElement>("input,textarea,select,[contenteditable]")) field.style.visibility="hidden";
    },
  });
  if (rect.width === width && rect.height === height) return encode(shot.getContext("2d")!);
  const portrait = height > width;
  const out = canvas(portrait ? 640 : 1200, portrait ? 1200 : 800);
  const fit = Math.min(out.canvas.width/width, out.canvas.height*0.68/height);
  const left = (out.canvas.width-width*fit)/2;
  out.drawImage(shot,left,0,width*fit,height*fit);
  out.strokeStyle="#e11d48";
  out.lineWidth=3;
  out.strokeRect(left+rect.x*fit,rect.y*fit,rect.width*fit,rect.height*fit);
  const detail = Math.min((out.canvas.width-16)/rect.width,(out.canvas.height-height*fit-12)/rect.height,3);
  out.drawImage(shot,rect.x*scale,rect.y*scale,rect.width*scale,rect.height*scale,
    (out.canvas.width-rect.width*detail)/2,height*fit+6,rect.width*detail,rect.height*detail);
  return encode(out);
}

export async function combine(marks:Mark[]) {
  if (marks.length === 1) return marks[0].image;
  if (!marks.some(mark=>mark.image)) return;
  const out = canvas(1200, Math.ceil(marks.length/2)*600);
  for (const [index,mark] of marks.entries()) {
    const x = index%2*600, y = Math.floor(index/2)*600;
    if (mark.image) {
      const img = new Image();
      img.src = "data:image/jpeg;base64,"+mark.image;
      await img.decode();
      const scale = Math.min(590/img.width,552/img.height);
      out.drawImage(img,x+5,y+42,img.width*scale,img.height*scale);
    }
    out.fillStyle="#101828";
    out.font="bold 26px sans-serif";
    out.fillText("#"+(index+1),x+8,y+30);
  }
  return encode(out);
}
