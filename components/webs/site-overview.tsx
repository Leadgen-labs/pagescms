"use client";
import { ClientInvitation } from "@/components/client-invitation";
import { useUser } from "@/contexts/user-context";
import { isManagedWebsite } from "@/lib/authz-shared";
import { ui, useUi } from "@/components/use-ui";
import { useCallback, useEffect, useRef, useState } from "react";
import { EnquiryCount } from "./enquiry-count";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useConfig } from "@/contexts/config-context";
import { useLanguage } from "@/contexts/language-context";
import { useContentLanguage } from "@/contexts/use-content-language";
import { ManagementGuide, McpConnector } from "@/components/webs/management-guide";
import { SiteOverviewHeader } from "@/components/webs/site-overview-header";
import { MobilutLaunch } from "@/components/webs/mobilut-launch";
import { Button } from "@/components/ui/button";
import { requestLabel, SiteChecklist, type SiteOverviewData } from "@/components/webs/site-checklist";
import { ArrowUpRight, Eye, Inbox, MessageSquare, Plus, RefreshCw } from "lucide-react";
import { getRootActions } from "@/lib/actions";
import { RepoActionButtons } from "@/components/repo/repo-action-buttons";
import { internalProjectPath, publicProjectPath } from "@/lib/project-url";
import { getSchemaByName } from "@/lib/schema";
import { resolveContentOperations } from "@/lib/operations";
import { openAnnotations, websiteUrl } from "@/lib/webs/site-navigation";

const englishStates: Record<string, string> = {live:"Live",draft:"Draft",paused:"Paused",collecting:"collecting requirements",queued:"queued",running:"in progress",preview:"preview awaiting your approval",awaiting_admin:"awaiting our team",deploying:"deploying",failed:"needs attention"};
export function SiteOverview({ checksOnly = false }: { checksOnly?: boolean } = {}) {
  const ui = useUi();
  const { user } = useUser();
  const { config, role } = useConfig();
  const { language, t } = useLanguage();
  const [site, setSite] = useState<SiteOverviewData | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const controller = useRef<AbortController | null>(null);
  const base = config ? `/${config.owner}/${config.repo}/${encodeURIComponent(config.branch)}` : "";
  const pathname = internalProjectPath(usePathname());
  const load = useCallback(async () => {
    if (!base || role) return;
    controller.current?.abort();
    const pending = new AbortController();
    controller.current = pending;
    setBusy(true); setError("");
    try {
      const res = await fetch(`/api${base}/webs-overview`, { method: "POST", cache: "no-store", signal: pending.signal });
      const data = await res.json();
      if (!res.ok) throw Error(data.error || data.message || "Přehled se nepodařilo načíst.");
      if (!data.site?.checks || !data.site?.leads || !data.site?.measurement || !data.site?.links) throw Error(ui("Server vrátil neúplná data."));
      if (!pending.signal.aborted) setSite(data.site);
    } catch (e) { if (!pending.signal.aborted) setError((e as Error).message); }
    finally { if (!pending.signal.aborted) setBusy(false); }
  }, [base, ui, role]);
  useEffect(() => { setSite(null); void load(); return () => controller.current?.abort(); }, [load]);
  const republish = getRootActions(config?.object).filter(action => action.name === "publikovat");
  const blogNames: string[] = (config?.object.content ?? []).filter((item: {name?: string;type?: string}) => item.type === "collection" && /^blog-[a-z]{2}(?:-[a-z]{2})?$/.test(item.name ?? "")).map((item:{name:string})=>item.name);
  const pagesNames: string[] = (config?.object.content ?? []).filter((item: {name?: string;type?: string}) => item.type === "collection" && /^redakcni-stranky-[a-z]{2}(?:-[a-z]{2})?$/.test(item.name ?? "")).map((item:{name:string})=>item.name);
  const { active: contentLanguage } = useContentLanguage(base, pathname, [...new Set([...blogNames.map(name=>name.slice(5)), ...pagesNames.map(name=>name.slice(17))])]);
  const blog = blogNames.includes("blog-"+contentLanguage) ? "blog-"+contentLanguage : blogNames[0];
  const blogSchema = blog && getSchemaByName(config?.object,blog);
  const canWrite = Boolean(blogSchema && resolveContentOperations({schema:blogSchema}).create);
  const inputNames = (config?.object.content ?? []) as { type: string; name: string }[];
  const pageLocale = inputNames.some(item => item.type === "file" && item.name.startsWith("stranka-" + contentLanguage + "-")) || pagesNames.includes("redakcni-stranky-" + contentLanguage)
    ? contentLanguage : pagesNames[0]?.slice(17);
  const pagesPath = pageLocale && publicProjectPath(`${base}/pages/${pageLocale}`);
  const openChecks = site?.checks.filter(check => check.state !== "done") ?? [];
  const doneChecks = site?.checks.filter(check => check.state === "done") ?? [];
  const liveHref = websiteUrl(site?.links.site)?.href;
  const previewHref = websiteUrl(site?.links.preview)?.href;
  const links = site ? [
    {label:t("Otevřít web","Open website"),href:liveHref,tip:t("Veřejná verze webu","Public website"),icon:ArrowUpRight},
    {label:t("Náhled","Preview"),href:previewHref !== liveHref ? previewHref : null,tip:t("Náhledové nasazení","Preview deployment"),icon:Eye},
    ...(site.measurement.clientAccess ? [
      {label:"GA4",href:site.links.ga4,tip:"Google Analytics 4"},
      {label:"GTM",href:site.links.gtm,tip:"Google Tag Manager"},
      {label:"GSC",href:site.links.gsc,tip:"Google Search Console"},
    ] : []),
  ].filter(link=>websiteUrl(link.href)) : [];
  return <section lang={language} className="cms-site-overview" data-site-overview data-checks-only={checksOnly || undefined}>
    <SiteOverviewHeader title={checksOnly ? t("Stav webu", "Website status") : site?.name ?? t("Přehled webu", "Website overview")}>
        {!checksOnly && user?.isAdmin && config && isManagedWebsite(config.owner, config.repo) &&
          <ClientInvitation key={base} owner={config.owner} repo={config.repo} />}
        {!checksOnly && canWrite && <Button asChild size="sm"><Link href={publicProjectPath(`${base}/collection/${encodeURIComponent(blog)}/new`)}><Plus aria-hidden="true" />{t("Nový článek","New article")}</Link></Button>}
        {!role && !checksOnly && config && republish.length > 0 && <RepoActionButtons actions={republish} owner={config.owner} repo={config.repo} refName={config.branch} contextType="repo" />}
        {!checksOnly && links.map(link => {
          const Icon = "icon" in link && link.icon ? link.icon : ArrowUpRight;
          return <Button asChild key={link.label} variant="outline">
            <a href={link.href ?? undefined} target="_blank" rel="noreferrer" title={link.tip}><Icon aria-hidden />{link.label}</a>
          </Button>;
        })}
        {!role && <Button type="button" size="icon-sm" variant="ghost" disabled={busy} title={t("Obnovit přehled","Refresh overview")} aria-label={t("Obnovit přehled","Refresh overview")} onClick={() => void load()}><RefreshCw aria-hidden /></Button>}
        {checksOnly && <Button asChild size="sm" variant="outline"><Link href={publicProjectPath(base)}>{t("Zpět na přehled", "Back to overview")}</Link></Button>}
    </SiteOverviewHeader>
    {error && <div role="alert" className="rounded-xl border border-destructive/40 bg-destructive/5 p-4 text-sm"><p className="font-medium">{t("Přehled se nepodařilo načíst.", "Could not load the overview.")}</p><p className="mt-1 text-muted-foreground">{t(error, "Please refresh and try again. If the problem continues, contact your administrator.")}</p><p className="mt-2 text-muted-foreground">{t("Návod níže i úpravy obsahu v menu můžete používat dál.", "You can still use the guide below and edit content from the menu.")}</p></div>}
    {busy && !site && <p role="status" className="rounded-xl border p-5 text-sm text-muted-foreground">{t("Načítáme stav webu a poptávky…", "Loading website status and enquiries…")}</p>}
    {checksOnly && !role && base && <MobilutLaunch key={base} base={base} statusOnly />}
    {site && checksOnly && <div className="cms-well"><section className="cms-panel space-y-4 p-5">
      {openChecks.length > 0 && <SiteChecklist language={language} checks={openChecks} />}
      {doneChecks.length > 0 && <details>
        <summary className="mb-3 cursor-pointer text-sm font-medium">{t("Hotové kontroly","Completed checks")} ({doneChecks.length})</summary>
        <SiteChecklist language={language} checks={doneChecks} />
      </details>}
      {site.checks.length === 0 && <p className="text-sm text-muted-foreground">{t("Žádné kontroly.","No checks.")}</p>}
    </section></div>}
    {!checksOnly && <div className="cms-overview-grid">
      <McpConnector guideHref={publicProjectPath(`${base}/mcp-server`)} />
      {site && <>

      <div className="cms-well"><section className="cms-panel cms-overview-panel"><h2 className="mb-3 font-semibold">{t("Poptávky", "Enquiries")}</h2><dl className="grid grid-cols-3 gap-2">
        {[ [t("7 dní", "7 days"),site.leads.last7], [t("30 dní", "30 days"),site.leads.last30], [t("Nedoručeno", "Undelivered"),site.leads.failed30] ].map(([label, count], i) => <div key={label} className="cms-overview-metric"><dt className="wrap-anywhere">{label}</dt><dd className={`mt-1 text-xl font-semibold tabular-nums ${i === 2 && count ? "text-destructive" : ""}`}><EnquiryCount site={site} metric={i === 0 ? "last7" : i === 1 ? "last30" : "failed30"} overview={publicProjectPath(base)} label={String(label)}/></dd></div>)}
      </dl><Button asChild variant="outline" className="mt-3"><Link href={publicProjectPath(`${base}/submissions`)}><Inbox aria-hidden />{t("Přijaté poptávky", "Received enquiries")}</Link></Button></section></div>
      <div className="cms-well"><section className="cms-panel cms-overview-panel space-y-3">
        <h2 className="font-semibold">{t("Rozpracovaná úprava", "Change in progress")}</h2>
        <p className="text-[13px]">{site.openRequest ? (language === "en" ? englishStates : requestLabel)[site.openRequest.state]?.replace(/^./u, letter => letter.toLocaleUpperCase(language)) ?? site.openRequest.state : t("Žádná rozpracovaná úprava.","No changes in progress.")}</p>
        <div className="flex flex-wrap gap-2">
          {websiteUrl(site.openRequest?.previewUrl) && <Button asChild variant="outline" size="sm"><a href={site.openRequest?.previewUrl ?? undefined} target="_blank" rel="noreferrer"><ArrowUpRight aria-hidden />{t("Otevřít náhled úpravy","Open change preview")}</a></Button>}
          {site.openRequest && <Button type="button" variant="outline" onClick={() => openAnnotations()}><MessageSquare aria-hidden />{t("Anotace", "Annotations")}</Button>}
        </div>
      </section></div>
      </>}
      {role ? <section className="cms-panel cms-overview-wide space-y-3 p-5">
        <h2 className="font-semibold">{role === "reader" ? t("Čtenář", "Reader") : t("Editor", "Editor")}</h2>
        <p>{role === "reader" ? t("Obsah webu si můžete prohlížet.", "You can view website content.") : t("Můžete upravovat a zveřejňovat stránky, články a média. Mazání je vyhrazeno správcům.", "You can edit and publish pages, articles and media. Only managers can delete them.")}</p>
        <div className="flex flex-wrap gap-2">{blog && <Button asChild variant="outline"><Link href={publicProjectPath(base + "/collection/" + blog)}>{t("Články","Articles")}</Link></Button>}
        {pagesPath && <Button asChild variant="outline"><Link href={pagesPath}>{t("Stránky","Pages")}</Link></Button>}</div>
      </section> : <ManagementGuide articlesHref={blog ? publicProjectPath(`${base}/collection/${blog}`) : undefined} pagesHref={pagesPath} />}
      {site?.checks.some(check => check.state === "todo") && <section className="cms-panel cms-overview-wide p-4 text-sm">
        <Link className="underline" href={publicProjectPath(`${base}/stav-webu`)}>{t("Stav webu", "Website status")} · {site.checks.filter(check=>check.state==="todo").length} {t("k doplnění","to review")}</Link>
      </section>}
    </div>}
    {!checksOnly && site?.portfolioBilling ? <section className="cms-panel space-y-1 p-5">
      <h2 className="font-semibold">{t(`Portfolio ${site.portfolioBilling.name}`, `${site.portfolioBilling.name} portfolio`)}</h2>
      <p className="text-sm">{t(`${site.portfolioBilling.amountCzk} Kč měsíčně za celé portfolio`, `CZK ${site.portfolioBilling.amountCzk} per month for the whole portfolio`)}</p>
      <p className="text-sm text-muted-foreground">{t("Inkaso je vypnuté. Weby zůstávají v provozu.", "Collection is disabled. Websites stay online.")}</p>
    </section> : !checksOnly && site && <MobilutLaunch key={base} base={base} />}
  </section>;
}
