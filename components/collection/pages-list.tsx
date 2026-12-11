"use client";

import { DocumentTitle, formatRepoBranchTitle } from "@/components/document-title";
import { useConfig } from "@/contexts/config-context";
import { useLanguage } from "@/contexts/language-context";
import { publicProjectPath } from "@/lib/project-url";
import { pagesForLocale, type LocalizedNode } from "@/lib/webs/content-language";
import type { Config } from "@/types/config";
import { ArticleList } from "./article-list";
import type { ArticleCollectionEntry } from "./article-list-model";
import { Collection } from "./collection";

function pageSources(config: Config, locale: string) {
  const content = (config.object.content ?? []) as (LocalizedNode & { path?: string })[];
  const { editorial, templates } = pagesForLocale(config.object.navigation?.content ?? content, locale);
  const base = `/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}`;
  const entries = templates.flatMap(node => {
    const schema = content.find(item => item.name === node.name && item.type === "file");
    if (!schema?.path) return [];
    return [{
      type: "file",
      name: schema.name,
      path: schema.path,
      fields: { title: schema.label || schema.name },
      templateHref: publicProjectPath(`${base}/file/${encodeURIComponent(schema.name)}`),
    }] satisfies ArticleCollectionEntry[];
  });
  return { entries, editorial };
}

export function PagesList({ locale }: { locale: string }) {
  const { config } = useConfig();
  const { t } = useLanguage();
  if (!config || !config.repo.toLowerCase().startsWith("webs-obsah-") || config.branch !== "main") {
    return <p>{t("Seznam stránek tu není dostupný.", "The page list is unavailable here.")}</p>;
  }
  const { entries, editorial } = pageSources(config, locale);
  return <>
    <DocumentTitle title={formatRepoBranchTitle(t("Stránky", "Pages"), config.owner, config.repo, config.branch)} />
    {editorial
      ? <Collection key={editorial.name} name={editorial.name} templates={entries} />
      : <ArticleList key={locale} name={`redakcni-stranky-${locale}`} entries={entries} />}
  </>;
}
