"use client";

import { botRequest } from "./bot-settings";
import { ErrorText } from "@/components/error-text";
import { UiText } from "@/components/ui-text";
import { useLanguage } from "@/contexts/language-context";
import { useCallback, useEffect, useRef, useState } from "react";
import { ExternalLink, Loader2, MessageCircle, Send } from "lucide-react";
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
  | { kind: "client"; key: string; text: string; at: string }
  | ({ kind: "bot"; key: string; used?: boolean } & BotMessage)
  | { kind: "note"; key: string; text: string; at: string };
type OpenRequest = { id: string; kind: string; state_label: string; channel: string; preview_url?: string; annotation_url?: string; annotation_path?: string };
type ChatResponse = {
  history?: Item[];
  active?: { page?:string; state:string; cancel:string } | null;
  closed?: { id:string; updated_at:string }[];
  templates?: { name:string; text:string }[];
  site: { slug: string; name: string }; messages: BotMessage[]; requests: OpenRequest[]; can_approve?: boolean; note?: string };

const now = () => new Date().toISOString();

export function BotChat({ inline = false }: { inline?: boolean }) {
  const { t } = useLanguage();
  const { config } = useConfig();
  const enabledRepo = Boolean(config?.repo?.startsWith(CONTENT_REPO_PREFIX));
  const apiUrl = config ? `/api/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}/webs-bot` : "";
  const storageKey = config ? `webs-bot-chat:${config.owner}/${config.repo}` : "";

  const [available, setAvailable] = useState<boolean | null>(null);
  const [open, setOpen] = useState(false);
  const [annotations, setAnnotations] = useState(false);
  const [annotationPath, setAnnotationPath] = useState<string>();
  const [annotationReview, setAnnotationReview] = useState<string>();
  const [canApprove, setCanApprove] = useState<boolean>();
  const [items, setItems] = useState<Item[]>([]);
  const [requests, setRequests] = useState<OpenRequest[]>([]);
  const [secure,setSecure]=useState(false);
  const [active,setActive]=useState<ChatResponse["active"]>();
  const [closed,setClosed]=useState<NonNullable<ChatResponse["closed"]>>([]);
  const [templates,setTemplates]=useState<NonNullable<ChatResponse["templates"]>>([]);
  const [pages,setPages]=useState<string[]>();
  const [page,setPage]=useState("");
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
    async (payload: Record<string, string>): Promise<ChatResponse | null> => {
      const seq = ++sequence.current;
      const body = payload.op==="send" && secure ? {...payload,page:active?.page || page} : payload;
      if (payload.op==="send" && secure && (!body.page || (active?.state && !["preview","collecting"].includes(active.state)))) throw new Error(t("Vyberte stránku nebo počkejte na dokončení úpravy.","Choose a page or wait for the current edit."));
      const res = await fetch(apiUrl, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const json: any = await res.json().catch(() => null);
      if (res.status === 404) {
        setAvailable(false);
        return null;
      }
      if (!res.ok || json?.status !== "success") throw new Error(json?.message || "Bot teď neodpovídá, zkuste to prosím za chvíli.");
      setAvailable(true);
      const data = json.data as ChatResponse;
      if (seq!==sequence.current && payload.op==="poll") return data;
      if (data.history) {
        setSecure(true);
        setActive(data.active);
        setClosed(data.closed ?? []);
        setTemplates(data.templates ?? []);
        setItems(prev=>JSON.stringify(prev)===JSON.stringify(data.history)?prev:data.history!);
      }
      const fromBot: Item[] = data.messages.map((m) => ({ kind: "bot", key: `bot-${m.id}`, ...m }));
      append([...(data.history ? [] : fromBot), ...(data.note ? [{ kind: "note" as const, key: `note-${Date.now()}`, text: data.note, at: now() }] : [])]);
      if (fromBot.length && !openRef.current) setUnread((n) => n + fromBot.length);
      setRequests(data.requests ?? []);
      setCanApprove(data.can_approve);
      return data;
    },
    [apiUrl, append, secure, active?.page, active?.state, page, t],
  );

  useEffect(()=>{
    if (!secure || !open || pages) return;
    let alive=true;
    botRequest<{pages:string[]}>(apiUrl,{op:"pages"}).then(data=>{
      if(!alive)return;
      setPages(data.pages);
      if(data.pages.length===1)setPage(data.pages[0]);
    }).catch(()=>{if(alive)setPages([])});
    return ()=>{alive=false};
  },[apiUrl,open,secure,pages]);

  // Dotazování na nové zprávy: často při otevřeném panelu, jinak jen občas.
  useEffect(() => {
    if (!enabledRepo || !apiUrl || available === false || sending) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      try {
        await call({ op: "poll" });
      } catch (err: any) {
        if (alive && openRef.current) setError(err?.message ?? String(err));
      }
      if (alive) timer = setTimeout(tick, openRef.current ? POLL_OPEN_MS : POLL_CLOSED_MS);
    };
    tick();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [apiUrl, available, call, enabledRepo, open, sending]);

  useEffect(() => {
    if (open) setUnread(0);
  }, [open]);

  useEffect(() => {
    if (open) listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [items, open]);

  const send = async () => {
    const message = text.trim();
    if (!message || sending) return;
    setSending(true);
    setError(null);
    append([{ kind: "client", key: `client-${Date.now()}`, text: message, at: now() }]);
    try {
      const response = await call({ op: "send", text: message });
      if (!response) throw new Error("Zprávu se nepodařilo odeslat. Chat pro tento web není dostupný; zadání zůstalo zachované.");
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
      const detail = (event as CustomEvent<{text?: string; annotations?: boolean; path?: string; reviewUrl?: string}>).detail;
      if (typeof detail?.text === "string") setText(detail.text);
      setAnnotations(detail?.annotations === true);
      setAnnotationPath(detail?.annotations ? normalizeAnnotationPath(detail.path) : undefined);
      setAnnotationReview(detail?.annotations ? annotationReviewUrl(detail.reviewUrl) : undefined);
      setOpen(true);
    };
    window.addEventListener("webs-open-chat", openDraft);
    return () => window.removeEventListener("webs-open-chat", openDraft);
  }, []);

  if (!enabledRepo || (!available && !open)) return null;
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
        onClick={() => { setAnnotations(false); if (secure) setPages(undefined); setOpen(true); }}
        variant={inline ? "outline" : "default"}
        className={inline ? "m-3 h-11 self-end sm:m-6" : "fixed bottom-4 right-4 z-40 h-11 rounded-full px-4 shadow-lg"}
        aria-label={unread ? t(`Chat s botem, ${unread} nových zpráv`, `Chat with the bot, ${unread} new messages`) : t("Chat s botem", "Chat with the bot")}
      >
        <MessageCircle className="size-4" />
        <span><UiText text={"Napsat botovi"} /></span>
        {unread > 0 && <span className="ml-1 rounded-full bg-background px-1.5 text-xs font-semibold text-foreground">{unread}</span>}
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-md">
          {annotations ? <>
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
                  <p className="text-sm text-muted-foreground">{canApprove === false
                    ? t("Náhledy s anotacemi jsou dostupné schvalovatelům webu.", "Website approvers can access previews with annotations.")
                    : t("Web nemá otevřený schvalovací náhled.", "The website has no open approval preview.")}</p>
                  {available && <Button type="button" variant="outline" onClick={() => setAnnotations(false)}>
                    {t("Otevřít chat k webu", "Open website chat")}
                  </Button>}
                </div>
              ))}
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
          <SheetHeader className="border-b p-4">
            <SheetTitle><UiText text={"Chat s botem"} /></SheetTitle>
            <SheetDescription>
              {secure ? t("Vyberte stránku a popište změnu textu. Před nasazením schválíte náhled.","Choose a page and describe the copy change. Approve the preview before publishing.") : t("Úpravy vzhledu, nové stránky, dotazy. Napište vše najednou jako zadání, bot připraví náhled ke schválení a pošle ho i e-mailem.", "Design changes, new pages and questions. Describe the request in one message. The bot prepares a preview for approval and emails it to you.")}
            </SheetDescription>
          </SheetHeader>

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

          <div ref={listRef} className="min-h-24 flex-1 space-y-3 overflow-y-auto p-4" aria-live="polite">
            {items.length === 0 && <p className="text-sm text-muted-foreground"><UiText text={"Zatím žádné zprávy. Napište, co chcete na webu změnit."} /></p>}
            {items.map((item) =>
              item.kind === "client" ? (
                <div key={item.key} className="ml-8 rounded-lg bg-primary px-3 py-2 text-sm whitespace-pre-wrap text-primary-foreground">
                  {item.text}
                </div>
              ) : item.kind === "note" ? (
                <p key={item.key} className="text-center text-xs text-muted-foreground">
                  {item.text}
                </p>
              ) : (
                <div key={item.key} className="mr-8 space-y-2 rounded-lg border bg-background px-3 py-2 text-sm">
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
          </div>

          <form
            className="max-h-[55dvh] space-y-2 overflow-y-auto border-t p-4"
            onSubmit={(e) => {
              e.preventDefault();
              send();
            }}
          >
            {error && (
              <p className="text-sm text-destructive" role="alert">
                <ErrorText text={String(error)}/>
              </p>
            )}
            {secure && <>
              <div className="flex flex-wrap gap-2">
                <select className="h-10 min-w-0 flex-1 rounded-md border bg-background px-2 text-sm" required aria-label={t("Stránka","Page")} disabled={!!active || sending} value={active?.page || page} onChange={event=>setPage(event.target.value)}>
                  <option value="">{!pages ? t("Načítám stránky…","Loading…") : pages.length ? t("Vyberte stránku","Choose page") : t("Žádné dostupné stránky","No available pages")}</option>
                  {(pages ?? []).map(path=><option key={path} value={path}>{path.replace("src/content/stranky/","").replace(".json","")}</option>)}
                </select>
                {!!templates.length && <select className="h-10 min-w-0 max-w-[48%] rounded-md border bg-background px-2 text-sm" value="" aria-label={t("Vložit šablonu","Insert template")} onChange={event=>{
                  if(!event.target.value)return;
                  const template=templates[Number(event.target.value)];
                  setText(previous=>[previous,template.text].filter(Boolean).join("\n"));
                }}>
                  <option value="">{t("Vložit šablonu","Insert template")}</option>
                  {templates.map((item,i)=><option disabled={text.length+item.text.length+1>8000} key={i} value={i}>{item.name}</option>)}
                </select>}
              </div>
              {active && <Button variant="outline" type="button" size="sm" disabled={sending} onClick={async()=>{
                if(!window.confirm(t("Zrušit rozpracovanou úpravu?","Cancel this edit?")))return;
                setSending(true);
                try {await call({op:"action",action:"cancel_request",value:active.cancel})}
                catch(error){setError((error as Error).message)} finally{setSending(false)}
              }}>{t("Zrušit úpravu","Cancel edit")}</Button>}
              {!!closed.length && <details className="text-xs"><summary className="cursor-pointer py-1">{t("Smazat ukončený chat","Delete closed chat")}</summary>
                {closed.map(chat=><div key={chat.id} className="flex flex-wrap items-center justify-between gap-1">
                  <span>{chat.updated_at} · {chat.id}</span>
                  <Button size="sm" type="button" variant="ghost" disabled={sending} onClick={async()=>{
                    if(!window.confirm(t("Smazat zprávy a přílohy tohoto chatu? Uložené pokyny zůstanou.","Delete messages and attachments? Saved instructions will remain.")))return;
                    setSending(true);
                    try {await call({op:"forget",conversation:chat.id})}
                    catch(error){setError((error as Error).message)} finally{setSending(false)}
                  }}>{t("Smazat","Delete")}</Button>
                </div>)}
              </details>}
            </>}
            <label htmlFor="webs-bot-message" className="sr-only">
              <UiText text={"Zpráva pro bota"} /> </label>
            <Textarea
              id="webs-bot-message"
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                  e.preventDefault();
                  send();
                }
              }}
              placeholder={secure ? t("Např. Zkraťte úvodní text na dvě věty.","For example, shorten the introduction to two sentences.") : t("Např. Na úvodní stránku přidejte sekci s referencemi…", "For example: Add a testimonials section to the homepage…")}
              className="max-h-48 min-h-20"
              maxLength={8000}
            />
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-muted-foreground"><UiText text={"Ctrl + Enter odešle"} /></span>
              <Button type="submit" size="sm" disabled={sending || !text.trim() || (secure && (active ? !active.page || !["preview","collecting"].includes(active.state) : !page))}>
                {sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
                <UiText text={"Odeslat"} /> </Button>
            </div>
          </form>
          </>}
        </SheetContent>
      </Sheet>
    </>
  );
}
