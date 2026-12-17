"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ClipboardList, Eye, EyeOff, PencilLine, Trash2, X } from "lucide-react";
import { useUi } from "@/components/use-ui";
import {
  REPORT_DESCRIPTION_MAX, REPORT_DRAFT_TTL, REPORT_TITLE_MAX, unsafeReportText,
} from "@/lib/webs/issue-report/contract";
import type { ReportContext, ReportDestination, ReportResult, ReportSubmission } from "@/lib/webs/issue-report/contract";
import { captureRegion, flatten, loadRenderer, readContext, uploadedImage } from "./capture";
import { ImageEditor } from "./image-editor";
import { openDrafts } from "./drafts";
import { ReportTechnicalDetails } from "./report-technical-details";
import type { Draft } from "./drafts";
import { selectViewportRegion } from "./selection";
import "./report-panel.css";
import { reportSignedOut, type Bootstrap, type PreviousReport, type Transport } from "./preview-channel";

class ReportError extends Error {
  constructor(readonly status: number, message: string, readonly code?: string) { super(message); }
}

type Editor = { id: string; source: HTMLCanvasElement };

const labels = {
  queued: "Queued", creating: "Creating issue", unknown: "Checking uncertain result",
  rejected: "Rejected by tracker", attaching: "Attaching image",
  attachment_partial: "Issue created · attachment pending", delivered: "Delivered",
  removing: "Removing attachment", removed: "Attachment removed",
};
const terminal = (result?: ReportResult) =>
  result?.state === "delivered" || result?.state === "removed" || result?.state === "rejected";
const validText = (draft: Draft) =>
  Boolean(draft.title.trim() && draft.description.trim() && !unsafeReportText.test(draft.title + "\n" + draft.description));
const ready = (draft: Draft) => draft.saved !== false && !draft.destination && validText(draft) && (!draft.png || draft.confirmed);
const draftStatus = (draft: Draft) => draft.result ? labels[draft.result.state] :
  draft.destination ? (draft.error ? "Delivery pending" : "Sending") : ready(draft) ? "Ready" : "Draft";

type Props = {
  pathname: string;
  screen?: ReportContext["screen"];
  build: string;
  preview?: ReportContext["preview"];
  endpoint?: string;
  bootstrap?: Bootstrap;
  customerReview?: boolean;
  transport?: Transport;
  onSessionEnd?: () => void;
  openStore?: (scope: string) => Promise<Awaited<ReturnType<typeof openDrafts>>>;
  locate?: (page: string, context: ReportContext) => Promise<boolean>;
};

export function ReportPanel({ pathname, screen, build, preview, endpoint, bootstrap, customerReview = false, transport, onSessionEnd, openStore, locate }: Props) {
  const t = useUi();
  const contextFor = (region?: ReportContext["region"]) => readContext(screen!, build, region, preview);
  const [destination, setDestination] = useState<ReportDestination | null>(null);
  const [records, setRecords] = useState<Draft[]>([]);
  const [panel, setPanel] = useState(false);
  const [selected, setSelected] = useState<string>();
  const [shownImage, showImage] = useState<string>();
  const beforeEdit = useRef<Draft | undefined>(undefined);
  const [editor, setEditor] = useState<Editor>();
  const [candidate, setCandidate] = useState<{ id: string; png: string }>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [history, setHistory] = useState<PreviousReport[]>([]);
  const [historyError, setHistoryError] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [originalImage, setOriginalImage] = useState<{ id: string; png?: string; error?: boolean }>();
  const [showingLocation, setShowingLocation] = useState(false);
  const drafts = useRef(new Map<string, Draft>());
  const store = useRef<Awaited<ReturnType<typeof openDrafts>> | null>(null);
  const pending = useRef(new Set<string>());
  const loading = useRef<Promise<void> | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const cancelSelection = useRef<(() => void) | null>(null);

  const scope = useRef<string | null>(null);
  const generation = useRef(0);
  const initial = useRef(bootstrap);

  function clearSession() {
    generation.current += 1;
    initial.current = undefined;
    scope.current = null;
    cancelSelection.current?.();
    cancelSelection.current = null;
    store.current?.close();
    store.current = null;
    drafts.current = new Map();
    pending.current.clear();
    setDestination(null);
    setMessage("");
    setRecords([]);
    setSelected(undefined);
    beforeEdit.current = undefined;
    showImage(undefined);
    setLoaded(false);
    setHistory([]);
    setHistoryError(false);
    setLoadingHistory(false);
    setOriginalImage(undefined);
    setShowingLocation(false);
    setPanel(false);
    setEditor(undefined);
    setCandidate(undefined);
    setBusy(false);
    onSessionEnd?.();
  }

  async function api<T>(payload: object, bound = scope.current): Promise<T> {
    if (bound !== scope.current) throw new ReportError(409, "Reporting session changed", "scope_changed");
    const current = generation.current;
    const request = bound ? { ...payload, draftScope: bound } : payload;
    const reply = transport ? await transport(request) : await (async () => {
      const response = await fetch(endpoint!, {
        method: "POST", headers: { "content-type": "application/json" },
        cache: "no-store", body: JSON.stringify(request), signal: AbortSignal.timeout(30_000),
      });
      return { status: response.status, data: await response.json().catch(() => null) };
    })();
    const { status, data } = reply;
    if (current !== generation.current) throw new ReportError(409, "Reporting session changed", "scope_changed");
    if (bound && (status === 401 || status === 403 || data?.code === "scope_changed")) clearSession();
    if (status >= 400 || !data) throw new ReportError(status, data?.error || "Reporting service unavailable.", data?.code);
    return data as T;
  }

  function renderDrafts() {
    setRecords([...drafts.current.values()].sort((a, b) => b.editedAt - a.editedAt));
  }

  async function loadHistory(bound: string | null) {
    const current = generation.current;
    setLoadingHistory(true);
    try {
      const data = await api<{ entries: PreviousReport[]; statusUnavailable: boolean }>({ op: "previous-review" }, bound);
      if (generation.current !== current) return;
      if (!Array.isArray(data.entries)) throw new Error("Missing review history");
      setHistory(data.entries);
      setHistoryError(data.statusUnavailable);
    } catch {
      if (generation.current === current) setHistoryError(true);
    } finally {
      if (generation.current === current) setLoadingHistory(false);
    }
  }

  function load() {
    if (loading.current) return loading.current;
    if (store.current) return Promise.resolve();
    setMessage("");
    const current = generation.current;
    loading.current = (async () => {
      let opened: Awaited<ReturnType<typeof openDrafts>> | undefined;
      try {
        const data = initial.current ?? await api<Bootstrap>({ op: "destination" });
        if (generation.current !== current) return;
        initial.current = undefined;
        scope.current = data.draftScope;
        // Revalidate the bootstrap before reading its scoped device cache.
        await api({ op: "session" }, data.draftScope);
        if (!openStore && !data.draftKey) throw new Error("Draft key unavailable");
        opened = openStore ? await openStore(data.draftScope) : await openDrafts(data.draftScope, data.draftKey!);
        const saved = await opened.load();
        if (generation.current !== current) {
          opened.close();
          return;
        }
        store.current = opened;
        drafts.current = new Map(saved.map(draft => [draft.id, draft]));
        setDestination(data.destination);
        renderDrafts();
        setLoaded(true);
        if (customerReview) void loadHistory(data.draftScope);
      } catch {
        opened?.close();
        if (generation.current === current) setMessage("Couldn’t open drafts for this workspace.");
      } finally {
        loading.current = null;
      }
    })();
    return loading.current;
  }

  function persist(draft: Draft) {
    drafts.current.set(draft.id, draft);
    renderDrafts();
    return (store.current?.save(draft) ?? Promise.reject(new Error("Draft storage unavailable"))).catch(error => {
      setMessage("Couldn’t save this draft on this device.");
      throw error;
    });
  }

  function update(id: string, change: Partial<Draft>, userEdit = false) {
    const current = drafts.current.get(id);
    if (!current || (current.destination && userEdit)) return;
    const changed = { ...current, ...change, ...(userEdit ? { editedAt: Date.now(), ...(customerReview ? { saved: false } : { confirmed: false }) } : {}) };
    void persist(changed).catch(() => undefined);
  }

  function create(context: ReportContext, png?: string, copied?: Pick<Draft, "id" | "title" | "description">) {
    beforeEdit.current = undefined;
    const draft: Draft = {
      id: crypto.randomUUID(), title: "", description: "", context, editedAt: Date.now(), confirmed: false, png,
      ...(customerReview ? { saved: false } : {}),
      ...(copied && { id: copied.id, title: copied.title, description: copied.description }),
    };
    void persist(draft).catch(() => undefined);
    setSelected(draft.id);
    return draft;
  }

  function reconcile(result: ReportResult) {
    const draft = drafts.current.get(result.id);
    if (!draft) return;
    const finished = (!customerReview && result.state === "delivered") || result.state === "removed" || !result.hasAttachment;
    if (draft.result?.state === result.state && draft.result.retryAt === result.retryAt && draft.result.hasAttachment === result.hasAttachment && !draft.error) return;
    update(result.id, { result, error: undefined, conflict: undefined, ...(finished ? { png: undefined, confirmed: false } : {}) });
  }

  async function submit(id: string, selectedDestination?: ReportDestination, batch?: { id: string; size: number }) {
    const draft = drafts.current.get(id);
    if (!draft || pending.current.has(id) || terminal(draft.result)) return;
    const target = draft.destination ?? selectedDestination;
    if (!target || (!draft.destination && !ready(draft))) return;
    const bound = scope.current;
    if (!bound || draft.conflict) return;
    pending.current.add(id);
    let persisted = Boolean(draft.destination);
    try {
      if (!persisted) {
        // Persist the ID and exact destination before the browser can send,
        // so a lost response/reload can only retry the same submission.
        await persist({ ...draft, destination: target, error: undefined, editedAt: Date.now() });
        persisted = true;
      }
      const report: ReportSubmission = {
        id, title: draft.title, description: draft.description, context: draft.context,
        image: draft.png ? { png: draft.png, confirmed: true } : null, destination: target,
      };
      const { report: result } = await api<{ report: ReportResult }>({ op: "submit", report, ...(batch ? { batch } : {}) }, bound);
      reconcile(result);
    } catch (error) {
      if (!persisted) update(id, { destination: undefined });
      else if (error instanceof ReportError && error.code === "delivery_cancelled") {
        update(id, { destination: undefined, error: undefined });
      } else if (error instanceof ReportError && error.status === 400) {
        update(id, { destination: undefined, confirmed: false, error: error.message });
      } else if (error instanceof ReportError && error.status === 409) {
        update(id, { error: error.message, conflict: error.code === "destination_changed" ? "destination" : "id" });
      } else {
        update(id, { error: error instanceof ReportError ? error.message : "Connection interrupted. Checking delivery." });
      }
    } finally {
      pending.current.delete(id);
    }
  }

  function removeLocal(id: string) {
    drafts.current.delete(id);
    if (selected === id) setSelected(undefined);
    if (shownImage === id) showImage(undefined);
    renderDrafts();
    void store.current?.remove(id).catch(() => setMessage("Couldn’t remove this draft from the device."));
  }

  useEffect(() => {
    if (!loaded) return;
    let running = false;
    let active = true;
    async function refresh() {
      if (running || !active) return;
      running = true;
      try {
        const bound = scope.current;
        if (!bound) return;
        await api({ op: "session" }, bound);
        if (!active || bound !== scope.current) return;
        for (const draft of drafts.current.values()) {
          if (!customerReview && draft.editedAt + REPORT_DRAFT_TTL <= Date.now() && !pending.current.has(draft.id)) removeLocal(draft.id);
        }
        const tracked = [...drafts.current.values()].filter(draft => draft.destination && !terminal(draft.result));
        for (let i = 0; i < tracked.length; i += 30) {
          const items = tracked.slice(i, i + 30);
          const { reports } = await api<{ reports: ReportResult[] }>({ op: "status", ids: items.map(draft => draft.id) }, bound);
          if (!active) return;
          for (const result of reports) reconcile(result);
          const found = new Set(reports.map(report => report.id));
          await Promise.allSettled(items.filter(draft => !found.has(draft.id) && !draft.conflict &&
            (draft.result === undefined)).map(draft => submit(draft.id)));
        }
      } catch { /* Keep the last known delivery state through temporary outages. */ }
      finally { running = false; }
    }
    void refresh();
    const timer = window.setInterval(refresh, 5000);
    const foreground = () => { if (!document.hidden) void refresh(); };
    const storage = (event: StorageEvent) => { if (reportSignedOut(event)) clearSession(); };
    window.addEventListener("focus", foreground);
    window.addEventListener("pageshow", foreground);
    window.addEventListener("storage", storage);
    document.addEventListener("visibilitychange", foreground);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", foreground);
      window.removeEventListener("pageshow", foreground);
      window.removeEventListener("storage", storage);
      document.removeEventListener("visibilitychange", foreground);
    };
    // The interval reads the current worklist and store from refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, endpoint]);

  useEffect(() => { if (bootstrap) void load(); }, [bootstrap]);

  useEffect(() => () => {
    cancelSelection.current?.();
    store.current?.close();
    store.current = null;
    generation.current += 1;
  }, []);

  useEffect(() => {
    cancelSelection.current?.();
    cancelSelection.current = null;
  }, [pathname]);

  useEffect(() => {
    const sheet = dialog.current;
    if (panel && sheet && !sheet.open) sheet.showModal();
  }, [panel]);

  function close() {
    setPanel(false);
    setEditor(undefined);
    setCandidate(undefined);
  }

  function open() {
    if (customerReview) setSelected(undefined);
    setPanel(true);
    void load();
  }

  function capture(draftId?: string) {
    if (!screen || busy || cancelSelection.current || (preview && new URL(preview.url).pathname !== location.pathname)) return;
    if (!window.PointerEvent || (visualViewport && Math.abs(visualViewport.scale - 1) > 0.01)) {
      open();
      if (draftId) setSelected(draftId);
      else if (customerReview) {
        const current = generation.current;
        void load().then(() => {
          if (current === generation.current && store.current) create(contextFor());
        });
      }
      setMessage(customerReview && window.PointerEvent ? "Return to normal zoom to capture a region." : "Region capture is unavailable here. Upload an image or continue without one.");
      return;
    }
    const reopen = panel;
    setMessage("");
    // Preserve underlying menu/dialog focus. Close only the reporter UI.
    close();
    void loadRenderer().catch(() => undefined);
    const pathAtStart = location.pathname;
    const current = generation.current;
    cancelSelection.current = selectViewportRegion({
      hint: t(customerReview ? "Click an element or drag to select" : "Drag to select a region"),
      cancel: t("Cancel"),
      touch: customerReview ? {
        hint: t("Tap an element or drag to select"), use: t("Use selection"), scroll: t("Swipe here to scroll"),
        start: t("Adjust top left corner"), end: t("Adjust bottom right corner"),
      } : undefined,
    }, region => {
      cancelSelection.current = null;
      if (location.pathname !== pathAtStart) return;
      if (!region) {
        if (reopen) setPanel(true);
        return;
      }
      const context = contextFor(region);
      setBusy(true);
      void (async () => {
        let image: HTMLCanvasElement | undefined;
        let png: string | undefined;
        let moved = false;
        try {
          image = await captureRegion(region, context.viewport, Boolean(preview), customerReview);
          if (customerReview) png = flatten(image);
        } catch (error) {
          moved = error instanceof Error && error.message === "Viewport changed";
        }
        await load();
        setBusy(false);
        if (generation.current !== current || location.pathname !== pathAtStart) return;
        setPanel(true);
        if (!store.current) return;
        if (customerReview) {
          if (!png) {
            setMessage(moved ? "Page moved. Select the region again." : "The region could not be captured. Try again below.");
            if (draftId && drafts.current.get(draftId)?.png) {
              setSelected(draftId);
              return;
            }
          }
          if (draftId && drafts.current.has(draftId)) {
            update(draftId, { context, png, confirmed: false }, true);
            setSelected(draftId);
          } else create(context, png);
        } else {
          if (!image) setMessage("Couldn’t capture this region. Upload an image or continue without one.");
          const draft = create(context);
          if (image) setEditor({ id: draft.id, source: image });
        }
      })();
    });
  }

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (event.altKey && event.shiftKey && event.code === "KeyR") {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (!editor) capture();
      }
    }
    window.addEventListener("keydown", shortcut, true);
    return () => window.removeEventListener("keydown", shortcut, true);
  });

  async function upload(file: File, id: string) {
    try {
      const source = await uploadedImage(file);
      if (!drafts.current.get(id)?.destination && drafts.current.has(id)) {
        update(id, {}, true);
        setEditor({ id, source });
      }
    } catch { setMessage("Choose a PNG, JPEG or WebP image up to 12 MB."); }
  }

  async function editImage(draft: Draft, png: string) {
    try {
      const bytes = Uint8Array.from(atob(png), char => char.charCodeAt(0));
      const source = await uploadedImage(new File([bytes], "report.png", { type: "image/png" }));
      if (!drafts.current.get(draft.id)?.destination && drafts.current.has(draft.id)) {
        if (!customerReview) update(draft.id, {}, true);
        setEditor({ id: draft.id, source });
      }
    } catch { setMessage("Couldn’t open the screenshot."); }
  }

  async function removeAttachment(id: string) {
    try {
      const { report } = await api<{ report: ReportResult | null }>({ op: "remove", id });
      if (report) reconcile(report);
    } catch { setMessage("Couldn’t remove the attachment. Try again."); }
  }

  async function refreshDestination() {
    try {
      const data = await api<Bootstrap>({ op: "destination" });
      setDestination(data.destination);
    } catch { setDestination(null); }
  }

  async function recoverDestination(draft: Draft, action: "check" | "review" | "discard") {
    if (pending.current.has(draft.id)) return;
    const bound = scope.current;
    pending.current.add(draft.id);
    try {
      const { reports } = await api<{ reports: ReportResult[] }>({ op: "status", ids: [draft.id] }, bound);
      if (reports[0]) {
        reconcile(reports[0]);
      } else if (draft.conflict === "destination" && action === "review") {
        await refreshDestination();
        if (bound === scope.current) {
          update(draft.id, { destination: undefined, conflict: undefined, error: undefined, confirmed: false });
        }
      } else if (draft.conflict === "destination" && action === "discard") {
        removeLocal(draft.id);
      } else {
        setMessage("No delivery has been recorded for this report.");
      }
    } catch {
      setMessage("Couldn’t check the original delivery.");
    } finally {
      pending.current.delete(draft.id);
    }
  }

  const localStatus = (draft: Draft) => t(customerReview && draft.destination && !draft.result && !draft.error ? "Awaiting confirmation" : draftStatus(draft));
  const current = records.find(draft => draft.id === selected);
  const previewPng = candidate?.id === current?.id ? candidate?.png : current?.png;
  const readyDrafts = records.filter(draft => draft.id !== editor?.id && draft.id !== candidate?.id && ready(draft));
  const readyCount = readyDrafts.length;
  const listOpen = !customerReview || !current;
  const previous = history.filter(entry => entry.kind === "applied" || !records.some(draft => draft.id === entry.id));

  async function showLocation(page: string, context: ReportContext) {
    if (!locate || showingLocation) return;
    setShowingLocation(true);
    setMessage("");
    try {
      if (await locate(page, context)) {
        if (page === preview?.url) {
          setSelected(undefined);
          close();
        }
      } else setMessage("This page is unavailable for annotation.");
    } catch {
      setMessage("This page is unavailable for annotation.");
    } finally {
      setShowingLocation(false);
    }
  }

  async function showOriginal(id: string) {
    if (originalImage?.id === id) {
      setOriginalImage(undefined);
      return;
    }
    setOriginalImage({ id });
    try {
      const { png } = await api<{ png: string }>({ op: "previous-image", id });
      setOriginalImage(current => current?.id === id ? { id, png } : current);
    } catch {
      setOriginalImage(current => current?.id === id ? { id, error: true } : current);
    }
  }

  function selectDraft(draft: Draft) {
    beforeEdit.current = draft;
    setSelected(draft.id);
    setEditor(undefined);
    setCandidate(undefined);
    setMessage("");
  }

  function cancelReport(draft: Draft) {
    const previous = beforeEdit.current;
    beforeEdit.current = undefined;
    setSelected(undefined);
    setEditor(undefined);
    setMessage("");
    if (previous?.id === draft.id) void persist(previous).catch(() => undefined);
    else removeLocal(draft.id);
  }

  function dismissPanel() {
    if (customerReview && current && !current.destination) cancelReport(current);
    close();
  }

  async function saveReport(draft: Draft) {
    if (saving || !validText(draft)) return;
    setSaving(true);
    try {
      await persist({ ...draft, confirmed: Boolean(draft.png), saved: true, editedAt: Date.now() });
      beforeEdit.current = undefined;
      setSelected(undefined);
      setMessage("");
    } catch {
      if (drafts.current.get(draft.id)?.saved) update(draft.id, { saved: false });
    } finally {
      setSaving(false);
    }
  }
  return (
    <>
      <div data-webs-report-ui className="webs-report-launchers">
        {screen && <button type="button" title={t("Capture a region (Alt+Shift+R)")} aria-label={t(customerReview ? "New edit with screenshot" : "Capture a region")}
          disabled={busy} onPointerDown={event => { event.preventDefault(); event.stopPropagation(); }} onClick={() => capture()}>
          <PencilLine size={18} aria-hidden />{customerReview && t("New edit with screenshot")}
        </button>}
        <button type="button" title={t("Issue reports")} aria-label={t("Issue reports")} onClick={open}>
          <ClipboardList size={18} aria-hidden />
        </button>
      </div>
      {panel && createPortal(<dialog ref={dialog} data-webs-report-ui className={customerReview ? "webs-report-panel webs-report-customer-panel" : "webs-report-panel"} aria-label={t("Issue reports")}
        onPointerDown={event => event.stopPropagation()}
        onFocus={event => event.stopPropagation()}
        onCancel={event => { event.preventDefault(); dismissPanel(); }}>
        <div className="webs-report-heading">
          <h2>{t(customerReview && current ? (current.destination ? "Report details" : "Report form") : "Issue reports")}</h2>
          <button type="button" aria-label={t("Close reports")} onClick={dismissPanel}><X size={18} aria-hidden /></button>
        </div>
        {customerReview && current?.destination && <button className="webs-report-back" onClick={() => {
          setSelected(undefined); setEditor(undefined); setMessage("");
        }}>{t("Back to reports")}</button>}
        {message && <p role="alert">{t(message)}</p>}
        {!loaded ? <p>{message ? <button onClick={() => void load()}>{t("Retry")}</button> : t("Opening drafts…")}</p> : (
          <>
            {(!customerReview || !destination) && <p>{destination ? <span>{`Webs · ${destination.environment} · ${destination.repository}`}</span> :
              <span>{t("Sending unavailable.")} <button onClick={() => void refreshDestination()}>{t("Refresh destination")}</button></span>}</p>}
            {preview && !customerReview && <p>{t("Confirm delivery in the CMS window.")}</p>}
            {listOpen && <div className="webs-report-actions">
              {customerReview && screen && <button className="webs-report-primary" disabled={busy} onClick={() => capture()}>
                <PencilLine size={16} aria-hidden />{t("New edit with screenshot")}
              </button>}
              <button disabled={!screen} onClick={() => {
                if (!screen) return;
                setEditor(undefined);
                setCandidate(undefined);
                create(contextFor());
              }}>{t(customerReview ? "New edit without image" : "New report without image")}</button>
              {!customerReview && <button disabled={!destination || !readyCount} onClick={() => {
                for (const draft of readyDrafts) void submit(draft.id, destination ?? undefined);
              }}>{t("Send ready ({0})", readyCount)}</button>}
            </div>}
            {listOpen && records.length > 0 && <ul aria-label={t("Report drafts")}>
              {records.map(draft => {
                const title = draft.title.trim() || t("Untitled report");
                if (!customerReview) return <li key={draft.id}>
                  <button aria-pressed={selected === draft.id} onClick={() => selectDraft(draft)}><span>{title}</span> <small>{localStatus(draft)}</small></button>
                </li>;
                const expanded = shownImage === draft.id;
                return <li className="webs-report-list-card" key={draft.id}>
                  <div className="webs-report-list-line">
                    <button className="webs-report-list-entry" onClick={() => selectDraft(draft)}>
                      <span title={title}>{title}</span>
                      {draft.context.preview && <small>{new URL(draft.context.preview.url).pathname === "/" ?
                        t("Home page (/)") : new URL(draft.context.preview.url).pathname}</small>}
                      {draft.description.trim() && <small>{draft.description.trim()}</small>}
                    </button>
                    <small className="webs-report-list-state">{ready(draft) ? t("Ready to send") : localStatus(draft)}</small>
                    {draft.png && <button className="webs-report-icon-button" aria-expanded={expanded}
                      aria-label={t(expanded ? "Hide screenshot for {0}" : "Show screenshot for {0}", title)}
                      title={t(expanded ? "Hide screenshot" : "Show screenshot")} onClick={() => showImage(expanded ? undefined : draft.id)}>
                      {expanded ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
                    </button>}
                    {!draft.destination && <button className="webs-report-icon-button" aria-label={t("Remove draft {0}", title)}
                      title={t("Remove draft")} onClick={() => removeLocal(draft.id)}><Trash2 size={18} aria-hidden /></button>}
                  </div>
                  {locate && draft.context.preview && (draft.context.region || draft.context.element?.selector) &&
                    <div className="webs-report-list-actions">
                      <button disabled={showingLocation} onClick={() => void showLocation(draft.context.preview!.url, draft.context)}>
                        {t("Show on page")}
                      </button>
                    </div>}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {expanded && draft.png && <img className="webs-report-crop" src={`data:image/png;base64,${draft.png}`} alt={t("Final screenshot preview")} />}
                </li>;
              })}
            </ul>}
            {customerReview && listOpen && readyCount > 0 && <button className="webs-report-primary" disabled={!destination} onClick={() => {
              const batch = { id: crypto.randomUUID(), size: readyDrafts.length };
              for (const draft of readyDrafts) void submit(draft.id, destination ?? undefined, batch);
            }}>{t("Send feedback ({0})", readyCount)}</button>}
            {customerReview && listOpen && historyError && <p role="status">
              {t("Couldn’t check feedback from previous versions.")}{" "}
              <button disabled={loadingHistory} onClick={() => void loadHistory(scope.current)}>{t("Retry")}</button>
            </p>}
            {customerReview && listOpen && previous.length > 0 && <section className="webs-report-previous"
              aria-label={t("From previous versions")}>
              <h3>{t("From previous versions")}</h3>
              <ul>{previous.map(entry => {
                const image = originalImage?.id === entry.id ? originalImage : undefined;
                return <li key={entry.id} className="webs-report-list-card">
                  <div className="webs-report-previous-text">
                    <strong>{entry.title}</strong>
                    <small>{entry.pathname === "/" ? t("Home page (/)") : entry.pathname}</small>
                    <small>{t(entry.kind === "applied" ? "Addressed in this version" : "Unsent draft")}</small>
                    <p className="webs-report-description">{entry.description}</p>
                  </div>
                  <div className="webs-report-list-actions">
                    {entry.kind === "draft" ? <button onClick={() => {
                      create(contextFor(), undefined, entry);
                      setMessage("Draft text copied. You can mark a spot on this page.");
                    }}>{t("Copy draft text")}</button> : <>
                      {entry.page && locate && <button disabled={showingLocation}
                        onClick={() => void showLocation(entry.page!, entry.context)}>{t("Review change")}</button>}
                      {entry.hasImage && <button aria-expanded={Boolean(image)} onClick={() => void showOriginal(entry.id)}>
                        {t(image ? "Hide original screenshot" : "Show original screenshot")}
                      </button>}
                    </>}
                  </div>
                  {entry.kind === "applied" && !entry.page && <small className="webs-report-previous-text">
                    {t("The original page is unavailable in this version.")}
                  </small>}
                  {image && (image.png ?
                    // eslint-disable-next-line @next/next/no-img-element
                    <img className="webs-report-crop" src={`data:image/png;base64,${image.png}`} alt={t("Original screenshot")} /> :
                    <p className="webs-report-previous-text" role="status">{t(image.error ?
                      "The original screenshot is unavailable." : "Opening original screenshot…")}</p>)}
                </li>;
              })}</ul>
            </section>}
            {current && <div className="webs-report-detail" aria-label={t("Report details")}>
              {current.destination ? (
                <>
                  <p>{current.title}</p>
                  {!customerReview && <p>{`Webs · ${current.destination.environment} · ${current.destination.repository}`}</p>}
                  <p role="status">{localStatus(current)}</p>
                  {customerReview && <><p className="webs-report-description">{current.description}</p><ReportTechnicalDetails context={current.context} /></>}
                  {current.result?.issue && <p><a href={current.result.issue.url} target="_blank" rel="noreferrer">{t("Issue #{0}", current.result.issue.number)}</a></p>}
                  {current.result?.state === "unknown" &&
                    <p>{t("The tracker might have created this issue. The service will keep looking for its delivery marker.")}</p>}
                  {current.error && <p role="alert">{t(current.error)}</p>}
                  {!current.result && current.error && !current.conflict && <button onClick={() => void submit(current.id)}>{t("Check and retry")}</button>}
                  {!current.result && current.conflict && <div className="webs-report-actions">
                    <button onClick={() => void recoverDestination(current, "check")}>{t("Check original delivery")}</button>
                    {current.conflict === "destination" && <>
                      <button onClick={() => void recoverDestination(current, "review")}>{t("Review current destination")}</button>
                      <button onClick={() => void recoverDestination(current, "discard")}>{t("Discard unsent draft")}</button>
                    </>}
                  </div>}
                  {current.result?.hasAttachment &&
                    <button onClick={() => void removeAttachment(current.id)}>{t("Remove attachment")}</button>}
                  {terminal(current.result) && <button onClick={() => removeLocal(current.id)}>{t("Remove from list")}</button>}
                </>
              ) : (
                <>
                  {customerReview && editor?.id !== current.id && previewPng && <div className="webs-report-crop-block">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img className="webs-report-crop" src={`data:image/png;base64,${previewPng}`} alt={t("Final screenshot preview")} />
                    <div className="webs-report-crop-actions">
                      <button onClick={() => void editImage(current, previewPng)}>{t("Edit")}</button>
                      <button onClick={() => update(current.id, { png: undefined, confirmed: false }, true)}>{t("Remove")}</button>
                    </div>
                  </div>}
                  <label>{t("Title")}<input value={current.title} maxLength={REPORT_TITLE_MAX}
                    onChange={event => update(current.id, { title: event.target.value }, true)} /></label>
                  <label>{t("Description")}<textarea aria-label={t("Description")} value={current.description} maxLength={REPORT_DESCRIPTION_MAX} rows={4}
                    onChange={event => update(current.id, { description: event.target.value }, true)} /></label>
                  {customerReview && !current.context.region && <button disabled={busy} onClick={() => capture(current.id)}>{t("Mark a spot")}</button>}
                  {customerReview && <ReportTechnicalDetails context={current.context} />}
                  {unsafeReportText.test(current.title + "\n" + current.description) &&
                    <p role="alert">{t("Remove URLs, email addresses and credentials before sending.")}</p>}
                  {current.error && <p role="alert">{t(current.error)}</p>}
                  {editor?.id === current.id ? <ImageEditor key={current.id} source={editor.source}
                    onCancel={() => setEditor(undefined)} onSave={png => {
                      if (customerReview) update(current.id, { png, confirmed: false }, true);
                      else {
                        setCandidate({ id: current.id, png });
                        update(current.id, {}, true);
                      }
                      setEditor(undefined);
                    }} /> : (
                    <>
                      {!customerReview && previewPng && <>
                        {/* The source is a locally flattened PNG and never leaves this origin as a URL. */}
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={`data:image/png;base64,${previewPng}`} alt={t("Final screenshot preview")} />
                        <label className="webs-report-check"><input type="checkbox" checked={candidate?.id !== current.id && current.confirmed}
                          onChange={event => {
                            const confirmed = event.target.checked;
                            update(current.id, { confirmed, ...(confirmed ? { png: previewPng } : {}), editedAt: Date.now() });
                            if (confirmed) setCandidate(undefined);
                          }} />
                          {t("I reviewed this screenshot and covered sensitive information.")}
                        </label>
                      </>}
                      {(!customerReview || !previewPng) && <label>{t("Upload screenshot")}<input aria-label={t("Upload screenshot")} type="file" accept="image/png,image/jpeg,image/webp"
                        onChange={event => {
                          const file = event.target.files?.[0];
                          event.target.value = "";
                          if (file) void upload(file, current.id);
                        }} /></label>}
                      {customerReview && current.context.region && <button disabled={busy} onClick={() => capture(current.id)}>{t("Retry capture")}</button>}
                      {!customerReview && previewPng && <div className="webs-report-actions">
                        <button onClick={() => void editImage(current, previewPng)}>{t("Edit screenshot")}</button>
                        <button onClick={() => { setCandidate(undefined); update(current.id, { png: undefined, confirmed: false }, true); }}>{t("Remove screenshot")}</button>
                      </div>}
                      {!customerReview && <p>{t("Screen · {0}", current.context.screen)}</p>}
                      <div className="webs-report-actions webs-report-save">
                        <button disabled={saving} onClick={() => customerReview ? cancelReport(current) : removeLocal(current.id)}>
                          {t(customerReview ? "Cancel" : "Discard draft")}
                        </button>
                        {customerReview ? <button className="webs-report-primary"
                          disabled={saving || !validText(current)}
                          onClick={() => void saveReport(current)}>{t("Save")}</button> :
                          <button className="webs-report-primary" disabled={!destination || !readyDrafts.includes(current)}
                            onClick={() => void submit(current.id, destination ?? undefined)}>{t("Send report")}</button>}
                      </div>
                    </>
                  )}
                </>
              )}
            </div>}
          </>
        )}
      </dialog>, document.body)}
    </>
  );
}
