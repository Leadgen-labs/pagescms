"use client";

import { useRef, useState, type RefObject } from "react";
import { Check, ChevronDown, CircleAlert, CircleCheck, Clock3, Copy, History, Settings2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { ErrorText } from "@/components/error-text";
import { useLanguage } from "@/contexts/language-context";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { SubmissionOutcome, type DeliveryFailure } from "./submission-outcome";

export type SubmissionDetail = {
  id: string;
  form: string;
  createdAt: string;
  processingStatus: string;
  deliveryFailure?: DeliveryFailure | null;
  workStatus: string;
  anonymized: boolean;
  anonymizeAt: string;
  archiveAvailable?: boolean;
  archive?: Record<string, string>;
  fields: Record<string, unknown>;
  definition: { fields: Record<string, { label: string }> };
  provider: Record<string, unknown>;
  delivery: Record<string, unknown>;
  events: { kind: string; at: string; data: unknown }[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function Values({ data, labels, translate = true }: { data: unknown; labels: Record<string, string>; translate?: boolean }) {
  if (Array.isArray(data)) {
    return <ul className="space-y-2">{data.map((item, index) => <li key={index}><Values data={item} labels={labels} translate={translate}/></li>)}</ul>;
  }
  if (isRecord(data)) {
    return <dl className="divide-y divide-border/60">{Object.entries(data).map(([key, item]) => (
      <div key={key} className="grid min-w-0 gap-1 py-2 first:pt-0 last:pb-0 sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-4">
        <dt className="wrap-anywhere text-muted-foreground">{Object.hasOwn(labels, key) ? labels[key] : key.replaceAll("_", " ")}</dt>
        <dd className={cn("min-w-0 whitespace-pre-wrap wrap-anywhere", isRecord(item) && "sm:col-span-2 sm:pl-4")}>
          <Values data={item} labels={labels} translate={translate}/>
        </dd>
      </div>
    ))}</dl>;
  }
  return <>{translate && Object.hasOwn(labels, String(data)) ? labels[String(data)] : String(data ?? "—")}</>;
}

function Reference({ label, value }: { label: string; value: string }) {
  const { t } = useLanguage();
  const [copied, setCopied] = useState<boolean | null>(null);
  const action = t(`Kopírovat ${label}`, `Copy ${label}`);
  return <div className="grid items-center gap-x-4 sm:grid-cols-[10rem_minmax(0,1fr)]">
    <dt className="text-muted-foreground">{label}</dt>
    <dd className="flex min-w-0 items-center justify-between gap-2">
      <code className="min-w-0 select-all font-mono text-xs wrap-anywhere">{value}</code>
      <Button type="button" variant="ghost" size="icon-sm" title={action} aria-label={action}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            setCopied(true);
          } catch {
            setCopied(false);
          }
        }} onBlur={() => setCopied(null)}>
        {copied ? <Check aria-hidden className="text-emerald-600"/> : <Copy aria-hidden className="text-muted-foreground"/>}
      </Button>
      <span role="status" className="sr-only">{copied === true ? t("Zkopírováno", "Copied") : ""}</span>
      {copied === false && <span role="alert" className="text-xs text-destructive">{t("Kopírování selhalo", "Copy failed")}</span>}
    </dd>
  </div>;
}

export function submissionDate(value: string, language: string) {
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const iso = dateOnly ? value + "T00:00:00Z" : value.replace(" ", "T");
  const date = new Date(/(?:Z|[+-]\d{2}:\d{2})$/i.test(iso) ? iso : iso + "Z");
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat(language, {
    dateStyle: "medium", timeStyle: dateOnly ? undefined : "short", timeZone: dateOnly ? "UTC" : "Europe/Prague",
  }).format(date);
}

export function SubmissionDrawer({ detail, name, role, labels, busy, error, onClose, onStatus, onArchive, trigger }: {
  detail: SubmissionDetail | null;
  name: string;
  role: string;
  labels: Record<string, string>;
  busy: boolean;
  error?: string;
  onClose: () => void;
  onStatus: (status: string) => void;
  onArchive: () => void;
  trigger: RefObject<HTMLButtonElement | null>;
}) {
  const { t, language } = useLanguage();
  const title = useRef<HTMLHeadingElement>(null);
  const canManage = role === "operator" || role === "manager";
  const provider = detail && canManage && !detail.anonymized ? detail.provider : {};
  const { responses: stored, diagnostics, origin_id, process_id, eid, http_status, ...partner } = provider;
  const references = Object.entries({ origin_id, process_id, eid }).filter((entry): entry is [string, string] =>
    typeof entry[1] === "string" && entry[1].length > 0);
  const recentEvents = [...(detail?.events ?? [])].reverse();
  const evidence = canManage && !detail?.anonymized ? recentEvents : [];
  const latestAttempts = evidence.find(event => isRecord(event.data) && Array.isArray(event.data.attempts))?.data;
  const attempts = isRecord(latestAttempts) ? latestAttempts.attempts : null;
  const responses = Array.isArray(stored) && stored.length ? stored.filter(isRecord) : Array.isArray(attempts) ? attempts.filter(isRecord) : [];
  const traceEvent = evidence.find(event => isRecord(event.data) && isRecord(event.data.diagnostics))?.data;
  const trace = diagnostics ?? (isRecord(traceEvent) ? traceEvent.diagnostics : undefined);
  const offer = isRecord(trace) && typeof trace.offer === "string" ? labels[trace.offer] : undefined;
  const reason = isRecord(trace) && typeof trace.reason === "string" ? trace.reason : undefined;
  const localDecision = reason === "site-vehicle-mileage";
  if (reason && reason !== partner.reason_code) partner.reason = reason;
  if (isRecord(trace) && trace.follow_up_offered === true) partner.follow_up_offered = true;
  const partnerFields = Object.fromEntries(Object.entries(partner).filter(([, value]) => value != null && value !== ""));
  const hasReceipt = references.length > 0 || Object.keys(partnerFields).length > 0 || http_status != null;
  const hasPartner = hasReceipt || responses.length > 0;
  const delivery = Object.fromEntries(Object.entries(detail?.delivery ?? {}).filter(([, value]) => value != null && (!Array.isArray(value) || value.length > 0)));
  const responseLabels = {
    ...labels,
    completed: t("Dokončeno", "Completed"), pending: t("Čeká na zpracování", "Pending"),
    waiting: t("Čeká se", "Waiting"), processing: t("Zpracovává se", "Processing"),
    approved: t("Schváleno", "Approved"), declined: t("Odmítnuto", "Declined"),
    failed: t("Selhalo", "Failed"), success: t("Úspěšné", "Successful"),
    created: t("Vytvořeno", "Created"), filtered: t("Vyřazeno", "Filtered"),
    sold: t("Prodáno", "Sold"), next_waiting: t("Čeká na další krok", "Awaiting next step"),
  };
  const failed = ["delivery_error", "validation_error", "rejected"].includes(detail?.processingStatus ?? "");
  const accepted = detail?.processingStatus === "accepted";
  const ResultIcon = failed ? CircleAlert : accepted ? CircleCheck : Clock3;
  const fieldLabels = Object.fromEntries(Object.entries(detail?.definition.fields ?? {}).map(([key, field]) => [key, field.label]));
  const eventLabels: Record<string, string> = {
    received: t("Přijetí podání", "Submission received"),
    result: t("Výsledek zpracování", "Processing result"),
    validation: t("Kontrola údajů", "Validation"),
    work_status: t("Změna vyřízení", "Work status updated"),
  };
  return <Sheet open={Boolean(detail)} onOpenChange={open => { if (!open) onClose(); }}>
    {detail && <SheetContent className="flex w-full flex-col gap-0 overflow-hidden bg-card p-0 text-sm sm:max-w-[600px] [&>button]:top-4 [&>button]:right-3 [&>button]:grid [&>button]:size-9 [&>button]:place-items-center"
      onOpenAutoFocus={event => { event.preventDefault(); title.current?.focus(); }}
      onCloseAutoFocus={event => { event.preventDefault(); trigger.current?.focus(); }}>
      <header className="shrink-0 border-b px-5 py-5 sm:px-7">
        <SheetTitle ref={title} tabIndex={-1} className="me-8 text-xl tracking-tight wrap-anywhere focus:outline-none">
          {name}{offer && !name.toLocaleLowerCase().includes(offer.toLocaleLowerCase()) && ` · ${offer}`}
        </SheetTitle>
        <SheetDescription className="mt-1 tabular-nums">{submissionDate(detail.createdAt, language)}</SheetDescription>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div className={cn("inline-flex items-start gap-1.5 font-semibold",
            failed && "text-destructive", accepted && "text-emerald-700 dark:text-emerald-400")}>
            <ResultIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
            <SubmissionOutcome status={detail.processingStatus} label={labels[detail.processingStatus] ?? detail.processingStatus} failure={detail.deliveryFailure}/>
          </div>
          {canManage ? <label className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            {t("Vyřízení", "Work status")}
            <select className="h-9 rounded-md border bg-card px-2 text-sm font-medium text-foreground" value={detail.workStatus} disabled={busy} onChange={event => onStatus(event.target.value)}>
              {["new","in_progress","done","archived"].map(state => <option key={state} value={state}>{labels[state]}</option>)}
            </select>
          </label> : <span>{labels[detail.workStatus]}</span>}
        </div>
        {error && <div role="alert" className="mt-3 text-destructive"><ErrorText text={error}/></div>}
      </header>
      <div className="min-h-0 flex-1 divide-y overflow-y-auto px-5 pb-5 sm:px-7">
        {detail.anonymized && <p className="py-5 text-muted-foreground">{t("Uložené údaje byly anonymizovány.", "Stored data was anonymized.")}</p>}
        {canManage && !detail.anonymized && (hasPartner || failed || isRecord(trace)) && <section className="space-y-3 py-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-semibold">
              {localDecision ? t("Kontrola na webu", "Website validation")
                : typeof partner.name === "string" && /^paldock(?:-|$)/i.test(partner.name) ? t("Odpověď PalDocku", "PalDock response")
                : t("Odpověď partnera", "Partner response")}
            </h3>
            {typeof http_status === "number" && <span className="font-mono text-xs text-muted-foreground">{t("HTTP", "HTTP")} {http_status}</span>}
          </div>
          {!hasPartner && <p className="text-muted-foreground">{t("Odpověď partnera se neuložila.", "No partner response was recorded.")}</p>}
          {hasPartner && !responses.some(response => response.body != null) && <p className="text-muted-foreground">
            {t("Tělo odpovědi není k dispozici.", "The response body is unavailable.")}
          </p>}
          {!!Object.keys(partnerFields).length && <Values data={partnerFields} labels={responseLabels}/>}
          {responses.map((response, index) => {
            const showHttp = typeof response.http_status === "number" && (responses.length > 1 || response.http_status !== http_status);
            const showOutcome = typeof response.outcome === "string" && (response.outcome !== "delivered" || responses.length > 1 || !accepted || !hasReceipt);
            if (!showHttp && !showOutcome && response.body == null) return null;
            return <div key={index} className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                {responses.length > 1 && <span>{response.channel === "webhook" ? "Webhook" : t("Integrace", "Integration")} {index + 1}</span>}
                {showOutcome && <span className={cn("font-medium", response.outcome !== "delivered" && "text-destructive")}>
                  {labels[String(response.outcome)] ?? String(response.outcome)}
                </span>}
                {showHttp && <span className="font-mono text-xs text-muted-foreground">{t("HTTP", "HTTP")} {String(response.http_status)}</span>}
              </div>
              {response.body != null && <div className="wrap-anywhere"><Values data={response.body} labels={responseLabels}/></div>}
            </div>;
          })}
          {!!references.length && <dl className="space-y-1">
            {references.map(([key, value]) => <Reference key={key} label={labels[key]} value={value}/>)}
          </dl>}
        </section>}
        {!detail.anonymized && !!Object.keys(detail.fields).length && <section className="space-y-3 py-5">
          <h3 className="text-base font-semibold">{t("Údaje z formuláře", "Form data")}</h3>
          <Values data={detail.fields} labels={fieldLabels} translate={false}/>
        </section>}
        {role === "manager" && !detail.anonymized && detail.archiveAvailable && <section className="space-y-3 py-5">
          {detail.archive ? <>
            <h3 className="text-base font-semibold">{t("Úplná žádost", "Complete application")}</h3>
            <Values data={detail.archive} labels={fieldLabels} translate={false}/>
          </> : <Button variant="outline" disabled={busy} onClick={onArchive}>{t("Zobrazit úplnou žádost", "View complete application")}</Button>}
        </section>}
        {(!!detail.events.length || !!Object.keys(delivery).length) && <details className="group">
          <summary className="flex cursor-pointer items-center gap-2 py-4 font-medium">
            <History className="size-4 text-muted-foreground" aria-hidden/>{t("Historie a doručení", "History and delivery")}
            <ChevronDown className="ml-auto size-4 group-open:rotate-180" aria-hidden/>
          </summary>
          {!!Object.keys(delivery).length && <div className="pb-4"><Values data={delivery} labels={labels}/></div>}
          <ol className="divide-y">{recentEvents.map((entry, index) => <li key={index} className="space-y-2 py-3">
            <div className="flex flex-wrap items-center justify-between gap-1">
              <span className="font-medium">{eventLabels[entry.kind] ?? entry.kind.replaceAll("_", " ")}</span>
              <span className="text-xs text-muted-foreground">{submissionDate(entry.at, language)}</span>
            </div>
            {!detail.anonymized && <Values data={isRecord(entry.data) ? Object.fromEntries(Object.entries(entry.data).filter(([key]) => key !== "attempts" && key !== "diagnostics")) : entry.data} labels={labels}/>}
          </li>)}</ol>
        </details>}
        <details className="group">
          <summary className="flex cursor-pointer items-center gap-2 py-4 font-medium">
            <Settings2 className="size-4 text-muted-foreground" aria-hidden/>{t("Technické údaje", "Technical details")}
            <ChevronDown className="ml-auto size-4 group-open:rotate-180" aria-hidden/>
          </summary>
          <dl><Reference label={t("ID podání", "Submission ID")} value={detail.id}/></dl>
          <p className="mt-2 text-muted-foreground">{detail.anonymized ? t("Anonymizováno", "Anonymized") : `${t("Anonymizace", "Anonymization")} · ${submissionDate(detail.anonymizeAt, language)}`}</p>
          {responses.length > 0 && <div className="mt-4 space-y-3">
            <h4 className="font-semibold">{labels.responses}</h4>
            <Values data={responses.map(({ channel, outcome, destination, http_status }) => ({
              channel, outcome, ...(destination != null && { destination }), ...(http_status != null && { http_status }),
            }))} labels={{ ...responseLabels, channel: t("Kanál", "Channel"), outcome: t("Výsledek", "Outcome"),
              destination: t("Cíl", "Destination"), handler: t("Integrace", "Integration") }}/>
          </div>}
          {isRecord(trace) && <div className="mt-4 space-y-3">
            <h4 className="font-semibold">{t("Průběh předání","Delivery trace")}</h4>
            <Values data={trace} labels={responseLabels}/>
          </div>}
        </details>
      </div>
    </SheetContent>}
  </Sheet>;
}
