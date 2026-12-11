"use client";

import { useState, type ReactNode } from "react";
import useSWR from "swr";
import { Settings2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useConfig } from "@/contexts/config-context";
import { useLanguage } from "@/contexts/language-context";
import { requireApiSuccess } from "@/lib/api-client";
import { getSchemaByName } from "@/lib/schema";
import { useUnsavedNavigation } from "@/components/unsaved-navigation";

type Settings = Record<string, unknown>;
type Snapshot = { sha: string; contentObject: Settings };

function useSettingGroup(name: string) {
  const { config } = useConfig();
  const { t } = useLanguage();
  const schema = getSchemaByName(config?.object, name);
  const base = config && schema?.type === "file" && schema.format === "json" && !schema.list
    ? `/api/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}` : null;
  const endpoint = base ? `${base}/entries/${encodeURIComponent(schema.path)}?name=${encodeURIComponent(name)}` : null;
  const { data: snapshot, error, mutate } = useSWR(endpoint, async (url: string) => {
    const response = await fetch(url);
    return (await requireApiSuccess<{ status: "success"; data: Snapshot }>(response, t("Nastavení se nepodařilo načíst.", "Could not load settings."))).data;
  }, { revalidateOnFocus: false, revalidateOnReconnect: false });
  const [draft, setDraft] = useState<{ sha: string; values: Settings } | null>(null);
  const [problem, setProblem] = useState("");
  return {
    available: Boolean(base), snapshot, error, problem, dirty: Boolean(draft), reload: () => void mutate(),
    values: draft?.values ?? snapshot?.contentObject ?? {},
    change(key: string, value: unknown) {
      if (!snapshot) return;
      setProblem("");
      setDraft(old => ({ sha: old?.sha ?? snapshot.sha, values: { ...(old?.values ?? snapshot.contentObject), [key]: value } }));
    },
    async save() {
      if (!draft || !base) return false;
      setProblem("");
      try {
        const response = await fetch(`${base}/files/${encodeURIComponent(schema.path)}`, {
          method: "POST", headers: { "content-type": "application/json" },
          body: JSON.stringify({ type: "content", name, sha: draft.sha, content: draft.values, onConflict: "error" }),
        });
        const result = await requireApiSuccess<{ status: "success"; data: { sha?: string } }>(response, t("Nastavení se nepodařilo uložit.", "Could not save settings."));
        await mutate({ sha: result.data.sha ?? draft.sha, contentObject: draft.values }, { revalidate: false });
        setDraft(null);
        return true;
      } catch (error) {
        setProblem(error instanceof Error ? error.message : String(error));
        return false;
      }
    },
  };
}

function SettingGroup({ state, title, children }: {
  state: ReturnType<typeof useSettingGroup>;
  title: string;
  children: (values: Settings, change: (key: string, value: unknown) => void) => ReactNode;
}) {
  const { t } = useLanguage();
  if (!state.available) return null;

  return <div className="cms-well"><section className="cms-panel p-4 sm:p-5">
    <h2 className="mb-4 text-base font-semibold">{title}</h2>
    {!state.snapshot ? <p role={state.error ? "alert" : "status"} className="text-sm text-muted-foreground">
      {state.error ? t("Nastavení se nepodařilo načíst.", "Could not load settings.") : t("Načítání…", "Loading…")}
      {state.error && <Button type="button" variant="link" onClick={state.reload}>{t("Zkusit znovu", "Try again")}</Button>}
    </p> : <div className="space-y-4">{children(state.values, state.change)}</div>}
    {state.problem && <p role="alert" className="mt-3 text-sm text-destructive">{state.problem}</p>}
  </section></div>;
}

const str = (v: unknown) => typeof v === "string" ? v : "";
const list = (v: unknown) => Array.isArray(v) ? v : [];
function exampleTitleSuffix(values: Settings, defaultName: string) {
  if (values.brand === false) return "";
  const suffix = str(values.suffix).trim() || defaultName;
  return /^[|\-–·:]/.test(suffix) ? ` ${suffix}` : ` | ${suffix}`;
}

export function WebsiteSettings() {
  const { t } = useLanguage();
  const firm = useSettingGroup("nastaveni-firma");
  const brand = useSettingGroup("nastaveni-web");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState("");
  const dirty = firm.dirty || brand.dirty;
  const { confirmation } = useUnsavedNavigation(dirty);
  const firmTitle = t("Údaje o firmě", "Company details");
  const brandTitle = t("Výchozí titulky", "Default page titles");
  const fields = [
    ["company", t("Název firmy", "Company name")], ["ico", t("IČO", "Company number")], ["dic", t("DIČ", "Tax number")],
    ["address", t("Adresa", "Address")], ["phone", t("Telefon", "Phone")], ["email", t("E-mail", "Email")],
    ["registry", t("Zápis v rejstříku", "Company register")],
  ];
  return <form className="space-y-4" onSubmit={async event => {
    event.preventDefault();
    if (!dirty || busy) return;
    setBusy(true); setSaved("");
    try {
      const completed = [];
      if (firm.dirty && await firm.save()) completed.push(firmTitle);
      if (brand.dirty && await brand.save()) completed.push(brandTitle);
      if (completed.length) setSaved(completed.join(", "));
    } finally { setBusy(false); }
  }}>
    <div className="cms-title-row">
      <h1 className="cms-page-heading"><Settings2 aria-hidden />{t("Nastavení webu", "Website settings")}</h1>
      {(firm.available || brand.available) && <Button type="submit" disabled={!dirty || busy}>{busy ? t("Ukládá se…", "Saving…") : t("Uložit změny", "Save changes")}</Button>}
    </div>
    {saved && <p role="status" className="text-sm text-muted-foreground">{t(`Uloženo · ${saved}`, `Saved · ${saved}`)}</p>}
    <fieldset disabled={busy} onChange={() => setSaved("")} className="min-w-0 space-y-4">
    <SettingGroup state={firm} title={firmTitle}>
      {(values, change) => <>
        <div className="grid gap-3 sm:grid-cols-2">{fields.map(([key, label]) => <label key={key} className="grid gap-1 text-sm font-medium">
          {label}<Input value={str(values[key])} onChange={event => change(key, event.target.value)} />
        </label>)}</div>
        <label className="grid gap-1 text-sm font-medium">{t("Otevírací doba", "Opening hours")}
          <Textarea rows={2} value={list(values.hours).join("\n")} onChange={event => change("hours", event.target.value.split("\n"))} />
        </label>
        <fieldset className="min-w-0 space-y-2 border-t pt-3">
          <legend className="pr-2 text-sm font-medium">{t("Sociální sítě", "Social profiles")}</legend>
          {list(values.social).map((profile, index, profiles) => <div key={index} className="grid gap-2 sm:grid-cols-[1fr_2fr_auto]">
            <Input aria-label={t("Síť", "Network")} value={str(profile?.name)} onChange={event => change("social", profiles.map((current, i) => i === index ? { ...current, name: event.target.value } : current))} />
            <Input aria-label={t("Odkaz", "Link")} value={str(profile?.url)} onChange={event => change("social", profiles.map((current, i) => i === index ? { ...current, url: event.target.value } : current))} />
            <Button type="button" size="sm" variant="outline" onClick={() => change("social", profiles.filter((_, i) => i !== index))}>{t("Odebrat", "Remove")}</Button>
          </div>)}
          <Button type="button" size="sm" variant="outline" onClick={() => change("social", [...list(values.social), { name: "", url: "" }])}>{t("Přidat síť", "Add profile")}</Button>
        </fieldset>
      </>}
    </SettingGroup>
    <SettingGroup state={brand} title={brandTitle}>
      {(values, change) => <>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={values.brand !== false} onChange={event => change("brand", event.target.checked)} />
          {t("Přidávat značku k výchozímu titulku", "Append the brand to the default title")}
        </label>
        <label className="grid gap-1 text-sm font-medium">{t("Text za titulkem", "Title suffix")}
          <Input value={str(values.suffix)} maxLength={60} onChange={event => change("suffix", event.target.value)} />
        </label>
        <p className="text-sm text-muted-foreground">{t("Vlastní SEO titulek stránky má přednost.", "A page’s own SEO title takes precedence.")}</p>
        <div className="space-y-1 rounded-lg bg-muted px-3 py-2 text-sm">
          <p className="text-xs text-muted-foreground">{t("Příklad výsledného titulku", "Resulting title example")}</p>
          <output>{t("Kontakt", "Contact")}{exampleTitleSuffix(values, t("název webu", "website name"))}</output>
        </div>
      </>}
    </SettingGroup>
    </fieldset>
    {confirmation}
  </form>;
}
