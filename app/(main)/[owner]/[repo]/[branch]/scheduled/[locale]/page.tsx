"use client";

import { use } from "react";
import { CalendarClock } from "lucide-react";
import { Collection } from "@/components/collection/collection";
import { DocumentTitle, formatRepoBranchTitle } from "@/components/document-title";
import { useConfig } from "@/contexts/config-context";
import { useLanguage } from "@/contexts/language-context";
import { scheduledCollections } from "@/lib/webs/content-language";

export default function ScheduledPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = use(params);
  const { config } = useConfig();
  const { t } = useLanguage();
  if (!config || !config.repo.toLowerCase().startsWith("webs-obsah-") || config.branch !== "main") {
    return <p>{t("Přehled plánovaného obsahu tu není dostupný.", "The scheduled content overview is unavailable here.")}</p>;
  }
  const collections = scheduledCollections(config.object.navigation?.content ?? config.object.content ?? [], locale);
  const title = t("Plánované", "Scheduled");
  return (
    <div className="space-y-8">
      <DocumentTitle title={formatRepoBranchTitle(title, config.owner, config.repo, config.branch)} />
      <h1 className="cms-page-heading"><CalendarClock aria-hidden />{title}</h1>
      {collections.length
        ? collections.map(name => <Collection key={name} name={name} scheduledOnly />)
        : <p className="text-muted-foreground">{t("V tomto jazyce nejsou žádné plánované články ani stránky.", "No articles or pages are scheduled in this language.")}</p>}
    </div>
  );
}
