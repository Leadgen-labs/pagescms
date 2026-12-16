"use client";

import { useState } from "react";
import useSWR from "swr";
import { useConfig } from "@/contexts/config-context";
import { useLanguage } from "@/contexts/language-context";
import { requireApiSuccess } from "@/lib/api-client";
import { getSchemaByName } from "@/lib/schema";

type Snapshot<T> = { sha: string; contentObject: T };

export function useSettingFile<T>(name: string, list: boolean, enabled = true) {
  const { config } = useConfig();
  const { t } = useLanguage();
  const schema = getSchemaByName(config?.object, name);
  const base = enabled && config && schema?.type === "file" && schema.format === "json" && Boolean(schema.list) === list
    ? `/api/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}` : null;
  const endpoint = base ? `${base}/entries/${encodeURIComponent(schema.path)}?name=${encodeURIComponent(name)}` : null;
  const { data: snapshot, error, mutate } = useSWR(endpoint, async (url: string) => {
    const response = await fetch(url);
    const data = (await requireApiSuccess<{ status: "success"; data: Snapshot<T> }>(response, t("Nastavení se nepodařilo načíst.", "Could not load settings."))).data;
    if (!data.sha || !data.contentObject || Array.isArray(data.contentObject) !== list) {
      throw new Error(t("Nastavení nemá správný formát.", "Invalid settings format."));
    }
    return data;
  }, { revalidateOnFocus: false, revalidateOnReconnect: false });
  const [draft, setDraft] = useState<{ sha: string; values: T } | null>(null);
  const [problem, setProblem] = useState("");
  return {
    schema, available: Boolean(base), snapshot, error, problem, dirty: Boolean(draft), reload: () => void mutate(),
    values: draft?.values ?? snapshot?.contentObject,
    update(change: (values: T) => T) {
      if (!snapshot) return;
      setProblem("");
      setDraft(old => ({ sha: old?.sha ?? snapshot.sha, values: change(old?.values ?? snapshot.contentObject) }));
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
        setDraft(current => current === draft ? null : current && { ...current, sha: result.data.sha ?? current.sha });
        return true;
      } catch (error) {
        setProblem(error instanceof Error ? error.message : String(error));
        return false;
      }
    },
  };
}
