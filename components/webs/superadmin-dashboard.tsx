"use client";

import { useEffect, useMemo, useState, useTransition, type ReactNode } from "react";
import { EnquiryCount } from "./enquiry-count";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Activity, ArrowRight, ArrowUpRight, Check, ChevronDown, CircleAlert, CircleCheck, Clock3, Globe2, RefreshCw, Search, Settings2, ShieldCheck, X } from "lucide-react";
import { useLanguage } from "@/contexts/language-context";
import { useUser } from "@/contexts/user-context";
import { useUi } from "@/components/use-ui";
import { ErrorText } from "@/components/error-text";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { publicProjectPath } from "@/lib/project-url";
import { useWebsites } from "@/hooks/use-websites";
import { websiteHref } from "@/lib/websites";
import { getWebsiteVisits, type WebsiteVisits } from "@/lib/tracker";
import { CONTENT_REPO_OWNERS, CONTENT_REPO_PREFIX } from "@/lib/webs/content-repositories";
import { dashboardSummary, filterDashboardSites, groupWebsiteAlerts, type WebsiteFilter } from "@/lib/webs/dashboard";
import { formatDate, SiteChecklist, type SiteAlert, type SiteOverviewData } from "./site-checklist";

function StatCard({ label, value, note }: {label:string;value:ReactNode;note:ReactNode}) {
  return <div className="min-w-0 rounded-xl border bg-card p-3 sm:p-3.5">
    <div className="text-[13px]">{label}</div>
    <div className="mt-1 text-[21px] font-semibold tracking-tight tabular-nums">{value}</div>
    <div className="mt-0.5 hidden text-xs text-muted-foreground sm:block">{note}</div>
  </div>;
}

export function SuperadminDashboard({ sites, alerts, checkedForSeconds, error }: {sites:SiteOverviewData[];alerts:SiteAlert[];checkedForSeconds:number;error:string}) {
  const ui = useUi();
  const { language, t } = useLanguage();
  const { user } = useUser();
  const userId = user?.id;
  const router = useRouter();
  const { data } = useWebsites();
  const websitePath = (slug: string) => {
    const repo = CONTENT_REPO_PREFIX + slug;
    for (const owner of CONTENT_REPO_OWNERS) {
      const website = data?.websites.find((item) => item.owner.toLowerCase() === owner.toLowerCase() && item.repo.toLowerCase() === repo);
      if (website) return websiteHref(website);
    }
    return publicProjectPath(`/Leadgen-labs/webs-obsah-${encodeURIComponent(slug)}/main/prehled`);
  };
  const [refreshing, startRefresh] = useTransition();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<WebsiteFilter>("all");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [visits, setVisits] = useState<WebsiteVisits>({});
  useEffect(() => {
    const readVisits = () => setVisits(userId ? getWebsiteVisits(userId) : {});
    readVisits();
    window.addEventListener("storage", readVisits);
    window.addEventListener("pageshow", readVisits);
    return () => {
      window.removeEventListener("storage", readVisits);
      window.removeEventListener("pageshow", readVisits);
    };
  }, [userId]);
  const summary = useMemo(() => dashboardSummary(sites,alerts),[sites,alerts]);
  const groups = useMemo(() => groupWebsiteAlerts(alerts),[alerts]);
  const visible = useMemo(() => filterDashboardSites(sites, alerts, search, filter, language, visits), [sites, alerts, search, filter, language, visits]);
  const amount = (value: number | null | undefined) => value == null ? "—" : new Intl.NumberFormat(language === "cs" ? "cs-CZ" : "en-GB",{style:"currency",currency:"USD",currencyDisplay:"code"}).format(value);
  const count = (value: number) => new Intl.NumberFormat(language === "cs" ? "cs-CZ" : "en-GB").format(value);
  const refresh = () => startRefresh(() => router.refresh());
  const alertText = (text: string) => {
    const failed = text.match(/^(\d+) nedoručených poptávek za 30 dní$/);
    if (failed) return ui("Undelivered enquiries: {0}",failed[1]);
    if (text === "Spuštěný web neměří (chybí GTM)") return ui("GTM container is missing");
    if (text === "Spuštěný web zakazuje vyhledávače (robots.txt)") return ui("Search indexing is blocked");
    const domain=text.match(/^Doména (.+) neodpovídá$/);
    if(domain)return ui("Domain {0} is not responding",domain[1]);
    return ui(text);
  };
  const filters: {key:WebsiteFilter;label:string;count:number}[] = [
    {key:"all",label:ui("All websites"),count:summary.total},
    {key:"attention",label:ui("Needs attention"),count:summary.attention},
    {key:"live",label:ui("Live"),count:summary.live},
    {key:"draft",label:ui("In preparation"),count:summary.draft},
  ];

  return <section className="space-y-4" data-cms-portfolio>
      <header className="cms-title-row">
        <h1 className="cms-page-heading"><ShieldCheck aria-hidden />{t("Portfolio webů", "Website portfolio")}</h1>
        <div className="flex gap-2">
          <Link href="/admin" className={cn(buttonVariants({variant:"outline",size:"sm"}),"h-9 bg-background")}><Settings2 className="size-4"/>{ui("User administration")}</Link>
          <Button variant="outline" size="sm" className="hidden h-9 bg-background sm:inline-flex" onClick={refresh} disabled={refreshing}><RefreshCw aria-hidden className={cn("size-4",refreshing && "animate-spin")}/>{ui("Refresh")}</Button>
        </div>
      </header>

      {error ? <section role="alert" className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-destructive/20 bg-background p-6">
        <div className="flex items-start gap-3"><CircleAlert className="mt-0.5 size-5 shrink-0 text-destructive"/><div><h2 className="font-medium">{ui("The overview could not be loaded.")}</h2><p className="mt-1 text-sm text-muted-foreground"><ErrorText text={error}/></p></div></div>
        <Button variant="outline" onClick={refresh} disabled={refreshing}>{ui("Try again")}</Button>
      </section> : <>
        <section aria-label={ui("Portfolio summary")} className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
          <StatCard label={ui("Websites")} value={count(summary.total)} note={ui("Live: {0}",summary.live)}/>
          <StatCard label={ui("Enquiries in 30 days")} value={count(summary.enquiries30)} note={ui("Last 7 days: {0}",count(summary.enquiries7))}/>
          <StatCard label={ui("Websites needing attention")} value={<span className={summary.attention ? "text-amber-600 dark:text-amber-400" : "text-brand-text"}>{count(summary.attention)}</span>} note={summary.failed30 ? ui("Undelivered enquiries: {0}",count(summary.failed30)) : ui("No failed deliveries")}/>
          <StatCard label={ui("AI this month")} value={amount(summary.spend)} note={summary.spend == null ? ui("Cost data is unavailable") : ui("Across all websites")}/>
        </section>

        {groups.length > 0 && <details className="cms-panel">
          <summary className="cursor-pointer px-3 py-2 text-sm font-medium">{ui("Needs attention")} <span className="text-xs text-muted-foreground">· {ui("websites: {0}",groups.length)}</span></summary>
          <div className={cn("grid gap-px overflow-hidden rounded-b-2xl bg-border/50 md:grid-cols-2",groups.length>2&&"xl:grid-cols-3")}>{groups.map(group=><div key={group.slug} className="flex gap-3 bg-background p-5 last:rounded-b-2xl">
            <span className={cn("mt-0.5 size-2 shrink-0 rounded-full",group.level==="error"?"bg-rose-500":"bg-amber-400")}/>
            <div className="min-w-0 flex-1"><Link href={websitePath(group.slug)} className="text-sm font-semibold hover:text-brand-text">{group.name}<ArrowUpRight className="ml-1 inline size-3.5 text-muted-foreground"/></Link><ul className="mt-2 space-y-1.5">{group.alerts.map((alert,index)=><li key={index} className={cn("text-xs leading-5",alert.level==="error"?"text-rose-600 dark:text-rose-400":"text-muted-foreground")}>{alertText(alert.text)}</li>)}</ul></div>
          </div>)}</div>
        </details>}
        <div className="cms-tabs cms-portfolio-filters" role="group" aria-label={ui("Filter websites")}>{filters.map(item=><button className="shrink-0 whitespace-nowrap" key={item.key} type="button" aria-pressed={filter===item.key} onClick={()=>setFilter(item.key)}>{item.label}</button>)}</div>
        <div className="flex gap-2">
          <div className="relative w-full min-w-0 max-w-[385px]"><Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"/><Input value={search} onChange={event=>setSearch(event.target.value)} placeholder={ui("Search name or domain…")} aria-label={ui("Search name or domain…")} className="h-10 pl-9 pr-8"/>{search&&<button type="button" aria-label={ui("Clear search")} onClick={()=>setSearch("")} className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"><X className="size-3.5"/></button>}</div>
          <Button variant="outline" size="icon" className="size-10 shrink-0 sm:hidden" aria-label={ui("Refresh")} title={ui("Refresh")} onClick={refresh} disabled={refreshing}><RefreshCw aria-hidden className={cn("size-4",refreshing && "animate-spin")}/></Button>
        </div>
        {filter !== "attention" && visible.length > 1 && <p className="px-1 text-xs text-muted-foreground">
          {t("Nejčastěji otevírané v tomto prohlížeči, ostatní podle poptávek za 30 dní", "Most opened in this browser, then by enquiries in the last 30 days")}
        </p>}
        <section className="cms-well" aria-label={ui("Websites")}>
          <div className="cms-table">
          <div data-cms-table-head className="grid grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] items-center gap-2 px-3 py-2 text-[13px] font-semibold sm:hidden"><span>{ui("Website")}</span><span>{ui("Status")}</span></div>
          <div data-cms-table-head className="hidden grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)_minmax(0,.65fr)_minmax(0,1fr)_minmax(0,.8fr)_7rem] items-center gap-3 px-4 py-3 text-[13px] font-semibold lg:grid"><span>{ui("Website")}</span><span>{ui("Status")}</span><span>{ui("Enquiries")}</span><span>{ui("Analytics")}</span><span>{ui("Checklist")}</span><span className="sr-only">{ui("Actions")}</span></div>
          <ul className="divide-y divide-border/60">{visible.map(site=>{
            const open=expanded===site.slug;
            const missing=site.checks.filter(check=>check.state==="todo").length;
            const siteAlerts=alerts.filter(alert=>alert.slug===site.slug);
            const live=site.status==="live";
            const status=live?ui("Live"):site.status==="paused"?ui("Paused"):site.status==="draft"?ui("In preparation"):site.status;
            const toolLinks: [string,string|null|undefined][] = [[ui("Website"),site.links.site],[ui("Preview"),site.links.preview],["GA4",site.links.ga4],["GTM",site.links.gtm],["Search Console",site.links.gsc]];
            return <li key={site.slug} className={cn("transition-colors",open&&"bg-muted/20")}>
              <div className="grid min-h-13 grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] items-center gap-2 px-3 py-2 sm:hidden">
                <div className="min-w-0"><Link className="block truncate text-[13px] font-semibold hover:underline" href={websitePath(site.slug)}>{site.name}</Link>
                  <a className="block truncate text-xs text-muted-foreground hover:underline" href={site.url} target="_blank" rel="noreferrer">{site.domain??site.slug}</a></div>
                <button type="button" aria-label={ui("Show details for {0}",site.name)} aria-expanded={open} aria-controls={open?`website-details-${site.slug}`:undefined}
                  className="flex min-h-8 min-w-0 items-center gap-1.5 rounded text-left text-xs hover:text-brand-text" onClick={()=>setExpanded(open?null:site.slug)}>
                  <span className={cn("size-1.5 shrink-0 rounded-full",live?"bg-emerald-500":"bg-muted-foreground")} aria-hidden />
                  <span className="min-w-0 flex-1 wrap-anywhere">{status}</span><ChevronDown aria-hidden className={cn("size-3.5 shrink-0",open&&"rotate-180")}/>
                </button>
              </div>
              <div className={cn("items-center gap-3 px-4 py-3 sm:grid lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)_minmax(0,.65fr)_minmax(0,1fr)_minmax(0,.8fr)_7rem]",open?"grid":"hidden")}>
                <div className="min-w-0"><h3 className="truncate text-[13px] font-semibold"><Link href={websitePath(site.slug)} className="hover:text-brand-text hover:underline">{site.name}</Link></h3><a href={site.url} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex max-w-full items-center gap-1 text-xs text-muted-foreground hover:text-foreground"><span className="truncate">{site.domain??site.slug}</span><ArrowUpRight className="size-3 shrink-0"/></a></div>
                <div className="flex items-center justify-between gap-2 lg:block"><span className={cn("inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-medium",live?"bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300":site.status==="paused"?"bg-muted text-muted-foreground":"bg-sky-50 text-sky-700 dark:bg-sky-950 dark:text-sky-300")}><span className={cn("size-1.5 rounded-full",live?"bg-emerald-500":site.status==="paused"?"bg-muted-foreground":"bg-sky-500")}/>{status}</span><p className={cn("text-[11px] leading-5 lg:mt-1",siteAlerts.some(alert=>alert.level==="error")?"text-rose-600 dark:text-rose-400":"text-muted-foreground")}>{site.leads.failed30?<>{t("Nedoručeno","Undelivered")} <EnquiryCount site={site} metric="failed30" overview={websitePath(site.slug)} label={t("Nedoručeno","Undelivered")}/></>:live&&site.reachable===false?ui("Website not responding"):ui("Deployed: {0}",formatDate(site.lastDeployAt,language))}</p></div>
                <div className="grid grid-cols-2 items-center gap-3 sm:grid-cols-3 lg:contents">
                  <div><span className="mb-1 block text-[10px] uppercase tracking-wide text-muted-foreground lg:hidden">{ui("Enquiries")}</span><span className="text-sm font-semibold tabular-nums"><EnquiryCount site={site} metric="last30" overview={websitePath(site.slug)} label={ui("30 days")}/></span><span className="ml-1 text-[10px] text-muted-foreground">{ui("30 days")}</span><p className="mt-1 text-[11px] text-muted-foreground">{t("7 dní", "7 days")} · <EnquiryCount site={site} metric="last7" overview={websitePath(site.slug)} label={t("7 dní","7 days")}/></p></div>
                  <div><span className="mb-1 block text-[10px] uppercase tracking-wide text-muted-foreground lg:hidden">{ui("Analytics")}</span><div className="flex flex-wrap gap-1">{([['GTM',site.measurement.gtm],['GA4',site.measurement.ga4],['GSC',site.measurement.gsc]] as const).map(([label,ready])=><span key={label} title={ready?ui("Connected: {0}",label):ui("Not connected: {0}",label)} className={cn("inline-flex items-center gap-0.5 rounded border px-1 py-0.5 text-[10px] font-medium",ready?"border-border text-muted-foreground":"border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-300")}><span className="sr-only">{ready?ui("Connected"):ui("Not connected")}</span>{ready?<Check className="size-2.5"/>:<X className="size-2.5"/>}{label}</span>)}</div></div>
                  <div className="col-span-2 flex items-center justify-between gap-2 sm:col-span-1 lg:block"><button type="button" aria-label={ui("Show details for {0}",site.name)} aria-expanded={open} aria-controls={open?`website-details-${site.slug}`:undefined} onClick={()=>setExpanded(open?null:site.slug)} className="hidden min-h-8 items-center gap-1 rounded-md text-xs text-muted-foreground hover:text-foreground sm:inline-flex">{missing?<><span className="size-1.5 rounded-full bg-amber-400"/>{ui("To complete: {0}",missing)}</>:<><CircleCheck className="size-3.5 text-brand-text"/>{ui("Complete")}</>}<ChevronDown className={cn("ml-1 size-3.5 transition-transform",open&&"rotate-180")}/></button><Link href={websitePath(site.slug)} className={cn(buttonVariants({variant:"outline",size:"sm"}),"lg:hidden")}>{ui("Manage")}<ArrowRight className="size-3.5"/></Link></div>
                </div>
                <Link href={websitePath(site.slug)} aria-label={ui("Manage {0}",site.name)} className={cn(buttonVariants({variant:"outline",size:"sm"}),"hidden justify-between text-xs lg:inline-flex")}>{ui("Manage")}<ArrowRight className="size-3.5"/></Link>
              </div>
              {open&&<div id={`website-details-${site.slug}`} className="grid gap-6 border-t border-border/60 bg-muted/30 p-5 md:grid-cols-[1.4fr_1fr] md:gap-10 md:px-8 md:py-6">
                <div><h4 className="mb-4 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{ui("Website checklist")}</h4><SiteChecklist checks={site.checks} language={language}/></div>
                <div><h4 className="mb-4 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{ui("Tools and operations")}</h4><div className="flex flex-wrap gap-2">{toolLinks.filter((item):item is [string,string]=>Boolean(item[1])).map(([label,href])=><a key={label} href={href} target="_blank" rel="noopener noreferrer" className={cn(buttonVariants({variant:"outline",size:"xs"}),"bg-background")}>{label}<ArrowUpRight className="size-3"/></a>)}</div><dl className="mt-5 space-y-3 text-xs"><div className="flex justify-between gap-4"><dt className="text-muted-foreground">{ui("Deployed")}</dt><dd>{formatDate(site.lastDeployAt,language)}</dd></div><div className="flex justify-between gap-4"><dt className="text-muted-foreground">{ui("AI this month")}</dt><dd className="tabular-nums">{amount(site.aiSpendMonthUsd)}</dd></div><div className="flex justify-between gap-4"><dt className="text-muted-foreground">{ui("Analytics access")}</dt><dd>{site.measurement.clientAccess}</dd></div></dl>{site.openRequest&&<div className="mt-4 rounded-lg border bg-background p-3 text-xs"><p className="flex items-center gap-1.5 font-medium"><Activity className="size-3.5"/>{ui("An update is in progress")}</p>{site.openRequest.previewUrl&&<a href={site.openRequest.previewUrl} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex items-center gap-1 text-brand-text hover:underline">{ui("Open preview")}<ArrowUpRight className="size-3"/></a>}</div>}</div>
              </div>}
            </li>;
          })}</ul>
          {!visible.length&&<div className="flex flex-col items-center px-6 py-14 text-center"><Globe2 className="mb-4 size-8 text-muted-foreground/50"/><h3 className="text-sm font-medium">{sites.length?ui("No websites match your filters."):ui("No websites available yet.")}</h3>{sites.length>0&&<Button variant="ghost" size="sm" className="mt-3" onClick={()=>{setSearch("");setFilter("all");}}>{ui("Reset filters")}</Button>}</div>}
          </div>
          <footer className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs text-muted-foreground"><span aria-live="polite">{ui("Showing {0} of {1} websites",visible.length,sites.length)}</span><span className="inline-flex items-center gap-1"><Clock3 className="size-3"/>{ui("Website check interval: {0} min",Math.round(checkedForSeconds/60)||5)}</span></footer>
        </section>
      </>}
  </section>;
}
