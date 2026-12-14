import Link from "next/link";
import type { SiteOverviewData } from "./site-checklist";

export const periods = ["last7", "last30", "failed24h", "failed7", "failed30"] as const;
type Metric = typeof periods[number];

export function EnquiryCount({ site, metric, overview, label }: {
  site: Pick<SiteOverviewData, "leads" | "leadsUntil">;
  metric: Metric;
  overview: string;
  label: string;
}) {
  const count = site.leads[metric];
  if (count == null) return <>—</>;
  if (!site.leadsUntil) return <>{count}</>;
  const period = metric === "failed24h" ? "24h" : metric.endsWith("7") ? "7d" : "30d";
  const params = new URLSearchParams({ period, until: site.leadsUntil });
  if (metric.startsWith("failed")) params.set("status", "delivery_error");
  const path = overview.replace(/\/prehled$/, "");
  return <Link href={`${path}/submissions?${params}`} prefetch={false}
    aria-label={`${label} · ${count}`}
    className="inline-block min-w-6 rounded py-1 underline decoration-current/40 underline-offset-4 hover:decoration-current focus-visible:outline-2">
    {count}
  </Link>;
}
