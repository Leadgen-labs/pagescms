"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { AlertCircle, Eye, Globe2, Monitor, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { EditComponent as ArticleRichText } from "@/fields/core/rich-text/edit-component";
import { Thumbnail } from "@/components/thumbnail";
import { useLanguage } from "@/contexts/language-context";
import { pragueDateTime, type ArticleReceipt } from "@/lib/editorial-article";
import { cn } from "@/lib/utils";
import type { Field } from "@/types/field";
import { useConfig } from "@/contexts/config-context";
import { fetchArticleAppearance } from "@/lib/webs/article-appearance";

export type ArticleAction = { kind: "draft" } | { kind: "withdraw" } | { kind: "publish"; date?: string };

export function ArticleStatus({
  receipt, revision, configuredStatus, privateEntry, changed, busy, failed, checking, onRetry, publicationControl,
}: {
  receipt?: ArticleReceipt;
  revision?: string;
  configuredStatus: unknown;
  privateEntry?: boolean;
  changed: boolean;
  busy: boolean;
  failed: boolean;
  checking: boolean;
  onRetry: () => void;
  publicationControl?: ReactNode;
}) {
  const { t } = useLanguage();
  const waiting = Boolean(revision && !failed && (!receipt || receipt.state === "pending"));
  const live = receipt?.state === "live";
  const scheduled = receipt?.state === "scheduled";
  const label = live ? t("Online", "Online")
    : scheduled ? t("Naplánováno", "Scheduled")
    : failed ? t("Bez potvrzení", "Unconfirmed")
    : receipt?.state === "archived" ? privateEntry ? t("Soukromé", "Private") : t("Archivováno", "Archived")
    : waiting ? t("Ověřuje se…", "Checking…")
    : privateEntry ? t("Soukromé", "Private")
    : configuredStatus === "published" && receipt?.state !== "draft"
      ? t("Uloženo v CMS", "Saved in CMS")
      : t("Koncept", "Draft");
  return (
    <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs">
      <div role="status" className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
        <span className="inline-flex items-center gap-1.5 font-medium">
          {failed && <AlertCircle aria-hidden="true" className="size-3.5 shrink-0 text-destructive" />}{label}
        </span>
        {(busy || changed) && <span className="text-muted-foreground">{busy ? t("Ukládá se…", "Saving…") : t("Neuloženo", "Unsaved")}</span>}
      </div>
      <div className="flex items-center gap-2">
        {(failed || waiting) && !checking && (
          <Button type="button" variant="ghost" size="xs" onClick={onRetry}>{t("Ověřit", "Check")}</Button>
        )}
        {!scheduled && publicationControl}
      </div>
    </div>
  );
}

export function ArticlePreview({
  values, bodyField, imageField, onClose, returnFocus, locale, page, contentOnly = false,
}: {
  values: Record<string, unknown> | null;
  bodyField?: Field;
  imageField?: Field;
  locale: string;
  page?: boolean;
  contentOnly?: boolean;
  onClose: () => void;
  returnFocus: () => void;
}) {
  const { t } = useLanguage();
  const { config } = useConfig();
  const [mobile, setMobile] = useState(false);
  const [sitePreview, setSitePreview] = useState(false);
  const [siteHtml, setSiteHtml] = useState<string | false | null>(null);
  const title = typeof values?.title === "string" && values.title.trim()
    ? values.title : t("Bez nadpisu", "Untitled");
  const body = typeof values?.body === "string" ? values.body : "";
  const description = typeof values?.description === "string" ? values.description : "";
  useEffect(() => {
    if (!sitePreview || !values || !config) return;
    const controller = new AbortController();
    fetchArticleAppearance(config, locale, controller.signal, { title, description, body })
      .then(html => { if (!controller.signal.aborted) setSiteHtml(html ?? false); })
      .catch(() => { if (!controller.signal.aborted) setSiteHtml(false); });
    return () => controller.abort();
  }, [sitePreview, values, config, locale, title, description, body]);
  const cover = typeof values?.image === "string" ? values.image : null;
  const coverMedia = typeof imageField?.options?.media === "string" ? imageField.options.media : null;
  const readonlyBodyField = useMemo(() => bodyField && {
    ...bodyField, readonly: true, options: { ...bodyField.options, switcher: false },
  }, [bodyField]);

  return (
    <Dialog open={Boolean(values)} onOpenChange={(open) => {
      if (!open) { setSitePreview(false); setSiteHtml(null); onClose(); }
    }}>
      <DialogContent
        onCloseAutoFocus={(event) => { event.preventDefault(); returnFocus(); }}
        className="flex max-h-[90dvh] min-w-0 flex-col gap-0 overflow-hidden p-0 sm:max-w-4xl"
      >
        <DialogHeader className="shrink-0 gap-2 border-b px-4 py-4 pr-12 text-left sm:px-6 sm:pr-12">
          <DialogTitle className="flex items-center gap-2"><Eye aria-hidden="true" className="size-4" />{page ? t("Náhled stránky", "Page preview") : t("Náhled článku", "Article preview")}</DialogTitle>
          <DialogDescription>{contentOnly ? t("Rozpracovaný obsah bez šablony webu.", "Draft content without the website template.")
            : t("Včetně neuložených změn.", "Includes unsaved changes.")}</DialogDescription>
          <div className="flex flex-wrap gap-1.5 pt-1">
            <Button type="button" variant={mobile ? "ghost" : "secondary"} size="sm" aria-pressed={!mobile} onClick={() => setMobile(false)}><Monitor aria-hidden="true" />{t("Počítač", "Desktop")}</Button>
            <Button type="button" variant={mobile ? "secondary" : "ghost"} size="sm" aria-pressed={mobile} onClick={() => setMobile(true)}><Smartphone aria-hidden="true" />{t("Mobil", "Mobile")}</Button>
            {!contentOnly && <Button type="button" variant={sitePreview ? "secondary" : "ghost"} size="sm" aria-pressed={sitePreview}
              onClick={() => { setSiteHtml(null); setSitePreview(!sitePreview); }}><Globe2 aria-hidden="true" />{t("Šablona webu", "Website template")}</Button>}
          </div>
        </DialogHeader>
        <div className="min-h-0 overflow-y-auto bg-muted/40 p-3 sm:p-6">
          {sitePreview && siteHtml ? <iframe srcDoc={siteHtml} sandbox="" referrerPolicy="no-referrer"
            title={t("Náhled ve vzhledu webu", "Website preview")}
            className={cn("mx-auto block h-[62dvh] w-full rounded-lg border bg-background", mobile && "max-w-[375px]")} />
            : <>
          {sitePreview && <p role="status" className="mb-3 text-center text-sm text-muted-foreground">{siteHtml === false
            ? t("Šablona webu není dostupná. Zobrazuje se náhled obsahu.", "Website template unavailable. Showing the content preview.")
            : t("Načítá se náhled webu…", "Loading website preview…")}</p>}
          <article className={cn("mx-auto min-w-0 rounded-xl border bg-background p-5 shadow-sm", mobile ? "max-w-[375px]" : "max-w-2xl sm:p-8")}>
            <h2 className={cn("text-2xl font-semibold tracking-tight wrap-anywhere", !mobile && "sm:text-4xl")}>{title}</h2>
            {typeof values?.description === "string" && values.description.trim() && (
              <p className="mt-3 text-base leading-7 wrap-anywhere text-muted-foreground sm:text-lg">{values.description}</p>
            )}
            {cover && coverMedia && (
              <Thumbnail name={coverMedia} path={cover} alt={typeof values?.image_alt === "string" ? values.image_alt : ""}
                className="mt-5 aspect-video rounded-lg" />
            )}
            {body.trim() && readonlyBodyField ? (
              <div className="mt-5 min-w-0 [&_.tiptap]:min-h-0 [&_.tiptap]:border-0 [&_.tiptap]:bg-transparent [&_.tiptap]:p-0 [&_.tiptap]:wrap-anywhere [&_.tiptap]:shadow-none [&_.tiptap_img]:max-w-full [&_.tiptap_table]:table-fixed">
                <ArticleRichText value={body} field={readonlyBodyField} onChange={() => {}} />
              </div>
            ) : body.trim() ? <p className="mt-5 whitespace-pre-wrap break-words leading-7">{body}</p>
              : <p className="mt-5 text-sm text-muted-foreground">{t("Zatím bez textu.", "No body text yet.")}</p>}
          </article>
          </>}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function PublishArticleDialog({
  open, onOpenChange, existingDate, canSchedule, initialSchedule, published, withdraw, scheduled, privateEntry, makePrivate, onConfirm, returnFocus,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  existingDate: string;
  canSchedule: boolean;
  initialSchedule?: boolean;
  published: boolean;
  withdraw: boolean;
  scheduled: boolean;
  privateEntry?: boolean;
  makePrivate?: boolean;
  onConfirm: (date?: string) => void;
  returnFocus: () => void;
}) {
  const { t, language } = useLanguage();
  const [date, setDate] = useState(existingDate);
  const [schedule, setSchedule] = useState(canSchedule && (initialSchedule || Boolean(existingDate)));
  const [now] = useState(pragueDateTime);
  const validDate = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(date) && date > now && Number.isFinite(Date.parse(date + "Z"));
  const scheduling = canSchedule && schedule;
  const dateLabel = validDate ? new Intl.DateTimeFormat(language === "cs" ? "cs-CZ" : "en-GB", {
    dateStyle: "long", timeStyle: "short", timeZone: "UTC",
  }).format(new Date(date + "Z")) : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        onCloseAutoFocus={(event) => { event.preventDefault(); returnFocus(); }}
        className="max-h-[90dvh] overflow-y-auto"
      >
        <DialogHeader className="pr-6 text-left">
          <DialogTitle className="flex items-center gap-2"><Globe2 aria-hidden="true" className="size-5 shrink-0 text-brand-text" />
            {withdraw
              ? scheduled ? t("Zrušit plán?", "Cancel schedule?") : makePrivate ? t("Přepnout na soukromé?", "Make private?") : t("Přepnout na koncept?", "Switch to draft?")
              : privateEntry ? t("Uložit soukromou verzi", "Save private version") : t("Zveřejnění", "Publish")}
          </DialogTitle>
          <DialogDescription>{withdraw
            ? makePrivate ? t("Změny se uloží. Po synchronizaci bude obsah dostupný jen v administraci.", "Your changes will be saved. After syncing, the content will only be available in the CMS.")
              : t("Rozpracované úpravy se uloží jako koncept.", "Your edits will be saved as a draft.")
            : privateEntry
            ? t("Po synchronizaci bude tato verze dostupná pouze v administraci.", "After syncing, this version will be available only in the CMS.")
            : published
            ? t("Po synchronizaci se tato verze zobrazí místo verze, která je nyní na webu.", "After syncing, this version replaces the one currently on the website.")
            : t("Zvolte, kdy se má obsah objevit na veřejném webu.", "Choose when the content should appear on the public website.")}</DialogDescription>
        </DialogHeader>
        {canSchedule && !withdraw && (
          <fieldset className="grid gap-2">
            <legend className="mb-2 text-sm font-medium">{t("Kdy zveřejnit", "Publication timing")}</legend>
            <label className="flex items-center gap-2 rounded-lg border px-3 py-2.5 text-sm"><input type="radio" name="article-timing" checked={!scheduling} onChange={() => setSchedule(false)} />{t("Hned", "Now")}</label>
            <label className="flex items-center gap-2 rounded-lg border px-3 py-2.5 text-sm"><input type="radio" name="article-timing" checked={scheduling} onChange={() => setSchedule(true)} />{t("Naplánovat", "Schedule for later")}</label>
            {scheduling && <div className="grid min-w-0 gap-1.5 text-sm">
              <Label htmlFor="article-publication-date">{t("Datum a čas (Praha)", "Date and time (Prague)")}</Label>
              <Input id="article-publication-date" type="datetime-local" value={date} min={now}
                onChange={(event) => setDate(event.target.value)} className="min-w-0" required
                aria-invalid={Boolean(date && !validDate)} aria-describedby={date ? "article-publication-date-detail" : undefined} />
              {date && <span id="article-publication-date-detail" className={validDate ? "text-muted-foreground" : "text-destructive"}>
                {dateLabel ?? t("Zadejte budoucí datum a čas.", "Enter a future date and time.")}
              </span>}
            </div>}
          </fieldset>
        )}
        <DialogFooter className="gap-2">
          <DialogClose asChild><Button variant="outline" type="button">{t("Zpět", "Back")}</Button></DialogClose>
          <Button type="button" variant={withdraw ? "destructive" : "default"} disabled={!withdraw && scheduling && !validDate}
            onClick={() => onConfirm(!withdraw && scheduling ? date : undefined)}>
            {withdraw ? makePrivate ? t("Nastavit jako soukromé", "Make private") : t("Uložit jako koncept", "Save as draft")
              : privateEntry ? t("Uložit soukromě", "Save privately")
              : scheduling ? t("Naplánovat zveřejnění", "Schedule publication")
              : published ? t("Zveřejnit změny", "Publish changes") : t("Zveřejnit", "Publish")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
