"use client";

// Chat s botem agentury webs v administraci (úprava instance). Stejný bot jako
// ve WhatsAppu nebo Slacku: úpravy vzhledu, nové stránky, dotazy. Zprávy jdou
// přes /api/[owner]/[repo]/[branch]/webs-bot, historie zůstává v prohlížeči.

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
type ChatResponse = { site: { slug: string; name: string }; messages: BotMessage[]; requests: OpenRequest[]; note?: string };

const now = () => new Date().toISOString();

function loadHistory(key: string): Item[] {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as Item[]) : [];
  } catch {
    return [];
  }
}

function saveHistory(key: string, items: Item[]) {
  try {
    window.localStorage.setItem(key, JSON.stringify(items.slice(-HISTORY_LIMIT)));
  } catch {}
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
  const [annotationPath, setAnnotationPath] = useState<string>();
  const [annotationReview, setAnnotationReview] = useState<string>();
  const [annotationPageOnly, setAnnotationPageOnly] = useState(false);
  const [items, setItems] = useState<Item[]>([]);
  const [requests, setRequests] = useState<OpenRequest[]>([]);
  const [unread, setUnread] = useState(0);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const openRef = useRef(open);
  openRef.current = open;

  useEffect(() => {
    if (storageKey) setItems(loadHistory(storageKey));
  }, [storageKey]);

  const append = useCallback(
    (next: Item[]) => {
      if (!next.length) return;
      setItems((prev) => {
        const seen = new Set(prev.map((i) => i.key));
        const merged = [...prev, ...next.filter((i) => !seen.has(i.key))];
        saveHistory(storageKey, merged);
        return merged;
      });
    },
    [storageKey],
  );

  const call = useCallback(
    async (payload: Record<string, string>): Promise<ChatResponse | null> => {
      const res = await fetch(apiUrl, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
      const json: any = await res.json().catch(() => null);
      if (res.status === 404) {
        setAvailable(false);
        return null;
      }
      if (!res.ok || json?.status !== "success") throw new Error(json?.message || "Bot teď neodpovídá, zkuste to prosím za chvíli.");
      setAvailable(true);
      const data = json.data as ChatResponse;
      const fromBot: Item[] = data.messages.map((m) => ({ kind: "bot", key: `bot-${m.id}`, ...m }));
      append([...fromBot, ...(data.note ? [{ kind: "note" as const, key: `note-${Date.now()}`, text: data.note, at: now() }] : [])]);
      if (fromBot.length && !openRef.current) setUnread((n) => n + fromBot.length);
      setRequests(data.requests ?? []);
      return data;
    },
    [apiUrl, append],
  );

  // Dotazování na nové zprávy: často při otevřeném panelu, jinak jen občas.
  useEffect(() => {
    if (!enabledRepo || !apiUrl || available === false) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      try {
        await call({ op: "poll" });
        if (alive) setError(null);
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
  }, [apiUrl, available, call, enabledRepo, open]);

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
      saveHistory(storageKey, next);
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
      const detail = (event as CustomEvent<{text?: string; annotations?: boolean; path?: string; reviewUrl?: string; pageOnly?: boolean}>).detail;
      if (typeof detail?.text === "string") setText(detail.text);
      setAnnotations(detail?.annotations === true);
      setAnnotationPath(detail?.annotations ? normalizeAnnotationPath(detail.path) : undefined);
      setAnnotationReview(detail?.annotations ? annotationReviewUrl(detail.reviewUrl) : undefined);
      setAnnotationPageOnly(detail?.annotations === true && detail.pageOnly === true);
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
  const pageRequests = annotationPath ? annotatableRequests.filter(request => normalizeAnnotationPath(request.annotation_path) === annotationPath)
    : annotationPageOnly ? [] : annotatableRequests;
  const annotationRequests = pageRequests.filter(request => request.url !== annotationReview);

  return (
    <>
      <Button
        type="button"
        onClick={() => { setAnnotations(false); setOpen(true); }}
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
              <SheetDescription>{t("Vyberte náhled, který chcete připomínkovat.", "Choose a preview to annotate.")}</SheetDescription>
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
                  <p className="text-sm text-muted-foreground">{annotationPath || annotationPageOnly
                    ? t("Pro tuto stránku není připravený náhled k anotování.", "No preview is ready for annotations on this page.")
                    : t("Pro tento web není připravený náhled k anotování.", "No preview is ready for annotations on this website.")}</p>
                  <p className="text-sm text-muted-foreground">{t("Anotace se píšou do schvalovacího náhledu, ne do formuláře editoru.", "Leave annotations on the approval preview, not in the editor form.")}</p>
                </div>
              ))}
              {annotationRequests.map((request, index) => (
                <Button key={request.id} asChild variant="outline" className="w-full justify-between">
                  <a href={request.url} target="_blank" rel="noreferrer">
                    {t("Otevřít náhled s anotacemi", "Open preview with annotations")}{annotationRequests.length > 1 ? ` (${index + 1})` : ""}<ExternalLink aria-hidden="true" />
                  </a>
                </Button>
              ))}
              {(annotationPath || annotationPageOnly) && annotatableRequests.some(request => !annotationPath || normalizeAnnotationPath(request.annotation_path) !== annotationPath) &&
                <Button type="button" variant="ghost" onClick={() => { setAnnotationPath(undefined); setAnnotationPageOnly(false); }}>{t("Všechny náhledy webu", "All website previews")}</Button>}
            </div>
          </> : <>
          <SheetHeader className="border-b p-4">
            <SheetTitle><UiText text={"Chat s botem"} /></SheetTitle>
            <SheetDescription>
              {t("Úpravy vzhledu, nové stránky, dotazy. Napište vše najednou jako zadání, bot připraví náhled ke schválení a pošle ho i e-mailem.", "Design changes, new pages and questions. Describe the request in one message. The bot prepares a preview for approval and emails it to you.")}
            </SheetDescription>
          </SheetHeader>

          {available === false && <p role="alert" className="border-b p-4 text-sm text-destructive"><UiText text={"Chat pro tento web momentálně není dostupný. Zadání níže zůstává zachované; zkuste ho prosím odeslat později."}/></p>}
          {requests.length > 0 && (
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

          <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto p-4" aria-live="polite">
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
            className="space-y-2 border-t p-4"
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
              placeholder={t("Např. Na úvodní stránku přidejte sekci s referencemi…", "For example: Add a testimonials section to the homepage…")}
              className="max-h-48 min-h-20"
              maxLength={8000}
            />
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-muted-foreground"><UiText text={"Ctrl + Enter odešle"} /></span>
              <Button type="submit" size="sm" disabled={sending || !text.trim()}>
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
