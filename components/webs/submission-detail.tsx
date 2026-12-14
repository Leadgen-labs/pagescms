"use client";

import { useRef, type RefObject } from "react";
import { useLanguage } from "@/contexts/language-context";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";

export type SubmissionDetail = {
  id: string;
  form: string;
  createdAt: string;
  processingStatus: string;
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

function Values({ data, labels }: { data: unknown; labels: Record<string, string> }) {
  if (Array.isArray(data)) {
    return <ul className="space-y-1">{data.map((item, index) => <li key={index}><Values data={item} labels={labels}/></li>)}</ul>;
  }
  if (isRecord(data)) {
    return <dl className="grid gap-3 sm:grid-cols-2">{Object.entries(data).map(([key, item]) => (
      <div key={key} className="min-w-0">
        <dt className="text-xs text-muted-foreground">{labels[key] ?? key.replaceAll("_", " ")}</dt>
        <dd className="whitespace-pre-wrap wrap-anywhere"><Values data={item} labels={labels}/></dd>
      </div>
    ))}</dl>;
  }
  return <>{labels[String(data)] ?? String(data ?? "—")}</>;
}

export function submissionDate(value: string, language: string) {
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const iso = dateOnly ? value + "T00:00:00Z" : value.replace(" ", "T");
  const date = new Date(/(?:Z|[+-]\d{2}:\d{2})$/i.test(iso) ? iso : iso + "Z");
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat(language, {
    dateStyle: "medium", timeStyle: dateOnly ? undefined : "short", timeZone: dateOnly ? "UTC" : "Europe/Prague",
  }).format(date);
}

export function SubmissionDrawer({ detail, name, role, labels, busy, onClose, onStatus, onArchive, trigger }: {
  detail: SubmissionDetail | null;
  name: string;
  role: string;
  labels: Record<string, string>;
  busy: boolean;
  onClose: () => void;
  onStatus: (status: string) => void;
  onArchive: () => void;
  trigger: RefObject<HTMLButtonElement | null>;
}) {
  const { t, language } = useLanguage();
  const title = useRef<HTMLHeadingElement>(null);
  const partner = detail && Object.fromEntries(Object.entries(detail.provider).filter(([key, value]) => key !== "responses" && key !== "diagnostics" && value != null));
  const storedResponses = detail && Array.isArray(detail.provider.responses) ? detail.provider.responses.filter(isRecord) : [];
  const recentEvents = [...(detail?.events ?? [])].reverse();
  const latestAttempts = recentEvents.find(event => isRecord(event.data) && Array.isArray(event.data.attempts))?.data;
  const responseSummaries = isRecord(latestAttempts) && Array.isArray(latestAttempts.attempts) ? latestAttempts.attempts.filter(isRecord) : [];
  const responses = storedResponses.length > 0 ? storedResponses : responseSummaries;
  const traceEvent = recentEvents.find(event => isRecord(event.data) && isRecord(event.data.diagnostics))?.data;
  const trace = detail?.provider.diagnostics ?? (role !== "reader" && isRecord(traceEvent) ? traceEvent.diagnostics : undefined);
  const delivery = detail && Object.fromEntries(Object.entries(detail.delivery).filter(([, value]) => value != null && (!Array.isArray(value) || value.length > 0)));
  const eventLabels: Record<string, string> = {
    received: t("Přijetí podání", "Submission received"),
    result: t("Výsledek zpracování", "Processing result"),
    validation: t("Kontrola údajů", "Validation"),
    work_status: t("Změna vyřízení", "Work status updated"),
  };
  return <Sheet open={Boolean(detail)} onOpenChange={open => { if (!open) onClose(); }}>
    {detail && <SheetContent className="flex w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl"
      onOpenAutoFocus={event => { event.preventDefault(); title.current?.focus(); }}
      onCloseAutoFocus={event => { event.preventDefault(); trigger.current?.focus(); }}>
      <SheetHeader className="border-b px-5 py-4 pe-12 sm:px-7 sm:pe-14">
        <SheetTitle ref={title} tabIndex={-1}>{name}</SheetTitle>
        <SheetDescription>{t("Podání", "Submission")} · {submissionDate(detail.createdAt, language)}</SheetDescription>
      </SheetHeader>
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5 sm:p-7">
        <div className="flex flex-wrap items-end justify-between gap-4 rounded-lg border bg-muted/40 p-4">
          <div>
            <p className="text-xs font-medium text-muted-foreground">{t("Výsledek", "Result")}</p>
            <p className={`mt-1 text-base font-semibold ${["delivery_error","validation_error","rejected"].includes(detail.processingStatus) ? "text-destructive" : ""}`}>{labels[detail.processingStatus] ?? detail.processingStatus}</p>
          </div>
          {(role === "operator" || role === "manager") && <label className="grid gap-1 text-xs text-muted-foreground">
            {t("Vyřízení", "Work status")}
            <select className="h-9 rounded-md border bg-background px-3 text-sm text-foreground" value={detail.workStatus} disabled={busy} onChange={event => onStatus(event.target.value)}>
              {["new","in_progress","done","archived"].map(state => <option key={state} value={state}>{labels[state]}</option>)}
            </select>
          </label>}
        </div>
        <section className="space-y-3" aria-label={t("Odpověď partnera", "Partner response")}>
          <h3 className="font-semibold">{t("Odpověď partnera", "Partner response")}</h3>
          {partner && Object.keys(partner).length > 0 && <div className="rounded-lg border p-4 text-sm"><Values data={partner} labels={labels}/></div>}
          {(!partner || Object.keys(partner).length === 0) && !responses.length && !isRecord(trace) && <p className="text-sm text-muted-foreground">
            {detail.anonymized ? t("Uložené údaje byly anonymizovány.", "Stored data was anonymized.")
              : role === "reader" ? t("Údaje partnera jsou dostupné operátorům a správcům.", "Partner data is available to operators and managers.")
              : t("U tohoto podání není uložená odpověď partnera.", "There is no stored partner response for this submission.")}
          </p>}
          {responses.map((response, index) => <article key={index} className="space-y-2 rounded-lg border p-4 text-sm">
            <h4 className="font-medium">{response.channel === "webhook" ? t("Odpověď webhooku", "Webhook response") : t("Odpověď integrace", "Integration response")}{responses.length > 1 ? ` ${index + 1}` : ""}</h4>
            <div className="flex flex-wrap gap-2 text-muted-foreground">
              {typeof response.outcome === "string" && <span>{labels[response.outcome] ?? response.outcome}</span>}
              {typeof response.http_status === "number" && <span className="font-mono">{t("HTTP","HTTP")} {response.http_status}</span>}
            </div>
            {response.body != null && <div className="rounded-md bg-muted/50 p-3"><Values data={response.body} labels={labels}/></div>}
          </article>)}
          {isRecord(trace) && <article className="space-y-2 rounded-lg border p-4 text-sm">
            <h4 className="font-medium">{t("Průběh předání","Delivery trace")}</h4>
            <Values data={trace} labels={labels}/>
          </article>}
        </section>
        {Object.keys(detail.fields).length > 0 && <section className="space-y-3">
          <h3 className="font-semibold">{t("Údaje z formuláře", "Form data")}</h3>
          <div className="rounded-lg border p-4 text-sm"><Values data={detail.fields} labels={Object.fromEntries(Object.entries(detail.definition.fields).map(([key, field]) => [key, field.label]))}/></div>
        </section>}
        {role === "manager" && detail.archiveAvailable && <section className="space-y-3">
          <h3 className="font-semibold">{t("Úplná žádost", "Complete application")}</h3>
          {detail.archive ? <dl className="grid gap-3 rounded-lg border p-4 text-sm sm:grid-cols-2">
            {Object.entries(detail.archive).map(([key, value]) => <div key={key} className="min-w-0">
              <dt className="text-xs text-muted-foreground">{detail.definition.fields[key]?.label ?? key.replaceAll("_", " ")}</dt>
              <dd className="whitespace-pre-wrap wrap-anywhere">{value}</dd>
            </div>)}
          </dl> : <Button variant="outline" disabled={busy} onClick={onArchive}>{t("Zobrazit úplnou žádost", "View complete application")}</Button>}
        </section>}
        {delivery && Object.keys(delivery).length > 0 && <section className="space-y-3">
          <h3 className="font-semibold">{t("Doručení", "Delivery")}</h3>
          <div className="rounded-lg border p-4 text-sm"><Values data={delivery} labels={labels}/></div>
        </section>}
        {detail.events.length > 0 && <section className="space-y-3">
          <h3 className="font-semibold">{t("Průběh", "Activity")}</h3>
          <ol className="divide-y rounded-lg border px-4 text-sm">{[...detail.events].reverse().map((entry, index) => <li key={index} className="space-y-1 py-3">
            <p className="font-medium">{eventLabels[entry.kind] ?? entry.kind.replaceAll("_", " ")}</p>
            <p className="text-xs text-muted-foreground">{submissionDate(entry.at, language)}</p>
            <Values data={isRecord(entry.data) ? Object.fromEntries(Object.entries(entry.data).filter(([key]) => key !== "attempts" && key !== "diagnostics")) : entry.data} labels={labels}/>
          </li>)}</ol>
        </section>}
        <details className="rounded-lg border p-4 text-sm">
          <summary className="cursor-pointer font-medium">{t("Technické údaje", "Technical details")}</summary>
          <p className="mt-3 wrap-anywhere font-mono text-xs">{detail.id}</p>
          <p className="mt-2 text-muted-foreground">{detail.anonymized ? t("Anonymizováno", "Anonymized") : `${t("Anonymizace", "Anonymization")} · ${submissionDate(detail.anonymizeAt, language)}`}</p>
        </details>
      </div>
    </SheetContent>}
  </Sheet>;
}
