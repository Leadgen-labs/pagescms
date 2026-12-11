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
import { CmsChrome } from "@/components/cms-chrome";
import { WebsiteSwitcher } from "@/components/webs/website-switcher";
import { templatePageLocale } from "@/lib/webs/content-language";

async function loadNavigation(endpoint: string): Promise<SiteNavigation> {
  const response = await fetch(endpoint, { method: "POST", cache: "no-store" });
  if (!response.ok) throw new Error("Website navigation unavailable");
  const data = await response.json();
  if (!websiteUrl(data?.url) || typeof data?.defaultLocale !== "string" || !Array.isArray(data?.routes)) {
    throw new Error("Invalid website navigation");
  }
  return data;
}

function RepoHeader({ editorial, contentWorkspace, fixedPageUrl, templatePage }: {
  editorial: boolean;
  contentWorkspace: boolean;
  fixedPageUrl: string | null;
  templatePage: boolean;
}) {
  const ui = useUi();
  const { header, pageUrl, ownsActions } = useRepoHeaderState();
  const page = websiteUrl(pageUrl ?? fixedPageUrl);
  const hasHeaderContent =
    header !== null &&
    header !== undefined &&
    header !== false &&
    header !== "";
  if (!hasHeaderContent && !page) return null;

  return (
    <header data-template-editor={templatePage || undefined} className={cn(
      "cms-context-bar sticky z-30 mb-3 flex min-h-9 shrink-0 items-center bg-background",
      !hasHeaderContent && !contentWorkspace && "md:hidden",
      editorial && "pb-1",
      templatePage && "flex-wrap gap-2",
    )}>
      {hasHeaderContent && <div data-cms-context-content className="min-w-0 flex-1 self-center">{header}</div>}
      {contentWorkspace && !ownsActions && <div className="ml-auto flex shrink-0 items-center gap-1 pl-2">
        {page && <Button asChild size="sm" variant="ghost" className="max-lg:size-8 max-lg:p-0">
            <a href={page.href} target="_blank" rel="noreferrer" aria-label={ui("View page")} title={ui("View page")}>
              <ArrowUpRight aria-hidden="true" /><span className="hidden lg:inline"><UiText text="View page" /></span>
            </a>
          </Button>}
        {(templatePage ? hasHeaderContent : page) && <Button type="button" size="sm" variant={templatePage ? "outline" : "ghost"} onClick={() => openAnnotations(page?.pathname)}
            aria-label={ui("Annotations")} title={ui("Annotations")}>
            <MessageSquare aria-hidden="true" /><UiText text="Annotations" />
          </Button>
        }
        {!templatePage && <CreateContent />}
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
    ? getSchemaByName(config.object,"stranka-cs-index")
    : undefined;
  const visualEditorUrl = pilot?.type === "file" && pilot.path === visualPagePath ? publicProjectPath(`${base}/file/${encodeURIComponent(pilot.name)}`) : null;
  const templatePage = Boolean(contentWorkspace && file && schema?.type === "file" && templatePageLocale(file));
  const editorial = contentWorkspace && (templatePage || /\/collection\/(?:blog|redakcni-stranky)-[a-z]{2}(?:-[a-z]{2})?(?:\/|$)/.test(pathname) || /\/pages\/[a-z]{2}(?:-[a-z]{2})?$/.test(pathname));
  const route = pathname.slice(base.length + 1);
  const crumb = route.startsWith("collection/blog-") ? t("Články", "Articles")
    : route.startsWith("collection/redakcni-stranky-") || templatePage || route.startsWith("pages/") ? t("Stránky", "Pages")
    : route.startsWith("collection/kategorie-") ? t("Kategorie", "Categories")
    : route.startsWith("media/") ? t("Média", "Media")
    : route.startsWith("submissions/settings") ? t("Nastavení poptávek", "Enquiry settings")
    : route.startsWith("submissions") ? t("Poptávky", "Enquiries")
    : route.startsWith("stav-webu") ? t("Stav webu", "Website status")
    : route.startsWith("nastaveni-webu") ? t("Nastavení webu", "Website settings")
    : route.startsWith("transfer") ? t("Export a import", "Export and import")
    : route === "prehled" || !route ? t("Přehled webu", "Website overview") : schema?.label;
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
    <SidebarProvider className="cms-project" data-editorial={editorial || undefined} style={{ "--sidebar-width": "12rem" } as React.CSSProperties}>
      <RepoHeaderProvider>
        <CmsChrome menu={<SidebarTrigger className="cms-chrome-control shrink-0" />}
          context={contentWorkspace ? <WebsiteSwitcher compact /> : <span className="truncate">{projectName(repo, config?.object)}</span>}
          section={crumb} />
        <div className="cms-shell-body">
        <RepoSidebar editorial={contentWorkspace} siteUrl={websiteUrl(navigation?.url)?.href} visualEditorUrl={visualEditorUrl} />
        <SidebarInset className="cms-workspace">
          <div className="cms-page min-w-0 flex-1">
            <RepoHeader editorial={editorial} contentWorkspace={contentWorkspace} fixedPageUrl={fixedPageUrl} templatePage={templatePage} />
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
        </div>
      </RepoHeaderProvider>
    </SidebarProvider>
  );
}
