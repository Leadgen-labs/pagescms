"use client";

import { useLanguage } from "@/contexts/language-context";
import { translateUiText } from "@/lib/ui-translations";
import { useEffect } from "react";
import { useOptionalConfig } from "@/contexts/config-context";
import { formatDocumentTitle } from "@/lib/document-title";
import { projectName } from "@/lib/project-name";

export const formatRepoBranchTitle = (
  title: string,
  owner: string,
  repo: string,
  branch?: string,
) => {
  const repoRef = `${owner}/${repo}${branch ? `@${branch}` : ""}`;
  return `${title} | ${repoRef}`;
};

export function DocumentTitle({
  title,
}: {
  title?: string | null;
}) {
  const { language } = useLanguage();
  const config = useOptionalConfig()?.config;
  const displayTitle = config?.repo.startsWith("webs-obsah-")
    ? projectName(config.repo, config.object)
    : title?.split(" | ").map(part => translateUiText(part, language)).join(" | ");
  useEffect(() => {
    document.title = formatDocumentTitle(displayTitle);
  }, [displayTitle]);

  return null;
}
