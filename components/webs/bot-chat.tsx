"use client";

import { capture, combine, selectArea, type Mark, type Selection } from "./annotation-capture";
import { ErrorText } from "@/components/error-text";
import { UiText } from "@/components/ui-text";
import { useLanguage } from "@/contexts/language-context";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";
import { Archive, ArchiveRestore, Camera, BarChart3, Check, CircleCheck, MousePointerClick, ExternalLink, Loader2, MessageCircle, Paperclip, Plus, ArrowUp, Square, Ellipsis, Trash2 } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useConfig } from "@/contexts/config-context";
import { cn } from "@/lib/utils";
import { annotationPath as normalizeAnnotationPath, annotationReviewUrl, websiteUrl } from "@/lib/webs/site-navigation";

const CONTENT_REPO_PREFIX = "webs-obsah-";
const POLL_OPEN_MS = 4000;
const POLL_CLOSED_MS = 60000;
const HISTORY_LIMIT = 100;

type ChatAction = { action: string; label: string; value: string; style?: "primary" | "danger" };
type BotMessage = {
  id: number;
  text: string;
  link?: { url: string; label: string };
  image?: { url: string; alt: string };
  actions?: ChatAction[];
  at: string;
};
type Item =
  | { kind: "client"; screenshot?: string; key: string; text: string; at: string }
  | ({ kind: "bot"; key: string; used?: boolean } & BotMessage)
  | { kind: "note"; key: string; text: string; at: string };
function PreviewDecision({ item, onAction, onFeedback, onPreview }: {
  item: Extract<Item, { kind: "bot" }>;
  onAction: (action: ChatAction) => void;
  onFeedback: () => void;
  onPreview?: () => void;
}) {
  const { t } = useLanguage();
  const summary = item.text.replace(/\n\n(?:Pokud je vše v pořádku, klikněte na Nasadit\. Připomínky napište sem\.|If everything looks right, click Deploy\. Send feedback here\.)\s*$/, "").trim();
  const standard = /^Úprava stránky je připraven[áa] ke kontrole\.?$/.test(summary);
  const control = "min-h-10 h-auto max-w-full whitespace-normal rounded-lg px-3 py-2 shadow-none max-sm:min-h-11";
  return (
    <section aria-label={t("Kontrola úpravy","Review change")} className="min-w-0 text-sm">
      <h3 className="flex items-center gap-2 text-base font-semibold leading-6">
        <CircleCheck aria-hidden className="size-[1.125rem] shrink-0 text-emerald-700 dark:text-emerald-400" />
        {t("Úprava je připravená ke kontrole","Ready for review")}
      </h3>
      {!standard && summary && <p className="mt-1 whitespace-pre-wrap break-words leading-relaxed">{summary}</p>}
      {item.image && <img src={item.image.url} alt={item.image.alt} className="mt-3 max-h-64 max-w-full rounded-lg object-contain" loading="lazy" />}
      <p className="mt-1 leading-6 text-muted-foreground">
        {t("Chcete něco jinak? ", "Want changes? ")}
        <button type="button" className="rounded-sm underline decoration-current/40 underline-offset-4 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring" onClick={onFeedback}>{t("Napište připomínku","Send feedback")}</button>.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {onPreview ? <Button type="button" size="sm" variant="outline" className={control} onClick={onPreview}
          title={t("Otevřít náhled s anotacemi","Open preview with annotations")}>
          {t("Náhled","Preview")} <MousePointerClick aria-hidden className="size-4" />
        </Button> : item.link && <a href={item.link.url} target="_blank" rel="noopener noreferrer"
          className={cn(buttonVariants({ variant: "outline", size: "sm" }), control)}>
          {t("Náhled","Preview")} <ExternalLink aria-hidden className="size-3.5" />
        </a>}
        {item.actions?.map(action => (
          <Button key={action.action} type="button" size="sm"
            variant={action.action === "deploy" ? "default" : "ghost"}
            className={cn(control, action.action === "reject" && "px-2 text-muted-foreground hover:bg-destructive/5 hover:text-destructive focus-visible:text-destructive")}
            disabled={item.used} onClick={() => onAction(action)}>
            {action.action === "deploy" && <Check aria-hidden className="size-4" />}
            {action.label}
          </Button>
        ))}
      </div>
    </section>
  );
}

type OpenRequest = { id: string; kind: string; state_label: string; channel: string; preview_url?: string; annotation_url?: string; annotation_path?: string };
type Thread = { archived?:number; id: string; thread_id: string; state: string; title: string | null; updated_at?: string };
type ChatResponse = {
  confirmation?: {title:string; sha:string; preview:string};
  screenshots?:string[];
  annotations?: {id:string; title:string; description:string; path:string|null}[];
  threads?: Thread[];
  month?: {spent:number;reserved:number;limit:number;runMax:number;maxEditUsd?:number;extra:number;included:number;available:number;canBuy:boolean;czkPerUsd:number;capped:boolean};
  sources?: {title:string;url:string}[];
  usage?: { runs: number; estimatedUsd: number } | null;
  history?: Item[];
  active?: { article?:boolean; published?:boolean; previewKey?:string; page?:string; state:string; cancel:string; stage?:string } | null;
  closed?: { id:string; updated_at:string }[];
  templates?: { name:string; text:string }[];
  site: { slug: string; name: string }; messages: BotMessage[]; requests: OpenRequest[]; can_approve?: boolean; note?: string };

const now = () => new Date().toISOString();

type ChatImage = { data: string; type: "image/jpeg" };
async function readChatImage(file: File): Promise<ChatImage> {
  if (!["image/jpeg","image/png","image/webp"].includes(file.type) || file.size > 12_000_000) throw new Error("Vyberte obrázek JPG, PNG nebo WebP do 12 MB.");
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("Obrázek se nepodařilo načíst.");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const data = canvas.toDataURL("image/jpeg", 0.78).split(",")[1];
    if (!data || data.length > 800000) throw new Error("Obrázek je příliš velký.");
    return { data, type:"image/jpeg" };
  } finally { bitmap.close(); }
}

type AnnotationSend = {page:string; message:string; image?:ChatImage};
async function annotationCall(api:string,body:Record<string,unknown>) {
  const res=await fetch(api,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)});
  const json=await res.json();
  if(!res.ok || json.status!=="success") throw Error(json.message || "Náhled se nepodařilo načíst.");
  return json.data;
}

function ChatScreenshot({api,thread,value,text,preview,page}:{api:string;thread:string;value:string;text:string;preview?:string;page?:string}) {
  const {t}=useLanguage();
  const [data,setData]=useState("");
  const [large,setLarge]=useState(false);
  const [after,setAfter]=useState("");
  useEffect(()=>{
    setAfter("");
    if(!preview || !page)return;
    const regions=Array.from(text.matchAll(/^Označené místo · .* · \[([0-9,]+)\]$/gm),match=>match[1].split(",").map(Number));
    if(!regions.length || regions.length>6)return;
    let alive=true;
    const frame=document.createElement("iframe");
    frame.sandbox.add("allow-same-origin");
    frame.referrerPolicy="no-referrer";
    frame.setAttribute("aria-hidden","true");
    frame.style.cssText="position:fixed;left:-10000px;top:0;pointer-events:none;border:0";
    async function compare(){
      const result=await annotationCall(api,{op:"annotate",page,thread,value:preview});
      if(!alive || result.preview!==preview)return;
      const shots:Mark[]=[];
      for(const coords of regions){
        const [x,y,width,height,vw,vh,sx,sy]=coords;
        if(!alive || coords.length!==8 || !width || !height || !vw || !vh || vw>4096 || vh>4096 ||
          x+width>vw+1 || y+height>vh+1 || sx>100000 || sy>100000)return;
        frame.width=String(vw);frame.height=String(vh);
        if(!frame.isConnected){
          const loaded=new Promise<void>(resolve=>{frame.onload=()=>resolve();});
          frame.srcdoc=result.html;
          document.body.append(frame);
          await loaded;
        }
        if(!alive)return;
        const doc=frame.contentDocument!;
        doc.defaultView!.scrollTo({left:sx,top:sy,behavior:"instant"});
        await doc.fonts.ready;
        await new Promise(resolve=>requestAnimationFrame(resolve));
        if(!alive)return;
        const image=await capture(doc,{x,y,width,height});
        shots.push({point:"",message:"",image});
      }
      const updated=await combine(shots);
      if(alive && updated)setAfter(updated);
    }
    void compare().catch(()=>{if(alive)setAfter("error");}).finally(()=>frame.remove());
    return ()=>{alive=false;frame.remove();};
  },[api,page,preview,text,thread]);
  useEffect(()=>{
    let alive=true;
    annotationCall(api,{op:"screenshot",thread,value}).then(result=>{if(alive)setData(result.data);}).catch(()=>{if(alive)setData("error");});
    return ()=>{alive=false;};
  },[api,thread,value]);
  if(!data)return null;
  if(data==="error")return <p>{t("Snímek není dostupný.","Screenshot unavailable.")}</p>;
  return <button type="button" className="mt-2 block text-left text-xs" aria-expanded={large} onClick={()=>setLarge(!large)}>
    {after && t("Původní místo","Original area")}
    <img alt={t("Snímek anotace","Annotation screenshot")} className={large?"w-full":"max-h-36 rounded border"} src={"data:image/jpeg;base64,"+data}/>
    {after==="error" ? t("Porovnání není dostupné.","Comparison unavailable.") : after && <>
      {t("Stejné místo v novém náhledu","Same area in the latest preview")}
      <img alt={t("Po úpravě","After edit")} className={large?"w-full":"max-h-36 rounded border"} src={"data:image/jpeg;base64,"+after}/>
    </>}
  </button>;
}

type PreviewTarget={thread:string;page:string;value:string};
function AnnotationCanvas({api,initial,preview,submit,back,busy}:{api:string;preview?:PreviewTarget;initial?:string;submit:(value:AnnotationSend)=>Promise<void>;back:()=>void;busy:boolean}) {
  const {t}=useLanguage();
  const [pages,setPages]=useState<string[]>([]);
  const [page,setPage]=useState("");
  const [html,setHtml]=useState("");
  const [error,setError]=useState("");
  const [point,setPoint]=useState("");
  const [message,setMessage]=useState("");
  const [image,setImage]=useState<ChatImage>();
  const [loading,setLoading]=useState(false);
  const [marks,setMarks]=useState<Mark[]>([]);
  const request = useRef(0);
  const input=useRef<HTMLTextAreaElement>(null);
  const current = ():Mark => ({point, message:message.trim(), image:image?.data});
  const ready = Boolean(point && message.trim() && !busy && !loading);
  const add = () => {
    setMarks([...marks,current()]);
    setPoint(""); setMessage(""); setImage(undefined);
  };
  useEffect(()=>{
    let alive=true;
    if(preview){setPage(preview.page);setPages([preview.page]);return;}
    annotationCall(api,{op:"pages"}).then(data=>{
      if(!alive)return;
      const list:string[]=data.pages;
      if(!list.length) throw Error(t("Tento web nemá stránky dostupné k anotování.","No pages available for annotation."));
      setPages(list);
      const route=initial?.startsWith("/") ? initial.slice(1).replace(/\/$/,"") : "";
      const [locale,slug]=route.split("/");
      const localized=locale && list.find(p=>p==="src/content/stranky/"+locale+"/"+(slug || "index")+".json");
      const matches=route ? list.filter(p=>p.endsWith("/"+route+".json")) : [];
      const target=list.find(p=>p===initial) || localized || matches.find(p=>p.includes("/cs/")) || matches[0];
      if(initial && initial!=="/" && !target) {
        setError(t("Tato stránka není k dispozici. Vyberte jinou stránku.","This page is unavailable. Select another page."));
        return;
      }
      setPage(target || list.find(p=>p.endsWith("/cs/index.json")) || list[0]);
    }).catch(err=>{if(alive)setError(err.message);});
    return ()=>{alive=false;};
  },[api,initial,preview]);
  useEffect(()=>{
    if(!page)return;
    let alive=true;
    request.current++; setHtml("");setError("");setPoint("");setLoading(false);
    annotationCall(api,{op:"annotate",page,...preview}).then(data=>{
      if(preview && data.preview!==preview.value) throw Error(t("Náhled už není aktuální.","Preview is no longer current."));
      if(alive)setHtml(data.html);
    }).catch(err=>{if(alive)setError(err.message);});
    return ()=>{alive=false;};
  },[api,page,preview]);
  const frame=useRef<HTMLIFrameElement>(null);
  async function take(doc:Document,node:Element,rect:Selection) {
    if(!doc.defaultView?.frameElement?.isConnected)return;
    const id=++request.current;
    doc.querySelector("[data-selected-annotation]")?.removeAttribute("data-selected-annotation");
    node.setAttribute("data-selected-annotation","");
    const label=node===doc.documentElement ? "" : (node.getAttribute("alt")||node.textContent||"").replace(/\s+/g," ").trim().slice(0,120);
    const area=node.closest("[data-visual-block]")?.getAttribute("data-visual-block")??node.closest("section")?.querySelector("h1,h2")?.textContent?.slice(0,60);
    const tag=node.closest("[data-visual-field]")?.getAttribute("data-visual-field")??(node===doc.documentElement ? t("Viditelná část webu","Visible page") : node.tagName.toLowerCase());
    const view=doc.defaultView!;
    const geometry=[rect.x,rect.y,rect.width,rect.height,view.innerWidth,view.innerHeight,view.scrollX,view.scrollY].map(Math.round);
    const url=new URL(doc.baseURI);
    setPoint([area,tag,label,url.origin+url.pathname,"["+geometry.join(",")+"]"].filter(Boolean).join(" · "));
    setError(""); setLoading(true); setImage(undefined);
    try {
      const data=await capture(doc,rect);
      if(request.current===id)setImage({type:"image/jpeg",data});
    } catch {
      if(request.current===id)setError(t("Snímek se nepodařilo pořídit. Vyberte místo znovu nebo přiložte obrázek.","Capture failed. Select again or attach an image."));
    } finally {
      if(request.current===id)setLoading(false);
    }
  }
  async function attach(file?:File) {
    if(!file || loading || busy)return;
    setLoading(true);
    try{setImage(await readChatImage(file));setError("");}catch(err){setError((err as Error).message);}finally{setLoading(false);}
  }
  return <div className="flex min-h-0 flex-1 flex-col gap-2 p-3">
    <div className="flex items-center gap-2">
      <Button type="button" size="sm" variant="outline" disabled={busy} onClick={back}>{t("Zpět do chatu","Back to chat")}</Button>
      {preview ? <p className="text-sm font-medium">{t("Náhled úpravy","Change preview")}</p> : <select aria-label={t("Stránka k anotaci","Page to annotate")} className="min-w-0 flex-1 rounded-md border bg-background p-2 text-sm" disabled={busy || loading || marks.length>0 || !!message.trim()} value={page} onChange={event=>{setPage(event.target.value);setImage(undefined);}}>
        {!page && <option value="" disabled>{t("Vyberte stránku","Choose page")}</option>}
        {pages.map(p=><option key={p} value={p}>{p.replace("src/content/stranky/","").replace(".json","").replace("/index"," / "+t("Úvod","Home"))}</option>)}
      </select>}
    </div>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {html ? <iframe ref={frame} key={page} title={t("Označte místo na webu","Mark the spot on your website")} className="min-h-24 w-full flex-1 rounded-lg border" srcDoc={html} sandbox="allow-same-origin" referrerPolicy="no-referrer" onLoad={event=>{
      const doc=event.currentTarget.contentDocument;
      if(!doc)return;
      selectArea(doc,(node,rect)=>void take(doc,node,rect));

    }}/> : <div className="flex-1">{!error && <Loader2 className="animate-spin"/>}</div>}
    <form className="max-h-[42dvh] space-y-2 overflow-auto" onSubmit={async event=>{
      event.preventDefault();
      if(busy || loading || (!ready && (!marks.length || point || message.trim())))return;
      setLoading(true);
      try {
        const batch=ready ? [...marks,current()] : marks;
        const text=batch.map((mark,i)=>"Anotace "+(i+1)+" · "+mark.message+"\nOznačené místo · "+mark.point).join("\n\n");
        if(text.length>8000)throw Error(t("Zkraťte prosím připomínky na 8 000 znaků.","Shorten the comments to 8,000 characters."));
        const data=await combine(batch);
        await submit({page,message:text,image:data?{type:"image/jpeg",data}:undefined});
      } catch(err){setError((err as Error).message);}
      finally{setLoading(false);}
    }}>
      {marks.map((mark,i)=><div key={i} className="flex items-center gap-2 text-sm">
        <span className="min-w-0 flex-1 truncate">{i+1}. {mark.message}</span>
        <Button type="button" size="sm" variant="ghost" disabled={busy || loading} onClick={()=>setMarks(marks.filter((_,index)=>index!==i))}>{t("Odebrat","Remove")}</Button>
      </div>)}
      <p className="truncate text-sm font-medium" title={point.split(" · [")[0]}>{loading ? t("Zpracovávám snímek…","Processing screenshot…") : point.split(" · [")[0]||t("Klikněte na prvek nebo tažením označte výřez.","Click an element or drag to select an area.")}</p>
      <Textarea ref={input} value={message} maxLength={7000} className="max-h-24 min-h-14" disabled={busy} onChange={event=>setMessage(event.target.value)} onPaste={event=>{
        const file=event.clipboardData.files[0];if(file){event.preventDefault();void attach(file);}
      }} placeholder={t("Co zde chcete změnit?","What should change here?")}/>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button type="button" size="sm" variant="outline" disabled={!html || loading || busy} onClick={()=>{
          const doc=frame.current?.contentDocument;
          const view=doc?.defaultView;
          if(doc && view)void take(doc,doc.documentElement,{x:0,y:0,width:view.innerWidth,height:view.innerHeight});
        }}><Camera className="size-4"/>{t("Pořídit snímek","Take screenshot")}</Button>
        {image ? <button className="flex items-center gap-2 text-xs" type="button" onClick={()=>setImage(undefined)}><img className="h-16 max-w-32 object-contain" alt={t("Snímek anotace","Annotation screenshot")} src={"data:image/jpeg;base64,"+image.data}/>{t("Odebrat snímek","Remove screenshot")}</button> :
        <label className="cursor-pointer rounded border px-3 py-2 text-xs focus-within:ring-2">{t("Nahrát obrázek","Upload image")}<input type="file" className="sr-only" accept="image/png,image/jpeg,image/webp" onChange={event=>void attach(event.target.files?.[0])}/></label>}
        {ready && marks.length<5 && <Button type="button" variant="outline" onClick={add}>{t("Přidat další","Add another")}</Button>}
        <Button type="submit" disabled={busy || loading || (!ready && (!marks.length || !!point || !!message.trim()))}>{marks.length ? t("Odeslat připomínky","Send comments") : preview ? t("Odeslat do tohoto chatu","Send to this chat") : t("Odeslat do nového chatu","Send to new chat")}</Button>
      </div>
    </form>
  </div>;
}

export function BotChat({ inline = false }: { inline?: boolean }) {
  const { t } = useLanguage();
  const { config } = useConfig();
  const enabledRepo = Boolean(config?.repo?.startsWith(CONTENT_REPO_PREFIX));
  const apiUrl = config ? `/api/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}/webs-bot` : "";
  const storageKey = config ? `webs-bot-chat:${config.owner}/${config.repo}` : "";

  const [available, setAvailable] = useState<boolean | null>(null);
  const [open, setOpen] = useState(false);
  const [annotations, setAnnotations] = useState(false);
  const [annotationSource, setAnnotationSource] = useState<string>();
  const [annotationPath, setAnnotationPath] = useState<string>();
  const [annotationReview, setAnnotationReview] = useState<string>();
  const [canApprove, setCanApprove] = useState<boolean>();
  const [savingLimit, setSavingLimit] = useState(false);
  const [items, setItems] = useState<Item[]>([]);
  const [requests, setRequests] = useState<OpenRequest[]>([]);
  const [secure,setSecure]=useState(false);
  const [active,setActive]=useState<ChatResponse["active"]>();
  const [archive,setArchive]=useState(false);
  const [offline,setOffline]=useState(false);
  const misses=useRef(0);
  const [confirmation,setConfirmation]=useState<ChatResponse["confirmation"]>();
  const [threads, setThreads] = useState<Thread[]>([]);
  const [usage, setUsage] = useState<ChatResponse["usage"]>();
  const [thread, setThread] = useState(() => crypto.randomUUID());
  const threadRef = useRef(thread);
  const [topics,setTopics]=useState<Record<string,string>>({});
  const topic=topics[thread]??"";
  const researchByThread=useRef(new Map<string,string>());
  const [month,setMonth]=useState<ChatResponse["month"]>();
  const [sources,setSources]=useState<ChatResponse["sources"]>();
  const drafts = useRef(new Map<string, {text: string; image?: ChatImage}>());
  const [image, setImage] = useState<ChatImage>();
  const [readingImage, setReadingImage] = useState(false);
  const composer = useRef<HTMLTextAreaElement>(null);
  const [seen,setSeen] = useState<Record<string,string>>({});
  const [screenshots,setScreenshots]=useState<string[]>([]);
  const [screen,setScreen]=useState<string>();
  const [previewTarget,setPreviewTarget]=useState<PreviewTarget>();
  const [canvas,setCanvas]=useState(false);
  const [feedback,setFeedback] = useState<NonNullable<ChatResponse["annotations"]>>([]);
  const fileInput = useRef<HTMLInputElement>(null);

  async function attach(file?: File) {
    if (!file || sending || readingImage) return;
    setReadingImage(true);
    setError(null);
    try { setImage(await readChatImage(file)); }
    catch (error) { setError((error as Error).message); }
    finally { setReadingImage(false); }
  }
  const [note, setNote] = useState<string>();
  const [templates,setTemplates]=useState<NonNullable<ChatResponse["templates"]>>([]);
  const sequence=useRef(0);
  const [unread, setUnread] = useState(0);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const openRef = useRef(open);
  openRef.current = open;

  useEffect(() => {
    try { if (storageKey) window.localStorage.removeItem(storageKey); } catch {}
  }, [storageKey]);

  const append = useCallback(
    (next: Item[]) => {
      if (!next.length) return;
      setItems((prev) => {
        const seen = new Set(prev.map((i) => i.key));
        const merged = [...prev, ...next.filter((i) => !seen.has(i.key))];
        return merged.slice(-HISTORY_LIMIT);
      });
    },
    [],
  );

  const call = useCallback(
    async (payload: Record<string, string | ChatImage>): Promise<ChatResponse | null> => {
      const seq = ++sequence.current;
      const requestedThread = threadRef.current;
      const research=payload.op==="send" ? researchByThread.current.get(requestedThread)?.trim() : "";
      if(research && !/^[\p{L}\p{M}][\p{L}\p{M} ,'-]{2,84}$/u.test(research)) throw new Error(t("Téma musí mít 3 až 85 znaků bez čísel a odkazů.","Enter a topic of 3–85 characters without numbers or links."));
      const body = { ...payload, thread: requestedThread, ...(research?{research}:{}) };
      const res = await fetch(apiUrl, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), ...(payload.op==="poll"?{signal:AbortSignal.timeout(12000)}:{}) });
      const json: any = await res.json().catch(() => null);
      if (res.status === 404) {
        setAvailable(false);
        return null;
      }
      if (!res.ok || json?.status !== "success") throw new Error(json?.message || "Bot teď neodpovídá, zkuste to prosím za chvíli.");
      const data = json.data as ChatResponse;
      if(research) {researchByThread.current.delete(requestedThread);setTopics(prev=>({...prev,[requestedThread]:""}));}
      if (requestedThread !== threadRef.current || (seq!==sequence.current && payload.op==="poll")) return data;
      setAvailable(true);
      misses.current=0;
      setOffline(false);
      if(payload.op!=="poll") setConfirmation(data.confirmation);
      if (data.history) {
        setSecure(true);
        setActive(data.active);
        setScreenshots(data.screenshots??[]);
        setFeedback(data.annotations ?? []);
        setThreads(data.threads ?? []);
        setMonth(data.month);
        setSources(data.sources);
        setUsage(data.usage);
        setTemplates(data.templates ?? []);
        setItems(prev=>JSON.stringify(prev)===JSON.stringify(data.history)?prev:data.history!);
      }
      const fromBot: Item[] = data.messages.map((m) => ({ kind: "bot", key: `bot-${m.id}`, ...m }));
      if (!data.history) append(fromBot);
      if (data.note) setNote(data.note);
      if (fromBot.length && !openRef.current) setUnread((n) => n + fromBot.length);
      setRequests(data.requests ?? []);
      setCanApprove(data.can_approve);
      return data;
    },
    [apiUrl, append, t, active?.state],
  );

  // Dotazování na nové zprávy: často při otevřeném panelu, jinak jen občas.
  useEffect(() => {
    if (!enabledRepo || !apiUrl || available === false || sending || savingLimit) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    let polling=false;
    const tick = async () => {
      if(polling)return;
      polling=true;
      try {
        await call({ op: "poll" });
      } catch (err: any) {
        if (alive && openRef.current && ++misses.current>=3) setOffline(true);
      }
      polling=false;
      if (alive) timer = setTimeout(tick, openRef.current ? POLL_OPEN_MS : POLL_CLOSED_MS);
    };
    const refreshPreview = () => {
      if (openRef.current && active?.state==="preview") {
        clearTimeout(timer);
        void tick();
      }
    };
    window.addEventListener("focus",refreshPreview);
    tick();
    return () => {
      window.removeEventListener("focus",refreshPreview);
      alive = false;
      clearTimeout(timer);
    };
  }, [apiUrl, available, call, enabledRepo, open, sending, savingLimit, thread, active?.state]);

  useEffect(() => {
    if (open) setUnread(0);
  }, [open]);

  useEffect(() => {
    if (open) listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [items, open, feedback.length]);

  function focusMessage() {
    composer.current?.focus({preventScroll:true});
  }
  useEffect(() => {
    if (open && !canvas && !annotations) focusMessage();
  }, [open, canvas, annotations, thread]);

  function selectThread(next: string) {
    focusMessage();
    const card = threads.find(item=>item.thread_id===next);
    if(card) {
      const version = card.state + card.updated_at;
      setSeen(previous=>({...previous,[card.id]:version}));
      try { localStorage.setItem(storageKey+":seen:"+card.id,version); } catch {}
    }
    if (sending || readingImage || next === threadRef.current) return;
    if(text.trim() || image) drafts.current.set(threadRef.current, {text,image});
    else drafts.current.delete(threadRef.current);
    setConfirmation(undefined);
    threadRef.current = next;
    setThread(next);
    setText(drafts.current.get(next)?.text ?? "");
    setImage(drafts.current.get(next)?.image);
    setItems([]);
    setScreenshots([]);setScreen(undefined);
    setFeedback([]);
    setRequests([]);
    setSources(undefined);
    setUsage(undefined);
    setActive(undefined);
    setNote(undefined);
    setError(null);
  }
  const [buying,setBuying] = useState(false);
  const [usageOpen, setUsageOpen] = useState(false);
  const editLimitId = useId();
  const [editLimit, setEditLimit] = useState<string | null>(null);
  const [limitError, setLimitError] = useState("");
  const [amount,setAmount] = useState(100);
  const [paying,setPaying] = useState(false);
  const [creditNote,setCreditNote] = useState("");
  const purchase = useRef("");
  const low = Boolean(month && month.available < 0.5);
  const money = (czk:number) => new Intl.NumberFormat(t("cs-CZ","en-GB"), {
    style:"currency",currency:"CZK",minimumFractionDigits:0,maximumFractionDigits:2,
  }).format(czk);
  const cost = (usd:number) => money(usd * (month?.czkPerUsd ?? 25));

  async function updateEditLimit() {
    if (savingLimit || editLimit === null || !month?.maxEditUsd) return;
    const entered = editLimit.trim().replace(",", ".");
    const amount = Math.round(Number(entered) * 100);
    if (!/^\d+(?:\.\d{1,2})?$/.test(entered) || amount % month.czkPerUsd !== 0 ||
        amount < month.czkPerUsd * 50 || amount > month.maxEditUsd * month.czkPerUsd * 100) {
      setLimitError(t("Zadejte částku v uvedeném rozmezí po 0,25 Kč.", "Enter an amount in the displayed range, in steps of CZK 0.25."));
      return;
    }
    setSavingLimit(true);
    setLimitError("");
    try {
      const result = await call({op: "editLimit", value: String(amount)});
      if (!result?.month) throw new Error(t("Strop se nepodařilo uložit.", "Could not save the limit."));
      setEditLimit(null);
    } catch (error) {
      setLimitError(error instanceof Error ? error.message : t("Strop se nepodařilo uložit.", "Could not save the limit."));
    } finally {
      setSavingLimit(false);
    }
  }

  async function buyCredit() {
    if (paying || !month?.canBuy) return;
    setPaying(true);
    setError(null);
    try {
      purchase.current ||= crypto.randomUUID();
      const response = await fetch(apiUrl,{method:"POST",headers:{"content-type":"application/json"},
        body:JSON.stringify({op:"credit",action:String(amount*100),value:purchase.current})});
      const result = await response.json();
      if (!response.ok || !result.data?.url) throw Error(result.message || t("Platbu nelze otevřít.","Unable to open checkout."));
      const url = new URL(result.data.url);
      if (url.origin !== "https://checkout.stripe.com") throw Error(t("Neplatná platební adresa.","Invalid payment address."));
      window.location.assign(url.href);
    } catch (err) {
      setError((err as Error).message);
      setPaying(false);
    }
  }

  useEffect(() => {
    if (!apiUrl) return;
    const url = new URL(window.location.href);
    const id = url.searchParams.get("aiCredit");
    if (!id || (id!=="cancel" && !/^[a-f0-9-]{36}$/.test(id))) return;
    setOpen(true);
    const finish = () => {
      url.searchParams.delete("aiCredit");
      window.history.replaceState(window.history.state,"",url.href);
    };
    if (id==="cancel") {
      setCreditNote(t("Platbu jste nedokončili. Kredit se nezměnil.","Checkout cancelled. Your credit is unchanged."));
      finish();
      return;
    }
    let active=true;
    let timer:ReturnType<typeof setTimeout>;
    const confirm = async (attempt:number) => {
      setCreditNote(t("Ověřujeme platbu…","Confirming payment…"));
      try {
        const res=await fetch(apiUrl,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({op:"creditStatus",value:id})});
        const result=await res.json();
        if (!active) return;
        if (res.ok && result.data?.paid) {
          setCreditNote(t("Připsaný kredit","Credit added")+" · "+money(result.data.amount/100));
          finish();
          return;
        }
      } catch { /* The webhook can still confirm payment. */ }
      if (!active) return;
      if (attempt<5) timer=setTimeout(()=>void confirm(attempt+1),2500);
      else setCreditNote(t("Čekáme na potvrzení platby. Neplaťte znovu, zkontrolujte zůstatek později.","Payment is pending. Please do not pay again. Check your balance later."));
    };
    void confirm(0);
    return ()=>{active=false;clearTimeout(timer);};
  },[apiUrl]);
  const running=active?.state==="running";
  const canCancel=active && ["collecting","preview","failed"].includes(active.state);
  async function cancelEdit() {
    if(!active || sending || (!running && !window.confirm(t("Zrušit rozpracovanou úpravu?","Cancel this edit?")))) return;
    setSending(true);
    setError(null);
    try {
      if(!await call({op:"action",action:"cancel_request",value:active.cancel})) throw Error(t("Úpravu se nepodařilo zastavit.","Could not stop the edit."));
    } catch(error) {
      setError((error as Error).message);
    } finally {
      setSending(false);
      composer.current?.focus();
    }
  }
  const send = async () => {
    const message = text.trim();
    if ((!message && !image) || sending || readingImage || (typeof running!=="undefined" && running)) return;
    setSending(true);
    setError(null);
    setNote(undefined);
    if (!secure) append([{ kind: "client", key: `client-${Date.now()}`, text: message, at: now() }]);
    try {
      const response = await call({ op: "send", text: message || t("Vlož přiloženou fotku na stránku.", "Use the attached photo on the page."), ...(image ? {image} : {}) });
      if (!response) throw new Error("Zprávu se nepodařilo odeslat. Chat pro tento web není dostupný; zadání zůstalo zachované.");
      setImage(undefined);
      setText((current) => current.trim() === message ? "" : current);
    } catch (err: any) {
      setError(err?.message ?? String(err));
    } finally {
      setSending(false);
    }
  };

  const press = async (item: Extract<Item, { kind: "bot" }>, action: ChatAction) => {
    setError(null);
    setItems((prev) => {
      const next = prev.map((i) => (i.key === item.key ? { ...i, used: true } : i));

      return next;
    });
    append([{ kind: "client", key: `client-${Date.now()}`, text: action.label, at: now() }]);
    try {
      const response = await call({ op: "action", action: action.action, value: action.value });
      if (!response) throw new Error("Akci se nepodařilo odeslat. Zkuste to znovu.");
    } catch (err: any) {
      setError(err?.message ?? String(err));
      setItems((prev) => prev.map((message) => message.key === item.key ? { ...message, used: false } : message));
    }
  };

  useEffect(() => {
    const openDraft = (event: Event) => {
      const detail = (event as CustomEvent<{text?: string; annotations?: boolean; path?: string; source?: string; reviewUrl?: string}>).detail;
      if (typeof detail?.text === "string") setText(detail.text);
      setCanvas(false);setPreviewTarget(undefined);
      setAnnotations(detail?.annotations === true);
      setAnnotationSource(detail?.annotations && detail.source?.startsWith("stranky/") ? "src/content/"+detail.source : undefined);
      setAnnotationPath(detail?.annotations ? normalizeAnnotationPath(detail.path) : undefined);
      setAnnotationReview(detail?.annotations ? annotationReviewUrl(detail.reviewUrl) : undefined);
      setOpen(true);
    };
    window.addEventListener("webs-open-chat", openDraft);
    return () => window.removeEventListener("webs-open-chat", openDraft);
  }, []);

  if (!enabledRepo || (!available && !open)) return null;
  const directAnnotation = annotations && secure;
  const waitingForAccess = annotations && available === null && !error && !offline;
  const showCanvas = canvas || directAnnotation;
  const cards = [...threads];
  for(const [id,draft] of [...drafts.current, [thread,{text,image}] as const]) {
    if (!cards.some(item=>item.thread_id===id) && (id===thread ? text.trim() || image : draft.text.trim() || draft.image)) {
      cards.unshift({id,thread_id:id,state:"draft",title:(id===thread ? text : draft.text).trim() || t("Obrázek","Image")});
    }
  }
  function cardStatus(chat:Thread) {
    const draft = chat.thread_id===thread ? {text,image} : drafts.current.get(chat.thread_id);
    const writing = Boolean(draft?.text.trim() || draft?.image);
    const running = ["running","deploying"].includes(chat.state);
    const done = ["done","closed"].includes(chat.state);
    const ready = chat.state==="preview";
    let read: string | undefined = seen[chat.id];
    try { read ??= localStorage.getItem(storageKey+":seen:"+chat.id) ?? undefined; } catch {}
    const fresh = (ready || done) && read!==chat.state+chat.updated_at;
    return {writing,running,done,ready,fresh,rank:running ? 2 : fresh ? 0 : 1};
  }
  const archived=cards.filter(c=>c.archived).length;
  async function manage(op:"archive"|"restore"|"prepareArticle"|"publishArticle",chat?:Thread) {
    if(sending)return;
    setSending(true);setError(null);setNote(undefined);
    try {
      const data=await call({op,...(chat?{conversation:chat.id}:{}),...(op==="publishArticle" && confirmation?{value:confirmation.sha}:{})});
      if(!data)return;
      if(op==="restore")setArchive(false);
      if(op==="archive" && chat?.thread_id===thread)selectThread(crypto.randomUUID());
    }catch(err){setError((err as Error).message);setConfirmation(undefined);}
    finally{setSending(false);}
  }
  const sorted = cards.filter(c=>Boolean(c.archived)===archive).map(chat=>({chat,...cardStatus(chat)})).sort((a,b)=>a.rank-b.rank);
  const lastAnnotation = items.findLast(item=>item.kind==="client" && item.screenshot);
  const review = requests.find(r=>r.id===threads.find(item=>item.thread_id===thread)?.id);
  const openPreview=active?.state==="preview" && active.previewKey && active.page ? ()=>{
    if(sending || readingImage)return;
    setPreviewTarget({thread,page:active.page!,value:active.previewKey!});
    setCanvas(true);
  } : undefined;
  const reviewUrl = openPreview ? undefined : annotationReviewUrl(review?.annotation_url);
  const usageLabel = usage && cost(usage.estimatedUsd);
  const annotatableRequests = requests.flatMap(request => {
    const url = websiteUrl(request.annotation_url);
    return url ? [{ ...request, url: url.href }] : [];
  });
  const pageRequests = annotatableRequests.filter(request => annotationPath && normalizeAnnotationPath(request.annotation_path) === annotationPath);
  const otherRequests = annotatableRequests.filter(request => !pageRequests.includes(request));
  const annotationRequests = [...pageRequests, ...otherRequests].filter(request => request.url !== annotationReview);

  return (
    <>
      <Button
        type="button"
        onClick={() => { setCanvas(false);setPreviewTarget(undefined);setAnnotations(false); setOpen(true); }}
        variant="default"
        className={cn("rounded-full bg-primary px-4 font-semibold text-primary-foreground hover:bg-primary/85", inline ? "m-3 h-11 self-end sm:m-6" : "fixed bottom-4 right-4 z-40 h-11 shadow-lg")}
        aria-label={unread ? t(`Chat s botem, ${unread} nových zpráv`, `Chat with the bot, ${unread} new messages`) : t("Chat s botem", "Chat with the bot")}
      >
        <MessageCircle className="size-4" />
        <span><UiText text={"Napsat botovi"} /></span>
        {unread > 0 && <span className="ml-1 rounded-full bg-background px-1.5 text-xs font-semibold text-foreground">{unread}</span>}
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent onOpenAutoFocus={event=>{if(composer.current){event.preventDefault();focusMessage();}}} side="right" className={cn("flex w-full flex-col gap-0 overflow-hidden p-0", showCanvas || waitingForAccess ? "sm:max-w-none sm:w-[94vw]" : annotations ? "sm:max-w-lg" : "sm:inset-y-4 sm:right-4 sm:h-auto sm:w-[calc(100%_-_2rem)] sm:max-w-none sm:rounded-xl sm:border lg:w-[max(50vw,36rem)]")}>
          {waitingForAccess ? <SheetHeader className="p-4">
            <SheetTitle>{t("Anotace na webu","Annotate website")}</SheetTitle>
            <SheetDescription>{t("Načítám stránku…","Loading page…")}</SheetDescription>
          </SheetHeader> : showCanvas ? <>
            <SheetHeader className="border-b px-4 py-2"><SheetTitle>{t("Anotace na webu","Annotate website")}</SheetTitle><SheetDescription className="sr-only">{t("Vyberte stránku a označte místo.","Select a page and mark a spot.")}</SheetDescription></SheetHeader>
            {directAnnotation && annotationReview && <a className="px-4 pt-2 text-sm underline" href={annotationReview} target="_blank" rel="noreferrer">{t("Otevřít náhled s anotacemi","Open preview with annotations")}</a>}
            <AnnotationCanvas api={apiUrl} preview={previewTarget} initial={directAnnotation ? annotationSource ?? annotationPath : active?.page} busy={sending} back={()=>{setCanvas(false);setPreviewTarget(undefined);setAnnotations(false);}} submit={async value=>{
              const next=previewTarget?.thread ?? crypto.randomUUID();
              setSending(true);
              try{
                await annotationCall(apiUrl,{op:"send",thread:next,text:value.message,page:value.page,annotation:true,...(previewTarget?{value:previewTarget.value}:{}),...(value.image?{image:value.image}:{})});
                if(!previewTarget) selectThread(next);
                setCanvas(false);setPreviewTarget(undefined);setAnnotations(false);
              } finally{setSending(false);}
            }}/>
          </> : annotations ? <>
            <SheetHeader className="border-b p-4">
              <SheetTitle>{t("Anotace k náhledům", "Preview annotations")}</SheetTitle>
              <SheetDescription>{t("V náhledu můžete procházet web a přidávat připomínky.", "Browse the website in the preview and leave feedback.")}</SheetDescription>
            </SheetHeader>
            <div className="space-y-2 overflow-auto p-4" aria-live="polite">
              {annotationReview && <Button asChild className="w-full justify-between">
                <a href={annotationReview} target="_blank" rel="noreferrer">
                  {t("Otevřít náhled s anotacemi", "Open preview with annotations")}<ExternalLink aria-hidden />
                </a>
              </Button>}
              {!annotationReview && (error ? <p role="alert" className="text-sm text-destructive">{error}</p> : available === null ? (
                <p className="text-sm text-muted-foreground">{t("Načítají se náhledy…", "Loading previews…")}</p>
              ) : !annotationRequests.length && (
                <div className="space-y-2">
                  {threads.filter(chat=>chat.state==="preview" && chat.thread_id!==thread).map(chat=><Button className="w-full justify-start truncate" variant="outline" key={chat.id} onClick={()=>{selectThread(chat.thread_id);}}>{chat.title || t("Náhled","Preview")}</Button>)}
                  <p className="text-sm text-muted-foreground">{canApprove === false
                    ? t("Náhledy s anotacemi jsou dostupné schvalovatelům webu.", "Website approvers can access previews with annotations.")
                    : t("Vyberte připravený náhled. Pokud ještě žádný nemáte, nejdřív zadejte úpravu v chatu.", "Choose a preview. If none are available, first request a change in chat.")}</p>
                  {available && <Button type="button" variant="outline" onClick={() => setAnnotations(false)}>
                    {t("Otevřít chat k webu", "Open website chat")}
                  </Button>}
                </div>
              ))}
              {annotationRequests.length>0 && <Button type="button" variant="ghost" onClick={()=>setAnnotations(false)}>{t("Zpět do chatu","Back to chat")}</Button>}
              {annotationRequests.map(request => (
                <Button key={request.id} asChild variant="outline" className="w-full justify-between">
                  <a href={request.url} target="_blank" rel="noreferrer">
                    {pageRequests.includes(request)
                      ? t("Otevřít náhled s anotacemi", "Open preview with annotations")
                      : `${t("Náhled webu", "Website preview")} · ${request.kind}`}
                    <ExternalLink aria-hidden="true" />
                  </a>
                </Button>
              ))}
            </div>
          </> : <>
          <SheetHeader className="gap-1 border-b px-4 py-3 pr-10">
            <SheetTitle className="sr-only">{t("Chat s botem","Website chat")}</SheetTitle>
            <SheetDescription className="text-xs">{t("Popište úpravu nebo zadejte téma článku. Před zveřejněním návrh schválíte.","Describe a change or an article topic. Review the result before publishing.")}</SheetDescription>
            <a className="mt-1 flex items-center gap-3 rounded-lg bg-primary/30 px-3 py-2 text-sm hover:bg-primary/50" href={reviewUrl ?? "#annotations"} target={reviewUrl ? "_blank" : undefined} rel="noreferrer" onClick={event=>{
              if(openPreview){event.preventDefault();openPreview();return;}
              if (!reviewUrl) {event.preventDefault();if(secure){if(!readingImage && !sending)setCanvas(true);return;}setAnnotationPath(undefined);setAnnotationReview(undefined);setAnnotations(true);}
            }}>
              <MousePointerClick aria-hidden className="size-5 shrink-0"/>
              <span><strong>{t("Anotace na webu","Annotate website")}</strong><span className="block text-xs">{t("V náhledu označte přesné místo a přidejte komentář se snímkem obrazovky.","Mark the exact spot in the preview and add a comment with a screenshot.")}</span></span>
              <ExternalLink aria-hidden className="ml-auto size-4 shrink-0" />
            </a>
          </SheetHeader>

          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto lg:flex-row">
          {secure && <aside aria-label={t("Konverzace","Conversations")} className="shrink-0 border-b bg-muted/40 p-3 lg:flex lg:w-44 lg:flex-col lg:border-b-0 lg:border-r 2xl:w-52">
            <Button type="button" variant="outline" className="w-full justify-start" disabled={sending} onClick={() => {setArchive(false);selectThread(crypto.randomUUID());}}><Plus aria-hidden />{t("Nový chat","New chat")}</Button>
            {(archived>0 || archive) && <Button variant="ghost" size="sm" className="mt-1 w-full justify-start text-muted-foreground" aria-pressed={archive} onClick={()=>setArchive(!archive)}><Archive/>{archive?t("Zpět na chaty","Back to chats"):t("Archiv","Archive")+" ("+archived+")"}</Button>}
            <ul className="mt-3 flex max-h-28 gap-2 overflow-auto lg:min-h-0 lg:max-h-none lg:flex-1 lg:flex-col">
              {sorted.map(({chat,writing,running,done,ready,fresh},index) => {
                const selected = chat.thread_id === thread;
                const stateLabel = writing ? t("Rozepsáno","Draft") : running ? t("Zpracovává se","Working") : ready ? t("Ke schválení","Review") : done ? t("Hotovo","Done") : chat.state==="failed" ? t("Chyba","Failed") : t("Čeká na odpověď","Waiting for reply");
                return <li key={chat.id} className={cn("w-44 shrink-0 lg:w-full",running && !sorted[index-1]?.running && "lg:mt-auto")}>
                {running && !sorted[index-1]?.running && <div className="mb-1 text-xs font-medium text-muted-foreground">{t("Zpracovává se","Working")}</div>}
                <div className={cn("flex items-center rounded-lg border",selected ? "border-ring" : "border-transparent",writing ? "bg-[#faf0db] text-[#48361e]" : fresh ? "bg-primary text-primary-foreground" : selected ? "bg-background" : "text-muted-foreground hover:bg-background")}>
                <button type="button" onClick={() => selectThread(chat.thread_id)} disabled={sending} aria-current={selected ? "true" : undefined} title={chat.title ?? undefined} className="min-w-0 flex-1 rounded-lg px-3 py-2 text-left outline-offset-[-2px] hover:bg-black/5 focus-visible:outline-2 focus-visible:outline-ring">
                  <span className="block truncate text-sm font-medium">{chat.title || t("Konverzace","Conversation")}</span>
                  <span className="mt-1 flex items-center gap-1.5 text-xs">{running && <Loader2 aria-hidden className="size-3 animate-spin" />}{done && <Check aria-hidden className="size-3" />}{stateLabel}</span>
                </button>
                {!running && chat.state!=="draft" && <Button type="button" variant="ghost" size="icon-sm" className="shrink-0 max-sm:size-10" disabled={sending || readingImage} title={archive?t("Obnovit chat","Restore chat"):t("Archivovat chat","Archive chat")} aria-label={archive?t("Obnovit chat","Restore chat"):t("Archivovat chat","Archive chat")} onClick={()=>void manage(archive?"restore":"archive",chat)}>{archive?<ArchiveRestore/>:<Archive/>}</Button>}
                {archive && done && <Button variant="ghost" size="icon-sm" className="text-destructive" type="button" disabled={sending} aria-label={t("Smazat chat","Delete chat")} onClick={async()=>{
                  if (!window.confirm(t("Smazat zprávy a přílohy tohoto chatu?","Delete this chat’s messages and attachments?"))) return;
                  setSending(true);
                  try { await call({op:"forget",conversation:chat.id}); } catch (error) { setError((error as Error).message); } finally { setSending(false); }
                }}><Trash2 aria-hidden /></Button>}
                </div></li>;
              })}
            </ul>
          </aside>}
          <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-background">
          {available === false && <p role="alert" className="border-b p-4 text-sm text-destructive"><UiText text={"Chat pro tento web momentálně není dostupný. Zadání níže zůstává zachované; zkuste ho prosím odeslat později."}/></p>}
          {!secure && requests.length > 0 && (
            <div className="space-y-1 border-b bg-muted/50 px-4 py-2 text-xs">
              {requests.map((r) => (
                <div key={r.id} className="flex flex-wrap items-center gap-x-2">
                  <span className="font-medium">{r.kind}:</span>
                  <span className="text-muted-foreground">{r.state_label}</span>
                  {r.channel !== "administrace" && <span className="text-muted-foreground"><UiText text={"(kanál"}/>{r.channel})</span>}
                  {r.preview_url && (
                    <a href={r.preview_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 underline">
                      <UiText text={"náhled"}/><ExternalLink className="size-3" />
                    </a>
                  )}
                </div>
              ))}
            </div>
          )}

          <div ref={listRef} className="min-h-24 flex-1 overflow-y-auto px-4 py-6 sm:px-7" aria-live="polite">
            <div className="mx-auto max-w-[48rem] space-y-5">
            {screenshots.filter(key=>!items.some(item=>item.kind==="client" && item.screenshot===key)).map((key,i)=><Button key={key} type="button" size="sm" variant="outline" onClick={async()=>{
              const expected=thread;
              try{const response=await annotationCall(apiUrl,{op:"screenshot",thread,value:key});if(threadRef.current===expected)setScreen(response.data);}
              catch(err){if(threadRef.current===expected)setError((err as Error).message);}
            }}>{t("Zobrazit snímek","Show screenshot")} {i+1}</Button>)}
            {screen && <button type="button" onClick={()=>setScreen(undefined)}><img src={"data:image/jpeg;base64,"+screen} alt={t("Snímek anotace","Annotation screenshot")}/></button>}
            {items.length === 0 && <p className="text-sm text-muted-foreground"><UiText text={"Zatím žádné zprávy. Napište, co chcete na webu změnit."} /></p>}
            {items.map((item) =>
              item.kind === "client" ? (
                <div key={item.key} className="ml-auto w-fit max-w-[88%] whitespace-pre-wrap break-words rounded-2xl bg-muted px-4 py-2.5 text-sm leading-relaxed">
                  {item.screenshot ? item.text.replace(/^Označené místo · .* · \[[0-9,]+\]$/gm,"").trim() : item.text}
                  {item.screenshot && <ChatScreenshot key={item.screenshot} api={apiUrl} thread={thread} value={item.screenshot}
                    text={item.text} page={active?.page} preview={item===lastAnnotation && active?.state==="preview" ? active.previewKey : undefined}/>}
                  {item.screenshot && item===lastAnnotation && openPreview && <Button variant="outline" type="button" size="sm" onClick={openPreview}>{t("Připomínkovat znovu","Review again")}</Button>}
                </div>
              ) : item.kind === "note" ? (
                <p key={item.key} className="text-center text-xs text-muted-foreground">
                  {item.text}
                </p>
              ) : secure && item.link && item.actions?.length === 2 &&
                item.actions.some(a => a.action === "deploy") && item.actions.some(a => a.action === "reject") ? (
                <PreviewDecision onPreview={openPreview} key={item.key} item={item} onAction={action => void press(item, action)} onFeedback={focusMessage} />
              ) : (
                <div key={item.key} className="space-y-2 break-words text-sm leading-relaxed">
                  <div className="whitespace-pre-wrap">{item.text}</div>
                  {item.image && <img src={item.image.url} alt={item.image.alt} className="w-full rounded-md border" loading="lazy" />}
                  {item.link && (
                    <a
                      href={item.link.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={cn(buttonVariants({ variant: "outline", size: "sm" }), "w-full")}
                    >
                      {item.link.label} <ExternalLink className="size-3.5" />
                    </a>
                  )}
                  {item.actions?.length ? (
                    <div className="flex flex-wrap gap-2">
                      {item.actions.map((a) => (
                        <Button
                          key={`${a.action}-${a.value}`}
                          type="button"
                          size="sm"
                          variant={a.style === "danger" ? "destructive" : a.style === "primary" ? "default" : "secondary"}
                          disabled={item.used}
                          onClick={() => press(item, a)}
                        >
                          {a.label}
                        </Button>
                      ))}
                    </div>
                  ) : null}
                </div>
              ),
            )}
            {feedback.length>0 && (
              <section aria-label={t("Anotace k náhledu","Preview annotations")} className="space-y-2 border-t pt-4 text-sm">
                <h3 className="font-semibold">{t("Anotace k náhledu","Preview annotations")} · {feedback.length}</h3>
                <ol className="divide-y">
                  {feedback.map(point=>{
                    const prompt=[point.title,point.path,point.description].filter(Boolean).join("\n");
                    const draft=[text,prompt].filter(Boolean).join("\n\n");
                    const included=text.includes(prompt);
                    return (
                      <li key={point.id} className="flex flex-wrap items-start justify-between gap-x-3 py-2">
                        <div className="min-w-0 flex-[1_1_14rem] break-words">
                          <strong className="font-medium">{point.title}</strong>
                          {point.path && <span className="ml-2 text-xs text-muted-foreground">{point.path}</span>}
                          <p className="mt-1 whitespace-pre-wrap text-muted-foreground">{point.description}</p>
                        </div>
                        <Button type="button" size="sm" variant="outline" className="mt-1 max-sm:min-h-10" disabled={included || draft.length>8000}
                          onClick={()=>{setText(draft);focusMessage();}}>
                          {included ? t("V zadání","Added") : t("Vložit do zadání","Use in message")}
                        </Button>
                      </li>
                    );
                  })}
                </ol>
              </section>
            )}
            </div>
          </div>

          {offline && <p role="status" className="px-4 py-2 text-sm text-muted-foreground">{t("Obnovuji spojení. Zprávu nemusíte posílat znovu.","Reconnecting. No need to resend.")}</p>}
          {confirmation ? <div className="mx-auto w-full max-w-3xl p-3 text-sm"><p>{t("Zveřejnit článek","Publish article")} „{confirmation.title}“?</p><div className="mt-2 flex flex-wrap items-center gap-2"><a className="underline" target="_blank" rel="noopener noreferrer" href={confirmation.preview}>{t("Náhled","Preview")}</a><Button disabled={sending} onClick={()=>void manage("publishArticle")}>{t("Potvrdit zveřejnění","Confirm publication")}</Button><Button disabled={sending} variant="ghost" onClick={()=>setConfirmation(undefined)}>{t("Zrušit","Cancel")}</Button></div></div> : active?.article && active.state==="done" && !active.published && canApprove && <Button className="mx-auto mb-2" variant="outline" disabled={sending} onClick={()=>void manage("prepareArticle")}>{t("Zveřejnit článek","Publish article")}</Button>}
          {note && <p role="status" className="border-t px-4 py-2 text-sm">{note}</p>}
          {active?.state === "running" && <p role="status" className="mx-auto flex w-[calc(100%_-_2rem)] max-w-[48rem] items-center gap-2 px-1 py-2 text-xs text-muted-foreground"><Loader2 aria-hidden className="size-4 animate-spin" />{active.stage === "planning" ? t("Zjišťuji, čeho se zadání týká","Identifying the requested change") : active.stage === "preview" ? t("Sestavuje se náhled", "Building the preview") : active.stage === "publishing" ? t("Ukládá se zkontrolovaný návrh","Saving the reviewed draft") : active.stage==="research"?t("Hledám podklady k článku","Researching the article"):active.stage==="writing"?t("Píšu koncept článku","Writing the draft"):active.stage==="checking"?t("Kontroluji návrh","Reviewing the draft"):active.stage==="rendering"?t("Vytvářím obrázek","Creating the image"):active.stage === "working" ? t("Připravuji úpravu","Preparing the change") : t("Čeká ve frontě","Waiting in the queue")}</p>}
          {creditNote && <div role="status" className="mx-4 mb-2 flex items-center justify-between gap-2 rounded-xl bg-muted px-3 py-2 text-sm">{creditNote}
            <Button type="button" variant="ghost" size="sm" onClick={()=>setCreditNote("")}>{t("Zavřít","Close")}</Button>
          </div>}
          {buying ? <section className="mx-auto mb-4 w-[calc(100%_-_2rem)] max-w-[48rem] shrink-0 space-y-3 overflow-y-auto rounded-2xl border bg-background p-4 max-h-[72dvh]">
            <div className="flex items-center justify-between"><h3 className="font-semibold">{t("Dobít kredit na AI úpravy","Add AI editing credit")}</h3>
              <Button type="button" variant="ghost" size="sm" disabled={paying} onClick={()=>{setBuying(false);setError(null);}}>{t("Zpět","Back")}</Button></div>
            {month?.canBuy ? <>
            <p className="text-sm text-muted-foreground">{t("Jednorázová platba pro tento web. Dokoupený kredit se čerpá po vyčerpání tarifu a nepropadá na konci měsíce.","One-time payment for this site. Extra credit is used after your plan allowance and does not expire at the end of the month.")}</p>
            <fieldset className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <legend className="sr-only">{t("Částka bez DPH","Amount before VAT")}</legend>
              {[100,250,500,1000].map(value=><label key={value} className={cn("flex cursor-pointer items-center gap-2 rounded-xl border p-3 text-sm focus-within:ring-2",amount===value && "border-foreground bg-muted")}>
                <input type="radio" name="credit" checked={amount===value} disabled={paying} onChange={()=>{setAmount(value);purchase.current="";}}/>
                <span className="font-semibold tabular-nums">{money(value)}</span>
              </label>)}
            </fieldset>
            <p className="text-sm tabular-nums">{money(amount)} + {money(amount*0.21)} {t("DPH (21 %)","VAT (21%)")}</p>
            {error && <p role="alert" className="text-sm text-destructive"><ErrorText text={String(error)}/></p>}
            <Button type="button" className="w-full" disabled={paying} onClick={()=>void buyCredit()}>{paying ? t("Otevírám Stripe…","Opening Stripe…") : t("Pokračovat k platbě","Continue to payment")+" · "+money(amount*1.21)}</Button>
            </> : <p className="text-sm text-muted-foreground">{month?.capped
              ? t("Dobití u tohoto webu nepovoluje jeho nastavení limitů úprav.","This site's edit limits prevent top-ups.")
              : t("Dobití od 100 Kč bez DPH může zaplatit plátce aktivního českého předplatného. Pokud platby spravuje někdo jiný, požádejte ho o dobití.", "The payer of an active Czech subscription can add credit from CZK 100 before VAT. If someone else manages billing, ask them to top up.")}</p>}
          </section> : <form
            className="mx-auto mb-4 max-h-[45dvh] w-[calc(100%_-_2rem)] max-w-[48rem] shrink-0 space-y-1 overflow-y-auto rounded-2xl border bg-background p-2 shadow-xs focus-within:border-muted-foreground/40 sm:mb-6"
            onSubmit={(e) => {
              e.preventDefault();
              if(!running && !low) void send();
            }}
          >
            {low && !running && <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-muted p-3 text-sm">
              <span className="min-w-40 flex-1">{t("Na další úpravu potřebujete alespoň 12,50 Kč. Zbývá","Each edit requires at least CZK 12.50. Available")} {cost(month!.available)}.
                {!month?.canBuy && t(" Obraťte se na správce fakturace."," Contact the billing owner.")}</span>
              {month?.canBuy && <Button type="button" onClick={()=>setBuying(true)}>{t("Dobít kredit","Add credit")}</Button>}
            </div>}
            {error && (
              <p className="text-sm text-destructive" role="alert">
                <ErrorText text={String(error)}/>
              </p>
            )}
            <label htmlFor="webs-bot-message" className="sr-only">
              <UiText text={"Zpráva pro bota"} /> </label>
            {image && <div className="flex items-center gap-2 rounded-md border p-2 text-sm"><img src={`data:image/jpeg;base64,${image.data}`} alt="" className="h-10 w-14 rounded object-cover" /><span>{t("Přiložená fotka", "Attached photo")}</span><Button variant="ghost" type="button" size="sm" onClick={()=>setImage(undefined)} disabled={sending}>{t("Odebrat", "Remove")}</Button></div>}
            <Textarea
              ref={composer}
              id="webs-bot-message"
              value={text}
              onPaste={event=>{
                if (!secure) return;
                const file = Array.from(event.clipboardData.files).find(file=>file.type.startsWith("image/"));
                if (file) { event.preventDefault(); void attach(file); }
              }}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                  e.preventDefault();
                  if(!running && !low) void send();
                }
              }}
              placeholder={t("Co chcete na webu upravit?", "What would you like to change?")}
              className="max-h-48 min-h-[3.875rem] resize-none overflow-y-auto border-0 px-2 shadow-none focus-visible:ring-0"
              maxLength={8000}
            />
            <div className="flex items-center gap-1 text-muted-foreground">
              {secure && <>
                <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={event=>{void attach(event.target.files?.[0]);event.target.value="";}} />
                <Button type="button" size="icon-sm" variant="ghost" className="rounded-full max-sm:size-10" aria-label={t("Přiložit obrázek","Attach image")} title={t("Přiložit obrázek","Attach image")} disabled={sending || readingImage} onClick={()=>fileInput.current?.click()}><Paperclip aria-hidden /></Button>
                {(templates.length>0 || (month && !active) || sources || canCancel) && <Popover key={thread}>
                  <PopoverTrigger asChild>
                    <Button type="button" size="icon-sm" variant="ghost" className="relative rounded-full max-sm:size-10" aria-label={t("Další možnosti","More options")} title={t("Další možnosti","More options")}><Ellipsis aria-hidden />{topic && <span className="absolute right-0 top-0 size-2 rounded-full bg-green-600"/>}</Button>
                  </PopoverTrigger>
                  <PopoverContent side="top" align="start" className="max-h-[50dvh] max-w-[90vw] space-y-3 overflow-y-auto">
                    <div className="flex flex-wrap gap-2">
                      {!!templates.length && <select className="h-10 min-w-0 w-full rounded-md border bg-background px-2 text-sm" value="" aria-label={t("Vložit šablonu","Insert template")} onChange={event=>{
                        if(!event.target.value)return;
                        const template=templates[Number(event.target.value)];
                        setText(previous=>[previous,template.text].filter(Boolean).join("\n"));
                      }}>
                        <option value="">{t("Vložit šablonu","Insert template")}</option>
                        {templates.map((item,i)=><option disabled={text.length+item.text.length+1>8000} key={i} value={i}>{item.name}</option>)}
                      </select>}
                    </div>
                    {month && !active && <details key={thread} className="text-xs text-muted-foreground">
                      <summary className="cursor-pointer py-1">{t("Podklady pro nový článek","Sources for a new article")}{topic && " · "+topic}</summary>
                      <label className="block py-1">{t("Na Wikipedii odešleme jen toto veřejné téma. Zadejte 3 až 85 znaků bez čísel a odkazů.","Only this public topic will be sent to Wikipedia. Enter 3–85 characters without numbers or links.")}
                        <input value={topic} disabled={sending} onChange={event=>{const value=event.target.value;researchByThread.current.set(thread,value);setTopics(prev=>({...prev,[thread]:value}));}} maxLength={85} className="mt-1 h-10 w-full rounded-md border bg-background px-2 text-base text-foreground" placeholder={t("Např. filtrovaná káva","For example, filter coffee")} />
                      </label>
                    </details>}
                    {sources && <details key={"refs"+thread} className="text-xs">
                      <summary className="cursor-pointer py-1">{sources.length ? t("Podklady z Wikipedie","Wikipedia sources")+" ("+sources.length+")" : t("Podklady se nepodařilo získat","No sources retrieved")}</summary>
                      <p>{t("Údaje v konceptu před zveřejněním ověřte.","Verify the draft before publishing.")}</p>
                      {sources.map(source=><a key={source.url} className="block py-1 underline" target="_blank" rel="noopener noreferrer" href={source.url}>{source.title}</a>)}
                    </details>}
                    {canCancel && <Button variant="outline" type="button" size="sm" disabled={sending} onClick={()=>void cancelEdit()}>{t("Zrušit úpravu","Cancel edit")}</Button>}
                  </PopoverContent>
                </Popover>}
              </>}
              <div className="ml-auto min-w-0">
                {(month || usageLabel) && <Popover open={usageOpen} onOpenChange={(open) => {
                  setUsageOpen(open);
                  if (!open && !savingLimit) { setEditLimit(null); setLimitError(""); }
                }}>
                  <PopoverTrigger asChild>
                    <Button type="button" variant="ghost" size="sm" className="max-w-full gap-1.5 rounded-full text-xs font-medium tabular-nums sm:text-sm" aria-label={t("Odhad spotřeby","Estimated usage")} title={t("Odhad spotřeby","Estimated usage")}><BarChart3 aria-hidden /><span className="truncate">{usageLabel ?? t("Spotřeba","Usage")}</span></Button>
                  </PopoverTrigger>
                  <PopoverContent side="top" align="end" className="max-h-[70dvh] max-w-[90vw] space-y-2 overflow-y-auto text-sm tabular-nums">
                    <p className="font-medium">{t("Odhad spotřeby","Estimated usage")}</p>
                    {usageLabel && <p>{t("Tento chat","This chat")} · {usageLabel}</p>}
                    {month && <>
                      <p>{t("Vyčerpáno tento měsíc","Used this month")} · {cost(month.spent)}</p>
                      <p>{t("Zbývá v tarifu","Plan remaining")} · {cost(month.included)} / {cost(month.limit)}</p>
                      <p>{t("Dokoupený kredit","Extra credit")} · {cost(month.extra)}</p>
                      <p>{t("Rezervováno na běžící úpravy","Reserved for edits in progress")} · {cost(month.reserved)}</p>
                      <div className="flex items-center justify-between gap-2">
                        <p>{t("Limit jedné úpravy","Per-edit limit")} · {cost(month.runMax)}</p>
                        {canApprove && (month.maxEditUsd ?? 0) > 0.5 && editLimit === null && <button
                          type="button" className="shrink-0 underline underline-offset-4 hover:text-muted-foreground"
                          aria-label={t("Změnit limit jedné úpravy","Change per-edit limit")}
                          onClick={() => setEditLimit(String(Math.round(month.runMax * month.czkPerUsd * 100) / 100))}
                        >{t("Změnit","Change")}</button>}
                      </div>
                      {editLimit !== null && month.maxEditUsd && <div className="space-y-2 rounded-md border p-2">
                        <label className="block text-xs" htmlFor={editLimitId}>{t("Strop pro další úpravy webu (Kč)","Limit for future edits on this site (CZK)")}</label>
                        <div className="flex items-center gap-2">
                          <input
                            id={editLimitId}
                            className="h-8 min-w-0 flex-1 rounded-md border bg-background px-2"
                            inputMode="decimal" value={editLimit} disabled={savingLimit} aria-invalid={Boolean(limitError)} autoFocus
                            onChange={(event) => setEditLimit(event.target.value)}
                            onKeyDown={(event) => {
                              if (event.key === "Enter") { event.preventDefault(); void updateEditLimit(); }
                            }}
                          />
                          <Button type="button" size="sm" disabled={savingLimit} onClick={() => void updateEditLimit()}>{t("Uložit","Save")}</Button>
                        </div>
                        <p className="text-xs text-muted-foreground">{cost(0.5)} – {cost(month.maxEditUsd)}</p>
                        {limitError && <p role="alert" className="text-xs text-destructive">{limitError}</p>}
                      </div>}
                      <p className="font-semibold">{t("K dispozici","Available")} · {cost(month.available)}</p>
                      <button type="button" className="font-medium underline underline-offset-4 hover:text-muted-foreground" onClick={() => {setUsageOpen(false); setBuying(true);}}>{t("Dobít kredit","Add credit")}</button>
                    </>}
                    <p className="text-xs text-muted-foreground">{t("Bez DPH. Nedobíjí se automaticky. Obnoví se další měsíc.","Excludes VAT. No automatic top-ups. The plan allowance resets next month.")}</p>
                  </PopoverContent>
                </Popover>}
              </div>
              {running ? (
                <Button key="stop" type="button" size="icon-sm" className="rounded-full bg-foreground text-background hover:bg-foreground/85 max-sm:size-10" disabled={sending} onClick={()=>void cancelEdit()} aria-label={t("Zastavit","Stop")} title={t("Zastavit","Stop")}>
                  {sending ? <Loader2 className="animate-spin" /> : <Square aria-hidden className="size-3 fill-current" />}
                </Button>
              ) : (
                <Button key="send" type="submit" size="icon-sm" className="rounded-full shadow-none disabled:bg-foreground/10 disabled:text-muted-foreground disabled:opacity-100 max-sm:size-10" disabled={low || sending || readingImage || (!text.trim() && !image)} aria-label={t("Odeslat","Send")} title={t("Odeslat","Send")}>
                  {sending ? <Loader2 className="animate-spin" /> : <ArrowUp aria-hidden strokeWidth={2.5} />}
                </Button>
              )}
            </div>
          </form>}
          </div>
          </div>
          </>}
        </SheetContent>
      </Sheet>
    </>
  );
}
