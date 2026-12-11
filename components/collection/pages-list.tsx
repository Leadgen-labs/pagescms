"use client";

import { DocumentTitle, formatRepoBranchTitle } from "@/components/document-title";
import { useConfig } from "@/contexts/config-context";
import { useLanguage } from "@/contexts/language-context";
import { publicProjectPath } from "@/lib/project-url";
import { useSiteNavigation } from "@/hooks/use-site-navigation";
import { pagesForLocale, type LocalizedNode } from "@/lib/webs/content-language";
import { staticPageUrl, type SiteNavigation } from "@/lib/webs/site-navigation";
import type { Config } from "@/types/config";
import { ArticleList } from "./article-list";
import type { ArticleCollectionEntry } from "./article-list-model";
import { Collection } from "./collection";
import Link from "next/link";

function pageSources(config: Config, locale: string, navigation?: SiteNavigation) {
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
      templateAddress: URL.parse(staticPageUrl(navigation, schema.path, config.repo) ?? "")?.pathname,
    }] satisfies ArticleCollectionEntry[];
  });
  return { entries, editorial };
}

export function PagesList({ locale }: { locale: string }) {
  const { config } = useConfig();
  const { t } = useLanguage();
  const available = config?.repo.toLowerCase().startsWith("webs-obsah-") && config.branch === "main";
  const { data: navigation, isLoading } = useSiteNavigation(config && available ? `/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}` : null);
  if (!config || !available) {
    return <p>{t("Seznam stránek tu není dostupný.", "The page list is unavailable here.")}</p>;
  }
  const { entries, editorial } = pageSources(config, locale, navigation);
  const publicPages = entries.filter(entry => entry.templateAddress);
  const sourceFiles = entries.filter(entry => !entry.templateAddress);
  return <>
    <DocumentTitle title={formatRepoBranchTitle(t("Stránky", "Pages"), config.owner, config.repo, config.branch)} />
    {editorial
      ? <Collection key={editorial.name} name={editorial.name} templates={publicPages} defaultPageLocale={navigation?.defaultLocale} />
      : <ArticleList key={locale} name={`redakcni-stranky-${locale}`} entries={publicPages} loading={isLoading} />}
    {!isLoading && sourceFiles.length > 0 && <details className="cms-editor-disclosure mt-4 rounded-lg border px-3">
      <summary>{t("Podklady webu", "Website source content")}</summary>
      <ul className="space-y-2 py-2">{sourceFiles.map(entry => <li key={entry.name}>
        <Link className="text-sm hover:underline" href={entry.templateHref}>{entry.fields.title}</Link>
      </li>)}</ul>
    </details>}
  </>;
}
