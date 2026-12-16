"use client";

import { useId, useState } from "react";
import { FormProvider, useForm } from "react-hook-form";
import { useLanguage } from "@/contexts/language-context";
import { EditComponent as SeoTitle } from "@/fields/custom/seo-title/edit-component";
import { EditComponent as SeoDescription } from "@/fields/custom/seo-description/edit-component";
import { Button } from "@/components/ui/button";
import type { Field } from "@/types/field";
import { useSettingFile } from "./use-setting-file";

type PageSeo = { path: string; title: string; description: string };

export function usePageSeo(enabled = true) {
  return useSettingFile<PageSeo[]>("nastaveni-stranky", true, enabled);
}

type SeoState = ReturnType<typeof usePageSeo>;

function SeoInputs({ state, page }: { state: SeoState; page: PageSeo }) {
  const { t } = useLanguage();
  const id = useId();
  const form = useForm({ values: page });
  const field = (name: string) => state.schema.fields.find((item: Field) => item.name === name);
  function change(key: "title" | "description", value: string) {
    state.update(rows => rows.map(row => row.path === page.path ? { ...row, [key]: value } : row));
  }
  return <FormProvider {...form}>
    <div className="space-y-1">
      <label className="text-sm font-medium" htmlFor={id + "-title"}>{t("Titulek v Googlu", "Search title")}</label>
      <SeoTitle id={id + "-title"} name="title" field={field("title")} value={page.title}
        onChange={(event: React.ChangeEvent<HTMLInputElement>) => change("title", event.target.value)} />
    </div>
    <div className="space-y-1">
      <label className="text-sm font-medium" htmlFor={id + "-description"}>{t("Popis v Googlu", "Search description")}</label>
      <SeoDescription id={id + "-description"} name="description" field={field("description")} value={page.description}
        onChange={(event: React.ChangeEvent<HTMLTextAreaElement>) => change("description", event.target.value)} />
    </div>
    <p className="text-sm text-muted-foreground">{t("Prázdné pole použije výchozí text stránky.", "Leave a field empty to use the page default.")}</p>
  </FormProvider>;
}

export function PageSeoFields({ state, path, selectPage = false }: {
  state: SeoState; path?: string; selectPage?: boolean;
}) {
  const { t } = useLanguage();
  const [selected, setSelected] = useState("");
  if (!state.values) return state.error
    ? <p role="alert">{t("SEO se nepodařilo načíst.", "Could not load SEO settings.")}
        <Button type="button" variant="link" onClick={state.reload}>{t("Zkusit znovu", "Retry")}</Button></p>
    : <p role="status">{t("Načítání…", "Loading…")}</p>;
  const page = state.values.find(row => row.path === (path ?? selected)) ?? (selectPage ? state.values[0] : undefined);
  if (!page) return selectPage ? <p>{t("Web zatím nemá žádné stránky.", "No pages yet.")}</p> : null;
  return <>
    {selectPage && <label className="grid gap-1 text-sm font-medium">{t("Stránka", "Page")}
      <select className="h-10 w-full min-w-0 rounded-md border bg-background px-3" value={page.path}
        onChange={event => setSelected(event.target.value)}>
        {state.values.map(row => <option key={row.path} value={row.path}>{row.path}</option>)}
      </select>
    </label>}
    <SeoInputs key={page.path} page={page} state={state} />
    {state.problem && <p role="alert" className="text-sm text-destructive">{state.problem}</p>}
  </>;
}
