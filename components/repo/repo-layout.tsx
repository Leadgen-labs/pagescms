"use client";

import { UiText } from "@/components/ui-text";
import { useUi } from "@/components/use-ui";
import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLanguage } from "@/contexts/language-context";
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
import { trackVisit, trackWebsiteVisit } from "@/lib/tracker";
import { useUser } from "@/contexts/user-context";
import { CONTENT_REPO_PREFIX, isContentRepoName, isContentRepoOwner } from "@/lib/webs/content-repositories";
import {
  RepoHeaderProvider,
  useRepoHeaderState,
} from "@/components/repo/repo-header-context";
import { BotSuggestion } from "@/components/webs/bot-settings";
import { BotChat } from "@/components/webs/bot-chat";
import { CreateContent } from "@/components/webs/create-content";
import { Button } from "@/components/ui/button";
import { getSchemaByName } from "@/lib/schema";
import { openAnnotations, websiteUrl } from "@/lib/webs/site-navigation";
import { useSiteNavigation } from "@/hooks/use-site-navigation";
import { cn } from "@/lib/utils";
import { CmsChrome } from "@/components/cms-chrome";
import { WebsiteSwitcher } from "@/components/webs/website-switcher";
import { templatePageLocale } from "@/lib/webs/content-language";

function RepoHeader({ editorial, contentWorkspace, templatePage }: {
  editorial: boolean;
  contentWorkspace: boolean;
  templatePage: boolean;
}) {
  const ui = useUi();
  const { header, pageUrl, ownsActions } = useRepoHeaderState();
  const page = websiteUrl(pageUrl);
  const hasHeaderContent =
    header !== null &&
    header !== undefined &&
    header !== false &&
    header !== "";
  if (!hasHeaderContent && !page) return null;

  const websiteActions = <>
    {page && <Button asChild size="sm" variant={templatePage ? "outline" : "ghost"} className={templatePage ? undefined : "max-lg:size-8 max-lg:p-0"}>
      <a href={page.href} target="_blank" rel="noreferrer" aria-label={ui("View page")} title={ui("View page")}>
        <ArrowUpRight aria-hidden="true" /><span className={templatePage ? undefined : "hidden lg:inline"}><UiText text="View page" /></span>
      </a>
    </Button>}
    {(templatePage ? hasHeaderContent : page) && <Button type="button" size="sm" variant={templatePage ? "outline" : "ghost"} onClick={() => openAnnotations(page?.pathname)}
      aria-label={ui("Annotations")} title={ui("Annotations")}>
      <MessageSquare aria-hidden="true" /><UiText text="Annotations" />
    </Button>}
    {!templatePage && <CreateContent />}
  </>;

  return <>
    <header data-template-editor={templatePage || undefined} className={cn(
      "cms-context-bar sticky z-30 mb-3 flex min-h-9 shrink-0 items-center bg-background",
      !hasHeaderContent && !contentWorkspace && "md:hidden",
      editorial && "pb-1",
    )}>
      {hasHeaderContent && <div data-cms-context-content className="min-w-0 flex-1 self-center">{header}</div>}
      {contentWorkspace && !ownsActions && !templatePage && <div className="ml-auto flex shrink-0 items-center gap-1 pl-2">{websiteActions}</div>}
    </header>
  </>;

}

export function RepoLayout({ children }: { children: React.ReactNode }) {
  const ui = useUi();
  const { t } = useLanguage();
  const { config, role } = useConfig();
  const { owner, repo } = useRepo();
  const { user } = useUser();
  const adminId = user?.isAdmin ? user.id : null;
  const visitedWebsite = useRef<string | null>(null);
  const pathname = internalProjectPath(usePathname());
  const contentWorkspace = config?.repo.toLowerCase().startsWith("webs-obsah-") === true
    && config.branch === "main";
  const base = config ? `/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}` : "";
  const { data: navigation } = useSiteNavigation(contentWorkspace ? base : null);
  const file = pathname.match(/\/file\/([a-z0-9_-]+)\/?$/i)?.[1];
  const schema = file ? getSchemaByName(config?.object, file) : null;
  const templatePage = Boolean(contentWorkspace && file && schema?.type === "file" && templatePageLocale(file));
  const editorial = contentWorkspace && (templatePage || /\/collection\/(?:blog|redakcni-stranky)-[a-z]{2}(?:-[a-z]{2})?(?:\/|$)/.test(pathname) || /\/pages\/[a-z]{2}(?:-[a-z]{2})?$/.test(pathname));
  const route = pathname.slice(base.length + 1);
  const restricted = role && (config?.branch !== "main" || !(templatePage || /^(?:prehled|mcp-server|scheduled|pages\/[^/]+|media\/.*|collection\/(?:blog|redakcni-stranky|kategorie)-[a-z-]+(?:\/.*)?)?$/.test(route))
    || (role === "reader" && /\/new(?:\/|$)/.test(route)));
  const editing = editorial && (/\/(?:edit|new)(?:\/|$)/.test(route) || templatePage);
  const navigationSite = websiteUrl(navigation?.url);
  const crumb = route.startsWith("collection/blog-") ? t("Články", "Articles")
    : route.startsWith("collection/redakcni-stranky-") || templatePage || route.startsWith("pages/") ? t("Stránky", "Pages")
    : route.startsWith("collection/kategorie-") ? t("Kategorie", "Categories")
    : route.startsWith("media/") ? t("Média", "Media")
    : route.startsWith("submissions/settings") ? t("Nastavení poptávek", "Enquiry settings")
    : route.startsWith("submissions") ? t("Poptávky", "Enquiries")
    : route === "collaborators" ? t("Uživatelé a přístupy", "Users and access")
    : route.startsWith("mcp-server") ? "MCP server"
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

  useEffect(() => {
    if (!adminId || !config?.sha || restricted || !isContentRepoOwner(owner) || !isContentRepoName(repo)) return;
    const slug = repo.toLowerCase().slice(CONTENT_REPO_PREFIX.length);
    const visit = `${adminId}/${slug}`;
    if (visitedWebsite.current === visit) return;
    visitedWebsite.current = visit;
    trackWebsiteVisit(adminId, slug);
  }, [adminId, config?.sha, owner, repo, restricted]);

  return (
    <SidebarProvider className="cms-project" data-editorial={editorial || undefined} style={{ "--sidebar-width": "12rem" } as React.CSSProperties}>
      <RepoHeaderProvider>
        <CmsChrome menu={<SidebarTrigger menuIcon id="cms-navigation-toggle" className="cms-chrome-control shrink-0" />}
          context={contentWorkspace ? <WebsiteSwitcher compact /> : <span className="truncate">{projectName(repo, config?.object)}</span>}
          parentSection={editing ? crumb : undefined}
          section={editing ? (templatePage || route.startsWith("collection/redakcni-stranky-") ? t("Editor stránky", "Page editor") : t("Editor článku", "Article editor")) : crumb}
          accountTools={contentWorkspace && <>
            <Link href={publicProjectPath(base)}>{t("Přehled webu", "Website overview")}</Link>
            {navigationSite && <a href={navigationSite.href} target="_blank" rel="noreferrer">{t("Zobrazit web", "View website")}</a>}
            <button type="button" onClick={() => openAnnotations()}>{t("Anotace", "Annotations")}</button>
          </>} />
        <div className="cms-shell-body">
        <RepoSidebar editorial={contentWorkspace} />
        <SidebarInset className="cms-workspace">
          <div className="cms-page min-w-0 flex-1">
            <RepoHeader editorial={editorial} contentWorkspace={contentWorkspace} templatePage={templatePage} />
            {review && config && (
              <div className="mb-4 flex flex-wrap items-center gap-2 rounded-lg border bg-muted/40 px-4 py-3 text-sm">
                <Link className="font-medium underline underline-offset-4" href={publicProjectPath(`/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}/transfer`) + (review === "kontrola-presmerovani" ? "?tab=redirects" : "?tab=content")}><UiText text={"← Export a import"}/></Link>
                <span className="text-muted-foreground">/ {review === "kontrola-presmerovani" ? ui("Kontrola přesměrování") : ui("Kontrola importu")}</span>
              </div>
            )}
            {restricted ? <p className="p-5">{t("K této části webu nemáte přístup.", "You do not have access to this section.")}</p> : children}
          </div>
          {!role && <BotChat key={config?.repo} inline={contentWorkspace} />}
          {role === "editor" && <BotSuggestion key={config?.repo} />}
        </SidebarInset>
        </div>
      </RepoHeaderProvider>
    </SidebarProvider>
  );
}
