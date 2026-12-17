"use client";

import { UiText } from "@/components/ui-text";
import { useUi } from "@/components/use-ui";
import { useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLanguage } from "@/contexts/language-context";
import useSWR from "swr";
import { ArrowUpRight, MessageSquare } from "lucide-react";
import { internalProjectPath, publicProjectPath } from "@/lib/project-url";
import { RepoSidebar } from "@/components/repo/repo-sidebar";
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { useConfig } from "@/contexts/config-context";
import { useRepo } from "@/contexts/repo-context";
import { projectName } from "@/lib/project-name";
import { trackVisit } from "@/lib/tracker";
import {
  RepoHeaderProvider,
  useRepoHeaderState,
} from "@/components/repo/repo-header-context";
import { BotChat } from "@/components/webs/bot-chat";
import { CreateContent } from "@/components/webs/create-content";
import { Button } from "@/components/ui/button";
import { getSchemaByName } from "@/lib/schema";
import { openAnnotations, staticPageUrl, websiteUrl, type SiteNavigation } from "@/lib/webs/site-navigation";
import { isVisualPage, visualPagePath } from "@/lib/webs/visual-page";
import { cn } from "@/lib/utils";

async function loadNavigation(endpoint: string): Promise<SiteNavigation> {
  const response = await fetch(endpoint, { method: "POST", cache: "no-store" });
  if (!response.ok) throw new Error("Website navigation unavailable");
  const data = await response.json();
  if (!websiteUrl(data?.url) || typeof data?.defaultLocale !== "string" || !Array.isArray(data?.routes)) {
    throw new Error("Invalid website navigation");
  }
  return data;
}

function RepoHeader({ editorial, contentWorkspace, fixedPageUrl }: {
  editorial: boolean;
  contentWorkspace: boolean;
  fixedPageUrl: string | null;
}) {
  const ui = useUi();
  const { header, pageUrl, ownsActions } = useRepoHeaderState();
  const page = websiteUrl(pageUrl ?? fixedPageUrl);
  const hasHeaderContent =
    header !== null &&
    header !== undefined &&
    header !== false &&
    header !== "";

  return (
    <header className={cn(
      "sticky top-0 z-30 flex min-h-14 shrink-0 items-center border-b bg-background px-3 md:px-6",
      !hasHeaderContent && !contentWorkspace && "md:hidden",
      editorial && "min-h-16 py-2.5",
    )}>
      <SidebarTrigger className="mr-2 shrink-0 md:hidden" />
      {hasHeaderContent && <div className="min-w-0 flex-1 self-center">{header}</div>}
      {contentWorkspace && !ownsActions && <div className="ml-auto flex shrink-0 items-center gap-1 pl-2">
        {page && <>
          <Button asChild size="sm" variant="ghost" className="max-lg:size-8 max-lg:p-0">
            <a href={page.href} target="_blank" rel="noreferrer" aria-label={ui("View page")} title={ui("View page")}>
              <ArrowUpRight aria-hidden="true" /><span className="hidden lg:inline"><UiText text="View page" /></span>
            </a>
          </Button>
          <Button type="button" size="sm" variant="ghost" className="max-lg:size-8 max-lg:p-0" onClick={() => openAnnotations(page.pathname)}
            aria-label={ui("Annotations")} title={ui("Annotations")}>
            <MessageSquare aria-hidden="true" /><span className="hidden lg:inline"><UiText text="Annotations" /></span>
          </Button>
        </>}
        <CreateContent />
      </div>}
    </header>
  );
}

export function RepoLayout({ children, visualPageEditor = false }: { children: React.ReactNode; visualPageEditor?: boolean }) {
  const ui = useUi();
  const { t } = useLanguage();
  const { config } = useConfig();
  const { owner, repo } = useRepo();
  const pathname = internalProjectPath(usePathname());
  const contentWorkspace = config?.repo.toLowerCase().startsWith("webs-obsah-") === true
    && config.branch === "main";
  const base = config ? `/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}` : "";
  const { data: navigation } = useSWR(contentWorkspace ? `/api${base}/webs-overview?view=navigation` : null, loadNavigation, { revalidateOnFocus: false });
  const file = pathname.match(/\/file\/([a-z0-9_-]+)\/?$/i)?.[1];
  const schema = file ? getSchemaByName(config?.object, file) : null;
  const isBlocks = contentWorkspace && file && ["opakovatelne-bloky", "bannery-clanku"].includes(file);
  const blockTabs = isBlocks ? [
    { name:"opakovatelne-bloky", label:t("Sdílené bloky", "Shared blocks") },
    { name:"bannery-clanku", label:t("Bannery v článcích", "Article banners") },
  ].filter(item => getSchemaByName(config?.object, item.name)?.type === "file") : [];
  const fixedPageUrl = staticPageUrl(navigation, schema?.type === "file" ? schema.path : undefined);
  const pilot = visualPageEditor && config && isVisualPage(config.owner, config.repo, config.branch, visualPagePath)
    ? config.object.content?.find((item: { type: string; path?: string }) => item.type === "file" && item.path === visualPagePath)
    : undefined;
  const visualEditorUrl = pilot ? publicProjectPath(`${base}/file/${encodeURIComponent(pilot.name)}`) : null;
  const editorial = contentWorkspace && /\/collection\/(?:blog|redakcni-stranky)-[a-z]{2}(?:-[a-z]{2})?(?:\/|$)/.test(pathname);
  const review = config?.repo.startsWith("webs-obsah-")
    ? ["kontrola-importu", "kontrola-presmerovani"].find((name) => {
        const path = `/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}/collection/${name}`;
        return pathname === path || pathname.startsWith(path + "/");
      })
    : undefined;

  useEffect(() => {
    if (config?.owner && config?.repo && config?.branch) {
      trackVisit(owner, repo, config.branch, projectName(repo, config.object));
    }
  }, [config, owner, repo]);

  return (
    <SidebarProvider data-editorial={editorial || undefined}>
      <RepoHeaderProvider>
        <RepoSidebar editorial={contentWorkspace} siteUrl={websiteUrl(navigation?.url)?.href} visualEditorUrl={visualEditorUrl} />
        <SidebarInset className="min-h-screen">
          <RepoHeader editorial={editorial} contentWorkspace={contentWorkspace} fixedPageUrl={fixedPageUrl} />
          <div className={cn("min-w-0 flex-1 p-4 md:p-6", editorial && "bg-[var(--editorial-work)] px-3 sm:px-6")}>
            {blockTabs.length > 1 && <nav aria-label={t("Opakovatelné bloky", "Reusable blocks")} className="mx-auto mb-5 flex max-w-screen-md gap-4 border-b text-sm">
              {blockTabs.map(item => <Link key={item.name} href={publicProjectPath(`${base}/file/${item.name}`)}
                aria-current={file === item.name ? "page" : undefined}
                className={cn("border-b px-1 pb-2", file === item.name ? "border-foreground font-medium" : "border-transparent text-muted-foreground")}>{item.label}</Link>)}
            </nav>}
            {review && config && (
              <div className="mb-4 flex flex-wrap items-center gap-2 rounded-lg border bg-muted/40 px-4 py-3 text-sm">
                <Link className="font-medium underline underline-offset-4" href={publicProjectPath(`/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}/transfer`) + (review === "kontrola-presmerovani" ? "?tab=redirects" : "?tab=content")}><UiText text={"← Export a import"}/></Link>
                <span className="text-muted-foreground">/ {review === "kontrola-presmerovani" ? ui("Kontrola přesměrování") : ui("Kontrola importu")}</span>
              </div>
            )}
            {children}
          </div>
          <BotChat inline={editorial} />
        </SidebarInset>
      </RepoHeaderProvider>
    </SidebarProvider>
  );
}
