"use client";

import { useEffect, useRef, useState } from "react";
import { EnquiryCount, periods } from "./enquiry-count";
import Link from "next/link";
import useSWR from "swr";
import { ArrowDown, ArrowUp, ArrowUpDown, ArrowUpRight, LayoutDashboard, RefreshCw, Search } from "lucide-react";
import { useLanguage } from "@/contexts/language-context";
import { useUser } from "@/contexts/user-context";
import { useWebsites } from "@/hooks/use-websites";
import { websiteHref, type Website } from "@/lib/websites";
import { CONTENT_REPO_OWNERS, CONTENT_REPO_PREFIX, isContentRepoOwner } from "@/lib/webs/content-repositories";
import { projectName } from "@/lib/project-name";
import { websiteUrl } from "@/lib/webs/site-navigation";
import { cn } from "@/lib/utils";
import { useUi } from "@/components/use-ui";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { SiteChecklist, type SiteCheck, type SiteOverviewData } from "./site-checklist";

const overviewPath = (website: Website) =>
  "/api/" + [website.owner, website.repo, website.defaultBranch || "main"].map(encodeURIComponent).join("/") + "/webs-overview";

type Summary = Pick<SiteOverviewData, "slug" | "name" | "domain" | "url" | "status" | "reachable" | "leads" | "leadsUntil" | "checks" | "lastDeployAt">;
type Summaries = Record<string, Summary | null>;

const summaryOptions = {
  revalidateOnFocus: false,
  revalidateOnReconnect: false,
  shouldRetryOnError: false,
  dedupingInterval: 60_000,
};

async function loadPortfolio(refresh = false): Promise<Summary[]> {
  const response = await fetch(`/api/webs/dashboard${refresh ? "?refresh=1" : ""}`, {
    method: "POST",
    cache: "no-store",
    signal: AbortSignal.timeout(35_000),
  });
  if (!response.ok) throw new Error(`Website overview: HTTP ${response.status}`);
  const data = await response.json();
  if (!Array.isArray(data.sites)) throw new Error("Invalid website overview");
  return data.sites;
}

async function loadSiteSummaries(paths: string[]): Promise<Summaries> {
  const summaries: Summaries = {};
  const queue = paths.values();
  async function load() {
    for (const path of queue) {
      summaries[path] = null;
      try {
        const response = await fetch(path, { method: "POST", cache: "no-store", signal: AbortSignal.timeout(15_000) });
        const site = response.ok ? (await response.json()).site : null;
        if (site?.status && site.leads) summaries[path] = site;
      } catch {
        // Keep the project accessible when a summary is unavailable.
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(paths.length, 4) }, load));
  return summaries;
}

const searchable = (value: string) => value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
type SortKey = "domain" | "status" | "date" | "progress" | typeof periods[number];

function CheckProgress({ checks, domain }: { checks: SiteCheck[]; domain: string }) {
  const { t, language } = useLanguage();
  const [mode, setMode] = useState<"hover" | "pinned" | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const done = checks.filter(check => check.state === "done");
  const missing = checks.filter(check => check.state === "todo");
  if (!checks.length) return <>—</>;
  const label = t(`Kontroly pro ${domain}`, `Checks for ${domain}`);
  const leave = () => {
    timer.current = setTimeout(() => setMode(current => current === "hover" ? null : current), 160);
  };
  return <Popover open={!!mode} onOpenChange={open => {
    clearTimeout(timer.current);
    setMode(open ? "pinned" : null);
  }}>
    <PopoverTrigger asChild>
      <button type="button" className="inline-flex min-h-9 min-w-11 items-center justify-center rounded font-medium underline decoration-dotted underline-offset-4 hover:bg-muted"
        aria-label={`${label} · ${done.length}/${checks.length}`}
        onPointerEnter={event => {
          clearTimeout(timer.current);
          if (event.pointerType === "mouse") setMode(current => current ?? "hover");
        }} onPointerLeave={leave}
        onClick={event => {
          if (mode === "hover") {
            event.preventDefault();
            setMode("pinned");
          }
        }}>
        {done.length}/{checks.length}
      </button>
    </PopoverTrigger>
    <PopoverContent aria-label={label} collisionPadding={12} sideOffset={4}
      className="max-h-[var(--radix-popover-content-available-height)] w-[min(22rem,calc(100vw-24px))] space-y-4 overflow-auto text-sm"
      onOpenAutoFocus={event => event.preventDefault()} onCloseAutoFocus={event => event.preventDefault()}
      onPointerEnter={() => clearTimeout(timer.current)} onPointerLeave={leave}>
      {!!missing.length && <section>
        <h3 className="mb-2 font-semibold">{t("Chybí", "Missing")} ({missing.length})</h3>
        <SiteChecklist checks={missing} language={language}/>
      </section>}
      {!!done.length && <section>
        <h3 className="mb-2 font-semibold">{t("Hotové kontroly", "Completed checks")} ({done.length})</h3>
        <SiteChecklist checks={done} language={language}/>
      </section>}
    </PopoverContent>
  </Popover>;
}

export function WebsiteDashboard() {
  const ui = useUi();
  const { language, t } = useLanguage();
  const { user } = useUser();
  const { data, isLoading, mutate } = useWebsites();
  const paths = data?.websites.map(overviewPath);
  const portfolio = useSWR(user?.isAdmin ? ["website-portfolio", user.id] : null, () => loadPortfolio(), summaryOptions);
  const summaries = useSWR(user && !user.isAdmin && paths?.length ? ["website-summaries", user.id, paths] : null,
    ([, , paths]) => loadSiteSummaries(paths), summaryOptions);
  const portfolioBySlug = new Map(portfolio.data?.map(site => [site.slug, site]));
  const [refreshing, setRefreshing] = useState(false);
  const [refreshFailed, setRefreshFailed] = useState(false);
  const overviewLoading = user?.isAdmin ? portfolio.isLoading : summaries.isLoading;
  async function refresh() {
    setRefreshing(true);
    setRefreshFailed(false);
    try {
      const results = await Promise.allSettled([
        mutate(),
        user?.isAdmin
          ? portfolio.mutate(loadPortfolio(true), { revalidate: false })
          : summaries.mutate(),
      ]);
      setRefreshFailed(results.some(result => result.status === "rejected"));
    } finally {
      setRefreshing(false);
    }
  }
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; ascending: boolean } | null>(null);
  const query = searchable(search.trim());
  const labels = {
    domain: t("Doména", "Domain"), progress: t("Kontroly", "Checks"), status: ui("Status"), date: t("Poslední nasazení", "Last deployment"),
    last7: t("Poptávky za 7 dní", "Enquiries in 7 days"), last30: t("Poptávky za 30 dní", "Enquiries in 30 days"),
    failed24h: t("Nedoručeno za 24 h", "Undelivered in 24 h"),
    failed7: t("Nedoručeno za 7 dní", "Undelivered in 7 days"),
    failed30: t("Nedoručeno za 30 dní", "Undelivered in 30 days"),
  };
  const compactLabels: Partial<Record<SortKey, string>> = {
    date: t("Nasazení", "Deployed"),
    last7: t("Poptávky 7 d", "Enquiries 7d"),
    last30: t("Poptávky 30 d", "Enquiries 30d"),
    failed24h: t("Nedoručeno 24 h", "Undelivered 24h"),
    failed7: t("Nedoručeno 7 d", "Undelivered 7d"),
    failed30: t("Nedoručeno 30 d", "Undelivered 30d"),
  };
  const statuses: Record<string, string> = {
    live: "Online", draft: t("V přípravě", "In preparation"), paused: t("Pozastaveno", "Paused"),
  };
  const dates = new Intl.DateTimeFormat(language === "cs" ? "cs-CZ" : "en-GB", { timeZone: "Europe/Prague" });
  const registeredWebsites = portfolio.data?.map<Website>(({ slug }) => ({
    owner: CONTENT_REPO_OWNERS[0], repo: CONTENT_REPO_PREFIX + slug, defaultBranch: "main",
  }));
  const websites = data?.websites.length ? data.websites : registeredWebsites ?? [];
  const rows = websites.map(website => {
    const path = overviewPath(website);
    const site = user?.isAdmin
      ? isContentRepoOwner(website.owner)
        ? portfolioBySlug.get(website.repo.toLowerCase().slice(CONTENT_REPO_PREFIX.length))
        : undefined
      : summaries.data?.[path];
    const label = website.displayName || projectName(website.repo);
    const url = websiteUrl(site?.url);
    const domain = (site?.domain || url?.hostname || label).replace(/^www\./i, "");
    const checks = site?.checks?.filter(check => check.state !== "na") ?? [];
    const progress = checks.length ? checks.filter(check => check.state === "done").length / checks.length : null;
    const status = site?.reachable === false && site.status === "live"
      ? t("Nedostupný", "Unreachable") : site && (statuses[site.status] ?? site.status);
    const timestamp = site?.lastDeployAt;
    const date = timestamp ? Date.parse(timestamp.includes("T") ? timestamp : timestamp.replace(" ", "T") + "Z") : NaN;
    return {
      website, path, site, domain, url, status, label, checks, progress,
      date: Number.isFinite(date) ? date : null,
      failed24h: site?.leads.failed24h, failed7: site?.leads.failed7,
      last7: site?.leads.last7, last30: site?.leads.last30, failed30: site?.leads.failed30,
    };
  });
  const visible = rows.filter(row => searchable([row.site?.name, row.domain, row.label].join(" ")).includes(query));
  // Keep the initial domain order stable as each project's display name arrives.
  if (sort) visible.sort((a, b) => {
    const left = a[sort.key], right = b[sort.key];
    if (left == null || right == null) return Number(left == null) - Number(right == null);
    const delta = typeof left === "number" && typeof right === "number"
      ? left - right : String(left).localeCompare(String(right), language, { numeric: true });
    return sort.ascending ? delta : -delta;
  });
  function heading(key: SortKey, className = "") {
    const active = sort?.key === key;
    const Icon = active ? (sort.ascending ? ArrowUp : ArrowDown) : ArrowUpDown;
    return <th scope="col" key={key} className={cn("px-1.5", className)}
      aria-sort={active ? (sort.ascending ? "ascending" : "descending") : undefined}>
      <button type="button" aria-label={labels[key]} className={cn("inline-flex min-h-10 items-center gap-1 rounded py-2 whitespace-nowrap hover:underline", key === "progress" && "max-sm:hidden")}
        onClick={() => setSort({ key, ascending: active ? !sort.ascending : key === "domain" || key === "status" })}>
        {compactLabels[key] ? <>
          <span className="2xl:hidden">{compactLabels[key]}</span>
          <span className="hidden 2xl:inline">{labels[key]}</span>
        </> : labels[key]}
        <Icon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
      </button>
    </th>;
  }
  return (
    <section className="space-y-4">
      <header className="cms-title-row">
        <h1 className="cms-page-heading"><LayoutDashboard aria-hidden />{ui("My websites")}</h1>
        <div className="flex flex-wrap gap-2">
          {user?.isAdmin && <>
            <Link className={buttonVariants({ variant: "outline", size: "sm" })} href="/admin/weby">{ui("All websites")}</Link>
            <Link className={buttonVariants({ variant: "outline", size: "sm" })} href="/admin">{ui("User administration")}</Link>
          </>}
          <Button size="sm" variant="outline" disabled={refreshing} onClick={() => void refresh()}>
            <RefreshCw aria-hidden className={cn(refreshing && "animate-spin")} />{ui("Refresh")}
          </Button>
        </div>
      </header>
      <div className="flex items-center justify-between gap-3">
        <div className="relative w-full max-w-[385px]">
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input type="search" className="h-10 pl-9" aria-label={ui("Search name or domain…")} placeholder={ui("Search websites…")}
            value={search} onChange={event => setSearch(event.target.value)} />
        </div>
        {!!rows.length && <span className="shrink-0 text-sm text-muted-foreground tabular-nums" role="status">
          {query ? t(`${visible.length} z ${rows.length}`, `${visible.length} of ${rows.length}`) : t(`Celkem ${rows.length}`, `${rows.length} total`)}
        </span>}
      </div>
      {!!data?.failedAccounts && <p role="alert">{t("Část webů se nepodařilo načíst. Zkuste Obnovit.", "Some websites failed to load. Try Refresh.")}</p>}
      {(portfolio.error || refreshFailed) && <p role="alert" className="text-sm text-muted-foreground">
        {t("Údaje o webech se nepodařilo obnovit.", "Website summaries could not be refreshed.")}
      </p>}
      {(isLoading || overviewLoading) && !rows.length && !data ? <p role="status">{ui("Loading websites…")}</p> : visible.length ? (
        <div className="cms-well">
          <div className="cms-table">
            <table className="w-full table-fixed text-left xl:table-auto" aria-label={ui("My websites")}>
              <thead className="xl:max-2xl:text-xs"><tr>
                {heading("domain", "pl-3 xl:w-[18%]")}
                {heading("status", "w-28 xl:w-auto")}
                {heading("progress", "w-0 overflow-hidden p-0 text-center sm:w-24 sm:px-1.5 xl:w-auto")}
                {heading("date", "hidden xl:table-cell")}
                {periods.map(key => heading(key, "hidden text-right xl:table-cell"))}
                <th scope="col" className="w-0 p-0 sm:w-24"><span className="sr-only">{ui("Actions")}</span></th>
              </tr></thead>

                {visible.map(({ website, path, site, checks, domain, url, status, date }) => {
                  const href = websiteHref(website);
                  const deployed = date === null ? "—" : dates.format(date);
                  const tone = site?.status !== "live" ? "bg-muted-foreground" : site.reachable === false ? "bg-destructive" : "bg-emerald-600";
                  return <tbody key={path} className="border-t border-border/70 hover:bg-muted/40"><tr>
                    <td className="py-2 pl-3 pr-1">
                      <div className="flex min-w-0 items-center gap-1">
                        <Link className="wrap-anywhere font-semibold hover:underline" prefetch={false} href={href}>{domain}</Link>
                        {url && <a href={url.href} target="_blank" rel="noopener noreferrer" className="rounded p-1 text-muted-foreground hover:text-foreground"
                          aria-label={t(`Otevřít web ${domain}`, `Visit ${domain}`)} title={url.hostname}><ArrowUpRight aria-hidden className="size-4" /></a>}
                      </div>
                    </td>
                    <td className="px-1.5">{site ? <span className="flex items-center gap-1.5 max-sm:text-xs">
                      <span className={cn("size-2 shrink-0 rounded-full", tone)} />{status}
                    </span> : <span className="text-muted-foreground">{overviewLoading ? t("Načítám…", "Loading…") : t("Bez údajů", "No data")}</span>}</td>
                    <td className="p-0 text-center"><div className="hidden sm:block"><CheckProgress checks={checks} domain={domain}/></div></td>
                    <td className="hidden px-1.5 whitespace-nowrap xl:table-cell">{deployed}</td>
                    {periods.map(key => <td key={key} className={cn("hidden px-2 text-right xl:table-cell",
                      key.startsWith("failed") && !!site?.leads[key] && "font-semibold text-destructive")}>
                      {site ? <EnquiryCount site={site} metric={key} overview={href} label={`${domain} · ${labels[key]}`}/> : "—"}
                    </td>)}
                    <td className="p-0 text-right sm:px-3">
                      <Link className={buttonVariants({ variant: "outline", size: "sm", className: "hidden sm:inline-flex" })} prefetch={false} href={href}
                        aria-label={t(`Otevřít administraci ${domain}`, `Manage ${domain}`)}>{ui("Open")}</Link>
                    </td>
                  </tr>
                  {site && <tr className="xl:hidden">
                    <td colSpan={4} className="px-3 pb-3">
                      <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs sm:grid-cols-3 lg:grid-cols-6">
                        {(["date", ...periods] as const).map(key =>
                          <div key={key}>
                            <dt className="text-muted-foreground">{labels[key]}</dt>
                            <dd className={cn("font-medium", key !== "date" && key.startsWith("failed") && !!site.leads[key] && "text-destructive")}>
                              {key === "date" ? deployed : <EnquiryCount site={site} metric={key} overview={href} label={`${domain} · ${labels[key]}`}/>}
                            </dd>
                          </div>
                        )}
                      </dl>
                      <div className="mt-1 flex items-center gap-1 text-xs sm:hidden">
                        {labels.progress}<CheckProgress checks={checks} domain={domain}/>
                      </div>
                    </td>
                  </tr>}
                  </tbody>;
                })}
            </table>
          </div>
        </div>
      ) : data?.failedAccounts && !rows.length ? null : <p className="rounded-lg border p-6 text-muted-foreground">{query ? ui("No websites match your search.") : ui("No websites yet. Ask the website administrator for access.")}</p>}
    </section>
  );
}
