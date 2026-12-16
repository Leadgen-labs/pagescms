"use client";

import { redirect } from "next/navigation";
import { publicProjectPath } from "@/lib/project-url";
import { use, useMemo } from "react";
import { useConfig } from "@/contexts/config-context";
import { Entry } from "@/components/entry/entry";
import { DocumentTitle, formatRepoBranchTitle } from "@/components/document-title";
import { getSchemaByName } from "@/lib/schema";
import { ReusableBlockEditor } from "@/components/webs/reusable-block-editor";
import { ManagedSiteEditor } from "@/components/webs/managed-site-editor";
import { RedirectEditor } from "@/components/webs/redirect-editor";
import type { Field } from "@/types/field";
import { templatePageLocale } from "@/lib/webs/content-language";

export default function Page({
  params
}: {
  params: Promise<{
    owner: string;
    repo: string;
    branch: string;
    name: string;
  }>
}) {
  const resolvedParams = use(params);
  const { config } = useConfig();
  if (!config) throw new Error(`Configuration not found.`);
  
  const schema = useMemo(() => getSchemaByName(config?.object, decodeURIComponent(resolvedParams.name)), [config, resolvedParams.name]);
  if (!schema) throw new Error(`Schema not found for ${decodeURIComponent(resolvedParams.name)}.`);
  if (config.repo.startsWith("webs-obsah-") && schema.name === "nastaveni-stranky" && schema.list && schema.format === "json") {
    redirect(publicProjectPath(`/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}/nastaveni-webu`) + "#seo");
  }
  const templateLocale = config.repo.toLowerCase().startsWith("webs-obsah-") && config.branch === "main" && schema.type === "file"
    ? templatePageLocale(schema.name)
    : undefined;
  
  return (
    <>
      <DocumentTitle
        title={formatRepoBranchTitle(schema.label || schema.name, config.owner, config.repo, config.branch)}
      />
      {config.repo.startsWith("webs-obsah-") && ["navigace-webu","kontakt-pole"].includes(schema.name) && schema.list && schema.format === "json"
        ? <ManagedSiteEditor key={schema.name} name={schema.name} path={schema.path} />
        : config.repo.startsWith("webs-obsah-") && schema.name === "presmerovani" && schema.list && schema.format === "json"
        ? <RedirectEditor key={schema.name} name={schema.name} path={schema.path} />
        : config.repo.startsWith("webs-obsah-") && ["opakovatelne-bloky", "bannery-clanku"].includes(schema.name) && schema.list && schema.format === "json"
        ? <ReusableBlockEditor key={schema.name} name={schema.name} path={schema.path} textField={schema.fields?.find((field: Field) => field.name === "text")} />
        : <Entry key={schema.name} name={schema.name} path={schema.path} title={schema.label || schema.name} templateLocale={templateLocale}/>}
    </>
  );
}
