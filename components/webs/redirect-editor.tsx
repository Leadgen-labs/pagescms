"use client";

import { useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import { ArrowDownUp, ArrowLeft, ArrowUpRight, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useConfig } from "@/contexts/config-context";
import { useLanguage } from "@/contexts/language-context";
import { useUnsavedNavigation } from "@/components/unsaved-navigation";
import { requireApiSuccess } from "@/lib/api-client";
import { getRootActions } from "@/lib/actions";
import { publicProjectPath } from "@/lib/project-url";
import { redirectIssue, redirectStatuses, type RedirectRule } from "@/lib/webs/redirect-rules";

type Snapshot = { sha: string; contentObject: RedirectRule[] };
type Edit = { index: number; rule: RedirectRule; snapshot: Snapshot };
const ruleDefaults: RedirectRule = {
  from: "", to: "", mode: "http", status: 301, enabled: true, query: "ignore", ignoreCase: false, ignoreTrailing: false,
};

export function RedirectEditor({ name, path }: { name: string; path: string }) {
  const { config } = useConfig();
  const { t } = useLanguage();
  const base = config ? `/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}` : "";
  const { data: snapshot, error, mutate } = useSWR(base ? `/api${base}/entries/${encodeURIComponent(path)}?name=${encodeURIComponent(name)}` : null,
    async url => {
      const result = await requireApiSuccess<{ status: "success"; data: Snapshot }>(await fetch(url), t("Pravidla se nepodařilo načíst.", "Could not load rules."));
      if (!result.data.sha || !Array.isArray(result.data.contentObject)) throw new Error(t("Seznam pravidel nemá správný formát.", "Invalid rule list."));
      return result.data;
    }, { revalidateOnFocus: false });
  const [edit, setEdit] = useState<Edit | null>(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [saved, setSaved] = useState(false);
  const [confirm, setConfirm] = useState<"back" | "delete" | null>(null);
  const { confirmation } = useUnsavedNavigation(dirty);
  const hasImport = getRootActions(config?.object).some(action => action.name === "presmerovani-nahled");
  function open(index: number) {
    if (!snapshot) return;
    setEdit({ index, rule: { ...ruleDefaults, ...snapshot.contentObject[index] }, snapshot });
    setDirty(false); setProblem(""); setSaved(false); setConfirm(null);
  }
  function close() { setEdit(null); setDirty(false); setProblem(""); setConfirm(null); }
  function patch(change: Partial<RedirectRule>) {
    setEdit(current => current ? { ...current, rule: { ...current.rule, ...change } } : current);
    setDirty(true); setProblem("");
  }
  async function save(remove = false) {
    if (!edit || busy || !base) return;
    const rows = [...edit.snapshot.contentObject];
    if (remove) rows.splice(edit.index, 1);
    else {
      const rule = { ...edit.rule, from: edit.rule.from.trim(), to: edit.rule.to.trim() };
      const index = edit.index < 0 ? rows.length : edit.index;
      rows[index] = { ...rule, id: rule.id || crypto.randomUUID() };
      const issue = redirectIssue(rows);
      if (issue) {
        const copy = {
          limit: t("Seznam může obsahovat nejvýš 10 000 pravidel.", "A list can contain up to 10,000 rules."),
          source: t("Zdroj musí být cesta na tomto webu.", "The source must be a path on this website."),
          target: t("Zadejte platnou cílovou cestu nebo HTTP(S) adresu.", "Enter a valid path or HTTP(S) destination."),
          type: t("Pravidlo používá nepodporované nastavení.", "The rule uses an unsupported setting."),
          duplicate: t("Zdroj už má aktivní pravidlo.", "The source already has an active rule."),
          cycle: t("Pravidla vytvářejí cyklus přesměrování.", "The rules create a redirect loop."),
        };
        setProblem([copy[issue.kind], issue.path].filter(Boolean).join(" ")); return;
      }
    }
    setBusy(true); setProblem("");
    try {
      const response = await fetch(`/api${base}/files/${encodeURIComponent(path)}`, { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ type: "content", name, sha: edit.snapshot.sha, content: rows, onConflict: "error" }) });
      const { data } = await requireApiSuccess<{ status: "success"; data: { sha: string } }>(response, t("Pravidla se nepodařilo uložit.", "Could not save rules."));
      await mutate({ sha: data.sha, contentObject: rows }, { revalidate: false });
      close(); setSaved(true);
    } catch (issue) { setProblem(issue instanceof Error ? issue.message : String(issue)); }
    finally { setBusy(false); }
  }
  const heading = t("Přesměrování", "Redirects");
  const select = "cms-select w-full";
  return <section className="space-y-4">
    <header className="cms-title-row">
      <h1 className="cms-page-heading"><ArrowUpRight aria-hidden />{heading}</h1>
      {edit ? <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" disabled={busy} onClick={() => dirty ? setConfirm("back") : close()}><ArrowLeft aria-hidden />{t("Zpět na seznam", "Back to list")}</Button>
        <Button type="submit" form="redirect-rule" disabled={!dirty || busy}>{busy ? t("Ukládá se…", "Saving…") : t("Uložit", "Save")}</Button>
      </div> : <div className="flex flex-wrap gap-2">
        {hasImport && <Button asChild variant="outline"><Link href={publicProjectPath(`${base}/transfer`) + "?tab=redirects"}><ArrowDownUp aria-hidden />{t("Hromadný import", "Bulk import")}</Link></Button>}
        <Button type="button" disabled={!snapshot} onClick={() => open(-1)}><Plus aria-hidden />{t("Nové pravidlo", "New rule")}</Button>
      </div>}
    </header>
    {error && <p role="alert" className="text-sm text-destructive">{error.message}</p>}
    {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
    {saved && <p role="status" className="text-sm text-muted-foreground">{t("Uloženo. Změny se projeví po nasazení.", "Saved. Changes take effect after deployment.")}</p>}
    {edit ? <form id="redirect-rule" className="cms-well max-w-3xl" onSubmit={event => { event.preventDefault(); void save(); }}>
      <fieldset disabled={busy} className="cms-panel grid gap-4 p-4">
        <h2 className="font-semibold">{edit.index < 0 ? t("Nové pravidlo", "New rule") : t("Upravit pravidlo", "Edit rule")}</h2>
        <label className="grid gap-1 text-sm font-medium">{t("Původní cesta", "Source path")}<Input required value={edit.rule.from} onChange={event => patch({ from: event.target.value })} /></label>
        <label className="grid gap-1 text-sm font-medium">{t("Cíl", "Destination")}<Input required value={edit.rule.to} onChange={event => patch({ to: event.target.value })} /></label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1 text-sm font-medium">{t("HTTP stav", "HTTP status")}<select className={select} value={edit.rule.status} onChange={event => patch({ status: Number(event.target.value) })}>{redirectStatuses.map(status => <option key={status}>{status}</option>)}</select></label>
          <label className="grid gap-1 text-sm font-medium">{t("Typ", "Type")}<select className={select} value={edit.rule.mode} onChange={event => patch({ mode: event.target.value as RedirectRule["mode"] })}><option value="http">{t("HTTP", "HTTP")}</option><option value="javascript">{t("JavaScript", "JavaScript")}</option></select></label>
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={edit.rule.enabled !== false} onChange={event => patch({ enabled: event.target.checked })} />{t("Aktivní", "Enabled")}</label>
        <details className="cms-editor-disclosure"><summary>{t("Shoda adresy", "URL matching")}</summary><div>
          <label className="grid gap-1 text-sm">{t("Parametry adresy", "Query parameters")}<select className={select} value={edit.rule.query} onChange={event => patch({ query: event.target.value as RedirectRule["query"] })}>
            <option value="ignore">{t("Ignorovat", "Ignore")}</option><option value="exact">{t("Přesná shoda", "Exact match")}</option><option value="pass">{t("Předat do cíle", "Pass through")}</option>
          </select></label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!edit.rule.ignoreCase} onChange={event => patch({ ignoreCase: event.target.checked })} />{t("Ignorovat velikost písmen", "Ignore case")}</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!edit.rule.ignoreTrailing} onChange={event => patch({ ignoreTrailing: event.target.checked })} />{t("Ignorovat koncové lomítko", "Ignore trailing slash")}</label>
        </div></details>
        {edit.index >= 0 && <Button type="button" variant="ghost" className="justify-self-start" onClick={() => setConfirm("delete")}>{t("Odebrat pravidlo", "Remove rule")}</Button>}
        {confirm && <div role="alert" className="flex flex-wrap items-center gap-2 rounded-lg border p-3 text-sm">
          <span className="flex-1">{confirm === "back" ? t("Zahodit změny pravidla?", "Discard changes to this rule?") : t("Odebrat toto pravidlo?", "Remove this rule?")}</span>
          <Button type="button" variant="outline" size="sm" onClick={() => setConfirm(null)}>{t("Zrušit", "Cancel")}</Button>
          <Button type="button" size="sm" onClick={() => confirm === "back" ? close() : void save(true)}>{confirm === "back" ? t("Zahodit", "Discard") : t("Odebrat", "Remove")}</Button>
        </div>}
      </fieldset>
    </form> : !snapshot ? !error && <p role="status">{t("Načítání…", "Loading…")}</p> : <div className="cms-well">
      <div className="cms-table">
        <table className="w-full table-fixed text-left text-sm">
          <thead><tr><th scope="col" className="w-[36%] px-3">{t("Původní cesta", "Source path")}</th><th scope="col" className="px-3">{t("Cíl", "Destination")}</th><th scope="col" className="hidden w-[21%] px-3 sm:table-cell">{t("Stav a typ", "Status and type")}</th></tr></thead>
          <tbody className="divide-y">{snapshot.contentObject.map((rule, index) => <tr key={`${rule.id ?? rule.from}:${index}`} className="hover:bg-muted/40">
            <td className="px-3 py-1.5"><button type="button" className="block text-left font-semibold wrap-anywhere hover:underline" onClick={() => open(index)}>{rule.from}</button>
              <span className="block text-xs text-muted-foreground">{rule.enabled === false ? t("Vypnuto", "Disabled") : t("Aktivní", "Enabled")}</span></td>
            <td className="px-3 py-1.5 wrap-anywhere"><code>{rule.to}</code><span className="block text-xs text-muted-foreground sm:hidden">{rule.status} · {rule.mode === "javascript" ? "JS" : "HTTP"}</span></td>
            <td className="hidden px-3 sm:table-cell">{rule.status} · {rule.mode === "javascript" ? "JS" : "HTTP"}</td>
          </tr>)}</tbody>
        </table>
        {snapshot.contentObject.length === 0 && <p className="p-5 text-sm text-muted-foreground">{t("Zatím žádná pravidla.", "No rules yet.")}</p>}
      </div>
      <div className="cms-table-footer text-muted-foreground">{t(`Pravidla: ${snapshot.contentObject.length}`, `Rules: ${snapshot.contentObject.length}`)}</div>
    </div>}
    {confirmation}
  </section>;
}
