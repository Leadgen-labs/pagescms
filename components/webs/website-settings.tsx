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

type Settings = Record<string, unknown>;
type Snapshot = { sha: string; contentObject: Settings };

function SettingGroup({ name, title, children }: {
  name: string;
  title: string;
  children: (values: Settings, change: (key: string, value: unknown) => void) => ReactNode;
}) {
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
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [saved, setSaved] = useState(false);
  if (!base) return null;

  return <div className="cms-well"><section className="cms-panel p-4 sm:p-5">
    <h2 className="mb-4 text-base font-semibold">{title}</h2>
    {!snapshot ? <p role={error ? "alert" : "status"} className="text-sm text-muted-foreground">
      {error ? t("Nastavení se nepodařilo načíst.", "Could not load settings.") : t("Načítání…", "Loading…")}
      {error && <Button variant="link" onClick={() => void mutate()}>{t("Zkusit znovu", "Try again")}</Button>}
    </p> : <form className="space-y-4" onSubmit={async event => {
      event.preventDefault();
      if (!draft || busy) return;
      setBusy(true); setProblem("");
      try {
        const response = await fetch(`${base}/files/${encodeURIComponent(schema.path)}`, {
          method: "POST", headers: { "content-type": "application/json" },
          body: JSON.stringify({ type: "content", name, sha: draft.sha, content: draft.values, onConflict: "error" }),
        });
        const result = await requireApiSuccess<{ status: "success"; data: { sha?: string } }>(response, t("Nastavení se nepodařilo uložit.", "Could not save settings."));
        await mutate({ sha: result.data.sha ?? draft.sha, contentObject: draft.values }, { revalidate: false });
        setDraft(null); setSaved(true);
      } catch (error) { setProblem(error instanceof Error ? error.message : String(error)); }
      finally { setBusy(false); }
    }}>
      <fieldset disabled={busy} className="space-y-4">
        {children(draft?.values ?? snapshot.contentObject, (key, value) => {
          setSaved(false);
          setDraft(old => ({ sha: old?.sha ?? snapshot.sha, values: { ...(old?.values ?? snapshot.contentObject), [key]: value } }));
        })}
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="sm" disabled={!draft || busy}>{busy ? t("Ukládá se…", "Saving…") : t("Uložit", "Save")}</Button>
        {saved && <span role="status" className="text-sm text-muted-foreground">{t("Uloženo", "Saved")}</span>}
        {problem && <span role="alert" className="text-sm text-destructive">{problem}</span>}
      </div>
    </form>}
  </section></div>;
}

const str = (v: unknown) => typeof v === "string" ? v : "";
const list = (v: unknown) => Array.isArray(v) ? v : [];

export function WebsiteSettings() {
  const { t } = useLanguage();
  const fields = [
    ["company", t("Název firmy", "Company name")], ["ico", t("IČO", "Company number")], ["dic", t("DIČ", "Tax number")],
    ["address", t("Adresa", "Address")], ["phone", t("Telefon", "Phone")], ["email", t("E-mail", "Email")],
    ["registry", t("Zápis v rejstříku", "Company register")],
  ];
  return <div className="space-y-4">
    <h1 className="cms-page-heading"><Settings2 aria-hidden />{t("Nastavení webu", "Website settings")}</h1>
    <SettingGroup name="nastaveni-firma" title={t("Údaje o firmě", "Company details")}>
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
    <SettingGroup name="nastaveni-web" title={t("Výchozí titulky", "Default page titles")}>
      {(values, change) => <>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={values.brand !== false} onChange={event => change("brand", event.target.checked)} />
          {t("Přidávat značku k výchozímu titulku", "Append the brand to the default title")}
        </label>
        <label className="grid gap-1 text-sm font-medium">{t("Text za titulkem", "Title suffix")}
          <Input value={str(values.suffix)} maxLength={60} onChange={event => change("suffix", event.target.value)} />
        </label>
        <p className="text-sm text-muted-foreground">{t("Vlastní SEO titulek stránky má přednost.", "A page’s own SEO title takes precedence.")}</p>
      </>}
    </SettingGroup>
  </div>;
}
