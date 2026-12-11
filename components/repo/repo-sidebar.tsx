"use client";

import { ui, useUi } from "@/components/use-ui";
import { UiText } from "@/components/ui-text";
import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useLanguage } from "@/contexts/language-context";
import { LanguageSwitcher } from "@/components/webs/language-switcher";
import { editorialLanguageMenu, editorialLocales, scheduledCollections, switchEditorialRoute } from "@/lib/webs/content-language";
import { useContentLanguage } from "@/contexts/use-content-language";
import Link from "next/link";
import { internalProjectPath, publicProjectPath } from "@/lib/project-url";
import { usePathname, useRouter } from "next/navigation";
import { useConfig } from "@/contexts/config-context";
import { useRepo } from "@/contexts/repo-context";
import { useUser } from "@/contexts/user-context";
import { projectName } from "@/lib/project-name";
import { hasGithubIdentity } from "@/lib/authz-shared";
import { isCacheEnabled, isConfigEnabled } from "@/lib/config";
import { getRootActions } from "@/lib/actions";
import { getSchemaByName } from "@/lib/schema";
import { resolveContentOperations } from "@/lib/operations";
import { getVisits } from "@/lib/tracker";
import { WebsiteSwitcher } from "@/components/webs/website-switcher";
import { RepoActionButtons } from "@/components/repo/repo-action-buttons";
import { RepoBranches } from "@/components/repo/repo-branches";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { User } from "@/components/user";
import { AdminButton } from "@/components/admin-button";
import { About } from "@/components/about";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { cn } from "@/lib/utils";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  ArrowDownUp,
  ArrowLeft,
  ArrowUpRight,
  CalendarClock,
  ChevronRight,
  ChevronsUpDown,
  Database,
  FileStack,
  FileText,
  Globe2,
  LayoutDashboard,
  ListVideo,
  LogOut,
  Moon,
  Newspaper,
  PencilLine,
  Plus,
  Settings,
  Sun,
  Tag,
  Images,
  Users,
} from "lucide-react";

type NavItem = {
  key: string;
  label: string;
  href: string;
  icon: React.ReactNode;
  active?: boolean;
  create?: { href: string; label: string };
};

type NavigationNode = {
  type: "group" | "file" | "collection" | "media";
  name: string;
  label?: string;
  items?: NavigationNode[];
};

function RepoSwitcher() {
  const router = useRouter();
  const { owner, repo, branches = [] } = useRepo();
  const { config } = useConfig();
  const currentBranch = config?.branch ?? "";
  const sortedBranches = useMemo(
    () => [...branches].sort((a, b) => a.localeCompare(b)),
    [branches],
  );
  const [recentRepos, setRecentRepos] = useState<
    Array<{ owner: string; repo: string; branch: string; displayName?: string }>
  >([]);
  const triggerWrapperRef = useRef<HTMLDivElement | null>(null);
  const [menuWidth, setMenuWidth] = useState<number | null>(null);

  useEffect(() => {
    const el = triggerWrapperRef.current;
    if (!el) return;

    const updateWidth = () => {
      setMenuWidth(el.getBoundingClientRect().width);
    };

    updateWidth();

    const observer = new ResizeObserver(() => updateWidth());
    observer.observe(el);
    window.addEventListener("resize", updateWidth);

    return () => {
      observer.disconnect();
      window.removeEventListener("resize", updateWidth);
    };
  }, []);

  const loadRecentRepos = useCallback(() => {
    const visits = getVisits()
      .filter(
        (visit) =>
          !(
            visit.owner.toLowerCase() === owner.toLowerCase() &&
            visit.repo.toLowerCase() === repo.toLowerCase()
          ),
      )
      .slice(0, 3)
      .map((visit) => ({
        owner: visit.owner,
        repo: visit.repo,
        displayName: visit.displayName,
        branch: visit.branch,
      }));
    setRecentRepos(visits);
  }, [owner, repo]);

  useEffect(() => {
    loadRecentRepos();
  }, [loadRecentRepos]);

  const handleBranchChange = (branch: string) => {
    router.push(`/${owner}/${repo}/${encodeURIComponent(branch)}`);
  };

  return (
    <Dialog>
      <div ref={triggerWrapperRef}>
        <DropdownMenu
          onOpenChange={(open) => {
            if (open) loadRecentRepos();
          }}
        >
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton
              size="lg"
              className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
            >
              <Avatar className="h-8 w-8 rounded-md">
                <AvatarImage
                  src={`https://github.com/${owner}.png`}
                  alt={owner}
                />
                <AvatarFallback>
                  {owner.slice(0, 2).toUpperCase()}
                </AvatarFallback>
              </Avatar>
              <div className="grid flex-1 text-left text-sm leading-tight">
                <span className="truncate font-medium">{projectName(repo, config?.object)}</span>
                <span className="truncate text-xs text-muted-foreground">
                  {currentBranch || owner}
                </span>
              </div>
              <ChevronsUpDown className="ml-auto size-4" />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            className="rounded-lg"
            align="start"
            style={
              menuWidth
                ? { width: `${menuWidth}px`, minWidth: `${menuWidth}px` }
                : undefined
            }
          >
            <DropdownMenuItem asChild>
              <a
                href={`https://github.com/${owner}/${repo}`}
                target="_blank"
                rel="noreferrer"
              >
                <UiText text={"View on GitHub"} /> <ArrowUpRight className="size-3 text-muted-foreground ml-auto" />
              </a>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="text-xs text-muted-foreground">
              <UiText text={"Branches"} /> </DropdownMenuLabel>
            <DropdownMenuRadioGroup
              value={currentBranch}
              onValueChange={handleBranchChange}
            >
              {sortedBranches.map((branch) => (
                <DropdownMenuRadioItem key={branch} value={branch}>
                  <span className="truncate">{branch}</span>
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
            <DropdownMenuSeparator />
            <DialogTrigger asChild>
              <DropdownMenuItem><UiText text={"Manage branches"} /></DropdownMenuItem>
            </DialogTrigger>
            {recentRepos.length > 0 && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuLabel className="text-xs text-muted-foreground">
                  <UiText text={"Recently visited"} /> </DropdownMenuLabel>
                {recentRepos.map((visit) => (
                  <DropdownMenuItem
                    asChild
                    key={`${visit.owner}/${visit.repo}/${visit.branch}`}
                  >
                    <Link
                      href={publicProjectPath(`/${visit.owner}/${visit.repo}/${encodeURIComponent(visit.branch)}`)}
                    >
                      <img
                        src={`https://github.com/${visit.owner}.png`}
                        alt={`${visit.owner}'s avatar`}
                        className="size-5 rounded"
                      />
                      <span className="truncate">{visit.displayName || projectName(visit.repo)}</span>
                    </Link>
                  </DropdownMenuItem>
                ))}
              </>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link href="/"><UiText text={"All projects"} /></Link>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <DialogContent>
        <DialogHeader>
          <DialogTitle><UiText text={"Manage branches"} /></DialogTitle>
        </DialogHeader>
        <RepoBranches />
      </DialogContent>
    </Dialog>
  );
}

function RepoHeader() {
  const { user } = useUser();
  const { repo } = useRepo();
  const { config } = useConfig();
  if (repo.startsWith("webs-obsah-")) return <WebsiteSwitcher />;
  if (hasGithubIdentity(user)) return <RepoSwitcher />;
  return (
    <div className="flex h-16 items-center gap-2 px-2">
      <LayoutDashboard className="size-8 shrink-0 rounded-md bg-sidebar-accent p-1.5" />
      <div className="grid min-w-0 text-sm leading-tight">
        <span className="truncate font-medium">{projectName(repo, config?.object)}</span>
        <span className="text-xs text-muted-foreground"><UiText text={"Správa webu"}/></span>
      </div>
    </div>
  );
}
export function RepoSidebar({ editorial = false, visualEditorUrl }: {
  editorial?: boolean;
  visualEditorUrl?: string | null;
}) {
  const ui = useUi();
  const { language, t } = useLanguage();
  const pathname = internalProjectPath(usePathname());
  const { user } = useUser();
  const { config } = useConfig();
  const { isMobile, setOpenMobile } = useSidebar();
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
  const projectBase = config ? `/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}` : "";

  useEffect(() => {
    if (isMobile) {
      setOpenMobile(false);
    }
  }, [isMobile, pathname, setOpenMobile]);

  useEffect(() => {
    if (typeof document === "undefined" || !isMobile) {
      return;
    }

    // Radix sheet teardown can occasionally leave body interactions disabled
    // after mobile sidebar navigation.
    document.body.style.removeProperty("pointer-events");

    return () => {
      document.body.style.removeProperty("pointer-events");
    };
  }, [isMobile, pathname]);

  const handleNavigation = useCallback(() => {
    if (isMobile) {
      setOpenMobile(false);
    }
  }, [isMobile, setOpenMobile]);

  const contentNavigation = useMemo<NavigationNode[]>(() => {
    if (!config?.object) return [];
    const navigation = (config.object as any).navigation?.content;
    const content = (config.object as any).content ?? [];
    const nodes: NavigationNode[] = Array.isArray(navigation) ? navigation : content.map((item: any) => ({
      type: item.type,
      name: item.name,
      label: item.label || item.name,
    }));
    if (!config.repo.startsWith("webs-obsah-")) return nodes;
    const withoutReviews = (items: NavigationNode[]): NavigationNode[] => items
      .filter((item) => !(item.type === "collection" && ["kontrola-importu", "kontrola-presmerovani"].includes(item.name)))
      .map((item) => item.items ? { ...item, items: withoutReviews(item.items) } : item)
      .filter((item) => item.type !== "group" || item.items?.length);
    return withoutReviews(nodes);
  }, [config]);

  const mediaNavigation = useMemo<NavigationNode[]>(() => {
    if (!config?.object) return [];
    const navigation = (config.object as any).navigation?.media;
    const media = (config.object as any).media ?? [];
    const nodes: NavigationNode[] = Array.isArray(navigation) ? navigation : media.map((item: any) => ({
      type: "media",
      name: item.name || "default",
      label: item.label || item.name || "Media",
    }));
    if (!config.repo.startsWith("webs-obsah-")) return nodes;
    // File management is available inside the dedicated Export a import section.
    const withoutTransfer = (items: NavigationNode[]): NavigationNode[] => items
      .filter((item) => !(item.type === "media" && item.name === "soubory"))
      .map((item) => item.items ? { ...item, items: withoutTransfer(item.items) } : item)
      .filter((item) => item.type !== "group" || item.items?.length);
    return withoutTransfer(nodes);
  }, [config]);

  const adminItems = useMemo<NavItem[]>(() => {
    if (!config) return [];
    const canManageRepo = hasGithubIdentity(user);

    const items: NavItem[] = [];
    if (user?.isAdmin) items.push({key:"superadmin",label:ui("Superadmin overview"),href:"/admin/weby",icon:<LayoutDashboard className="size-4"/>});
    if (config.repo.startsWith("webs-obsah-")) items.push({key:"prehled",label:t("Přehled webu", "Website overview"),href:`/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}/prehled`,icon:<LayoutDashboard className="size-4"/>});
    if (config.repo.startsWith("webs-obsah-")) {
      const base=`/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}/submissions`;
      items.push({key:"submissions",label:t("Přijaté poptávky", "Received enquiries"),href:base,icon:<Database className="size-4"/>},
        {key:"form-catalog",label:t("Formuláře", "Forms"),href:`${base}/forms`,icon:<FileText className="size-4"/>});
    }

    const configObject = (config.object as any) ?? {};

    if (canManageRepo && isCacheEnabled(configObject)) {
      items.push({
        key: "admin-cache",
        label: ui("Cache"),
        href: `/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}/cache`,
        icon: <Database className="size-4" />,
      });
    }

    if (canManageRepo) {
      items.push({
        key: "admin-actions",
        label: t("Akce", "Actions"),
        href: `/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}/actions`,
        icon: <ListVideo className="size-4" />,
      });

      items.push({
        key: "admin-collaborators",
        label: ui("Uživatelé a přístupy"),
        href: `/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}/collaborators`,
        icon: <Users className="size-4" />,
      });
    }

    if (canManageRepo && isConfigEnabled(configObject)) {
      items.push({
        key: "admin-configuration",
        label: t("Konfigurace", "Configuration"),
        href: `/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}/configuration`,
        icon: <Settings className="size-4" />,
      });
    }

    return items;
  }, [config, user, t, ui]);
  const rootActions = useMemo(
    () => getRootActions(config?.object).filter((action) =>
      !config?.repo.startsWith("webs-obsah-") || ![
        "export", "sablona-importu", "import", "import-potvrdit",
        "presmerovani-export", "presmerovani-nahled", "presmerovani-potvrdit",
      ].includes(action.name)),
    [config?.object, config?.repo],
  );

  const getNodeHref = useCallback(
    (node: NavigationNode) => {
      if (!config) return "#";
      if (node.type === "media" && node.name === "soubory" && config.repo.startsWith("webs-obsah-")) {
        return `/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}/transfer`;
      }
      if (node.type === "media") {
        return `/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}/media/${encodeURIComponent(node.name)}`;
      }
      return `/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}/${node.type}/${encodeURIComponent(node.name)}`;
    },
    [config],
  );

  const getNodeIcon = (node: NavigationNode) => {
    if (node.type === "collection" && node.name.startsWith("blog-")) return <Newspaper className="size-4" />;
    if (node.type === "collection" && node.name.startsWith("kategorie-")) return <Tag className="size-4" />;
    if (node.type === "collection" && node.name.startsWith("redakcni-stranky-")) return <FileText className="size-4" />;
    if (node.type === "collection") return <FileStack className="size-4" />;
    if (node.type === "media") return <Images className="size-4" />;
    return <FileText className="size-4" />;
  };

  const hasActiveDescendant = useCallback(
    function hasActiveDescendant(node: NavigationNode): boolean {
      if (node.type !== "group") {
        const href = getNodeHref(node);
        return pathname === href || pathname.startsWith(`${href}/`);
      }
      return (node.items || []).some((item) => hasActiveDescendant(item));
    },
    [getNodeHref, pathname],
  );

  const activeGroupKeys = useMemo(
    () => {
      const collectActiveGroupKeys = (
        nodes: NavigationNode[],
        prefix: string,
      ): string[] => {
        const keys: string[] = [];

        nodes.forEach((node) => {
          const key = `${prefix}-${node.name}`;
          if (node.type !== "group") {
            return;
          }

          if (hasActiveDescendant(node)) {
            keys.push(key);
          }

          if (node.items?.length) {
            keys.push(...collectActiveGroupKeys(node.items, key));
          }
        });

        return keys;
      };

      return [
        ...collectActiveGroupKeys(contentNavigation, "Content"),
        ...collectActiveGroupKeys(mediaNavigation, "Media"),
      ];
    },
    [contentNavigation, hasActiveDescendant, mediaNavigation],
  );

  useEffect(() => {
    if (activeGroupKeys.length === 0) {
      return;
    }

    setExpandedGroups((current) => {
      let changed = false;
      const next = { ...current };

      activeGroupKeys.forEach((key) => {
        if (!(key in next)) {
          next[key] = true;
          changed = true;
        }
      });

      return changed ? next : current;
    });
  }, [activeGroupKeys]);

  const toggleGroup = useCallback((key: string) => {
    setExpandedGroups((current) => ({
      ...current,
      [key]: !(current[key] ?? false),
    }));
  }, []);

  function renderCreateLink(create: NavItem["create"]) {
    return create && <SidebarMenuAction asChild className="cms-sidebar-create">
      <Link href={create.href} onClick={handleNavigation} aria-label={create.label} title={create.label}><Plus aria-hidden /></Link>
    </SidebarMenuAction>;
  }

  function createFor(name: string | undefined, label: string) {
    const schema = name ? getSchemaByName(config?.object, name) : null;
    if (!name || schema?.type !== "collection" || !resolveContentOperations({ schema }).create) return undefined;
    return { href: publicProjectPath(`${projectBase}/collection/${encodeURIComponent(name)}/new`), label };
  }

  function renderNavigationNode(node: NavigationNode, key: string, nested: boolean = false): React.ReactNode {
    if (node.type === "group") {
      const isActive = hasActiveDescendant(node);
      const isOpen = expandedGroups[key] ?? isActive;
      if (nested) {
        return (
            <SidebarMenuSubItem key={key}>
              <SidebarMenuSubButton
                asChild
              >
                <button type="button" onClick={() => toggleGroup(key)}>
                  <ChevronRight className={cn("size-4 transition-transform", isOpen && "rotate-90")} />
                  <span><UiText text={node.label || node.name} /></span>
              </button>
            </SidebarMenuSubButton>
            {isOpen && node.items && node.items.length > 0 && (
              <SidebarMenuSub>
                {node.items.map((item) => renderNavigationNode(item, `${key}-${item.name}`, true))}
              </SidebarMenuSub>
            )}
          </SidebarMenuSubItem>
        );
      }

      return (
        <SidebarMenuItem key={key}>
          <SidebarMenuButton
            asChild
          >
            <button type="button" onClick={() => toggleGroup(key)}>
              <ChevronRight className={cn("size-4 transition-transform", isOpen && "rotate-90")} />
              <span>{node.label || node.name}</span>
            </button>
          </SidebarMenuButton>
          {isOpen && node.items && node.items.length > 0 && (
            <SidebarMenuSub>
              {node.items.map((item) => renderNavigationNode(item, `${key}-${item.name}`, true))}
            </SidebarMenuSub>
          )}
        </SidebarMenuItem>
      );
    }

    const href = getNodeHref(node);
    const link = publicProjectPath(href);
    const current = publicProjectPath(pathname);
    const isActive = current === link || current.startsWith(`${link}/`);
    if (nested) {
      return (
        <SidebarMenuSubItem key={key}>
          <SidebarMenuSubButton asChild isActive={isActive}>
            <Link href={link} onClick={handleNavigation}>
              {getNodeIcon(node)}
              <span>{node.label || node.name}</span>
            </Link>
          </SidebarMenuSubButton>
        </SidebarMenuSubItem>
      );
    }

    const create = editorial && node.type === "collection" && node.name.startsWith("blog-")
      ? createFor(node.name, t("Nový článek", "New article")) : undefined;
    return (
      <SidebarMenuItem key={key}>
        <SidebarMenuButton asChild isActive={isActive}>
          <Link href={link} onClick={handleNavigation}>
            {getNodeIcon(node)}
            <span>{node.label || node.name}</span>
          </Link>
        </SidebarMenuButton>
        {renderCreateLink(create)}
      </SidebarMenuItem>
    );
  }

  const renderNavigationGroup = (label: string, nodes: NavigationNode[], extra: NavItem[] = [], leading: NavItem[] = []) => {
    if (nodes.length === 0 && !extra.length && !leading.length) return null;
    const linkItem = (item: NavItem) => <SidebarMenuItem key={item.key}>
      <SidebarMenuButton asChild isActive={item.active || pathname === item.href}>
        <Link href={publicProjectPath(item.href)} onClick={handleNavigation}>{item.icon}<span>{item.label}</span></Link>
      </SidebarMenuButton>
      {renderCreateLink(item.create)}
    </SidebarMenuItem>;

    return (
      <SidebarGroup>
        <SidebarGroupLabel>{label}</SidebarGroupLabel>
        <SidebarGroupContent>
          <SidebarMenu>
            {nodes.filter(node => leading.length && node.name.startsWith("blog-")).map(node => renderNavigationNode(node, `${label}-${node.name}`))}
            {leading.map(linkItem)}
            {nodes.filter(node => !leading.length || !node.name.startsWith("blog-")).map(node => renderNavigationNode(node, `${label}-${node.name}`))}
            {extra.map(linkItem)}
          </SidebarMenu>
        </SidebarGroupContent>
      </SidebarGroup>
    );
  };

  const renderFlatGroup = (label: string, items: NavItem[], actions?: React.ReactNode) => {
    if (items.length === 0 && !actions) return null;

    return (
      <SidebarGroup>
        {label && <SidebarGroupLabel>{label}</SidebarGroupLabel>}
        <SidebarGroupContent>
          <SidebarMenu>
            {items.map((item) => {
              const isActive = (item.active || pathname === item.href || pathname.startsWith(`${item.href}/`)) &&
                (item.key !== "submissions" || !pathname.startsWith(`${item.href}/forms`));
              return (
                <SidebarMenuItem key={item.key}>
                  <SidebarMenuButton asChild isActive={isActive}>
                    <Link href={publicProjectPath(item.href)} onClick={handleNavigation}>
                      {item.icon}
                      <span>{item.label}</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              );
            })}
            {actions}
          </SidebarMenu>
        </SidebarGroupContent>
      </SidebarGroup>
    );
  };

  const locales = editorial ? editorialLocales(contentNavigation) : [];
  const {active:contentLocale,select:selectContentLocale}=useContentLanguage(projectBase,pathname,locales);
  const {sections:editorialNavigation,other:otherEditorialNavigation,pages}=editorialLanguageMenu(contentNavigation,contentLocale,{
    blog:t("Články","Articles"),kategorie:t("Kategorie","Categories"),
  });
  const pagesItem: NavItem[] = pages.editorial || pages.templates.length ? [{
    key: "pages", label: t("Stránky", "Pages"), icon: <FileText className="size-4" />,
    href: `${projectBase}/pages/${contentLocale}`,
    create: createFor(pages.editorial?.name, t("Nová stránka", "New page")),
    active: (pages.editorial && hasActiveDescendant(pages.editorial)) ||
      (publicProjectPath(pathname) !== visualEditorUrl && pages.templates.some(node =>
        pathname === `${projectBase}/file/${encodeURIComponent(node.name)}`)),
  }] : [];
  const scheduledItem: NavItem[] = scheduledCollections(contentNavigation, contentLocale).length ? [{
    key: "scheduled", label: t("Plánované", "Scheduled"), icon: <CalendarClock className="size-4" />,
    href: `${projectBase}/scheduled/${contentLocale}`,
  }] : [];
  function changeContentLocale(next:string) {
    if(!locales.includes(next)||next===contentLocale) return;
    const destination=switchEditorialRoute(pathname,projectBase,next,contentNavigation);
    if(destination) window.location.assign(publicProjectPath(destination));
    else selectContentLocale(next);
  }
  const contentLanguage = locales.length>1 ? <label className="cms-content-language">
    <span className="px-2">{t("Jazyk obsahu","Content language")}</span>
    <span className="relative min-w-0">
    <Globe2 aria-hidden="true" className="pointer-events-none absolute start-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
    <select value={contentLocale} onChange={event=>changeContentLocale(event.target.value)} className="h-[34px] w-full min-w-0 rounded-md border bg-[var(--cms-control)] ps-7 pe-1 font-normal text-foreground">
      {locales.map(locale=>{
        let label=locale.toUpperCase();
        try { const name=new Intl.DisplayNames([language],{type:"language"}).of(locale); if(name) label=name[0].toLocaleUpperCase(language)+name.slice(1); } catch { /* use the language tag */ }
        return <option key={locale} value={locale}>{label}</option>;
      })}
    </select>
    </span>
  </label> : undefined;
  const configuredGroup = contentNavigation.find(node => node.type === "group" && node.name === "nastaveni");
  const configuredSettings = configuredGroup?.items ?? [];
  const blockRoute = configuredSettings.find(node => node.name === "opakovatelne-bloky")
    ?? configuredSettings.find(node => node.name === "bannery-clanku");
  const websiteTools: NavItem[] = [
    {key:"stav-webu",label:t("Stav webu","Website status"),href:`${projectBase}/stav-webu`,icon:<LayoutDashboard className="size-4" />},
    ...(configuredSettings.some(node => node.name === "navigace-webu")
      ? [{key:"navigace-webu",label:t("Navigace","Navigation"),href:`${projectBase}/file/navigace-webu`,icon:<ListVideo className="size-4" />}] : []),
    ...(configuredSettings.some(node => node.name === "presmerovani")
      ? [{key:"presmerovani",label:t("Přesměrování","Redirects"),href:`${projectBase}/file/presmerovani`,icon:<ArrowUpRight className="size-4" />}] : []),
    {key:"transfer",label:ui("Export a import"),href:`${projectBase}/transfer`,icon:<ArrowDownUp className="size-4" />,
      active:[ "kontrola-importu", "kontrola-presmerovani" ].some(name=>pathname.startsWith(`${projectBase}/collection/${name}`))},
    ...(configuredSettings.some(node => ["nastaveni-web","nastaveni-firma"].includes(node.name))
      ? [{key:"nastaveni-webu",label:t("Nastavení webu","Website settings"),href:`${projectBase}/nastaveni-webu`,icon:<Settings className="size-4" />}] : []),
  ];
  const inlineMedia = editorial && mediaNavigation.length === 1 && mediaNavigation[0].type === "media";
  const websiteActions = editorial ? rootActions.filter(action => action.name !== "publikovat") : rootActions;
  const actionGroup = websiteActions.length > 0 && config ? <SidebarGroup>
    <SidebarGroupLabel>{t("Akce", "Actions")}</SidebarGroupLabel>
    <SidebarGroupContent>
      <RepoActionButtons actions={websiteActions} owner={config.owner} repo={config.repo} refName={config.branch} contextType="repo" layout="sidebar" />
    </SidebarGroupContent>
  </SidebarGroup> : null;
  const repoTools = adminItems.filter(item => item.key.startsWith("admin-"));
  const extraContent = renderNavigationGroup(t("Nastavení obsahu", "Content settings"), otherEditorialNavigation);
  const extraSettings = renderNavigationGroup(t("Nástroje webu", "Website tools"), configuredSettings.filter(node => !["nastaveni-web","nastaveni-firma","nastaveni-stranky","opakovatelne-bloky","bannery-clanku","navigace-webu","kontakt-pole","presmerovani"].includes(node.name)));
  const advanced = [extraContent, extraSettings, actionGroup, renderFlatGroup(t("Repozitář", "Repository"), repoTools)].filter(Boolean);
  const groups = [
    editorial && contentLanguage,
    editorial && renderFlatGroup("", adminItems.filter(item => item.key === "prehled"), visualEditorUrl ? <>
            {visualEditorUrl && <SidebarMenuItem>
              <SidebarMenuButton asChild isActive={publicProjectPath(pathname) === visualEditorUrl}>
                <Link href={visualEditorUrl} onClick={handleNavigation}>
                  <PencilLine aria-hidden="true" /><span>{t("Vizuální editor", "Visual editor")}</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>}
    </> : undefined),
    renderNavigationGroup(t("Obsah", "Content"), editorial ? editorialNavigation : contentNavigation, editorial ? [
    ...(inlineMedia ? mediaNavigation.map(node => ({ key: node.name, label: node.label || node.name, href: getNodeHref(node),
      icon: getNodeIcon(node), active: hasActiveDescendant(node) })) : []),
    ...(blockRoute ? [{
      key:"opakovatelne-bloky",label:t("Opakovatelné bloky","Reusable blocks"),href:`${projectBase}/file/${blockRoute.name}`,icon:<FileStack className="size-4" />,
      active:pathname === `${projectBase}/file/bannery-clanku`,
    }] : [])] : [], editorial ? [...pagesItem, ...scheduledItem] : []),
    !inlineMedia && renderNavigationGroup(editorial ? t("Média", "Media") : t("Soubory", "Files"), mediaNavigation),
    editorial && renderFlatGroup(t("Poptávky", "Enquiries"), adminItems.filter((item) => item.key === "submissions" || item.key === "form-catalog")),
    editorial && renderFlatGroup(t("Správa webu", "Website management"), websiteTools),
    editorial && advanced.length > 0 && <details className="cms-nav-advanced" open={repoTools.some(item => pathname.startsWith(item.href)) || undefined}>
      <summary>{t("Pokročilé nástroje", "Advanced tools")}</summary>
      <div>{advanced.map((group, index) => <Fragment key={index}>{group}</Fragment>)}</div>
    </details>,
    !editorial && actionGroup,
    !editorial && renderFlatGroup(t("Správa", "Admin"), adminItems),
  ].filter(Boolean);

  return (
    <Sidebar collapsible="offcanvas" mobileInline={editorial} className={editorial ? "editorial-sidebar" : undefined}>
      {!editorial && <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <RepoHeader />
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>}
      <SidebarContent>
        {config?.repo.startsWith("webs-obsah-") && !editorial && (
          <SidebarGroup>
            <SidebarGroupContent>
              <SidebarMenu>
                <SidebarMenuItem>
                  <SidebarMenuButton asChild isActive={pathname === `/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}/prehled`}>
                    <Link href={`/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}/prehled`} onClick={handleNavigation}>
                      <LayoutDashboard className="size-4" />
                      <span><UiText text="Website overview" /></span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
                <SidebarMenuItem>
                  <SidebarMenuButton asChild isActive={pathname === `/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}/transfer` || ["kontrola-importu", "kontrola-presmerovani"].some((name) => pathname === `/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}/collection/${name}` || pathname.startsWith(`/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}/collection/${name}/`))}>
                    <Link href={publicProjectPath(`/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}/transfer`)} onClick={handleNavigation}>
                      <ArrowDownUp className="size-4" />
                      <span><UiText text={"Export a import"}/></span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        )}
        {groups.map((group, index) => (
          <Fragment key={index}>{group}</Fragment>
        ))}
      </SidebarContent>
      {!editorial && <SidebarFooter className="border-t p-3">
        <div className="flex items-center justify-end gap-2">
          <User showLabel />
          <About />
        </div>
        <div className="flex items-start justify-between gap-2">
          <LanguageSwitcher />
          <AdminButton />
        </div>
      </SidebarFooter>}
    </Sidebar>
  );
}
