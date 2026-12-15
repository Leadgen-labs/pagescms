import { hasAdminAccess } from "@/lib/admin";
import { createHttpError, toErrorResponse } from "@/lib/api-error";
import { hasAppOrigin } from "@/lib/base-url";
import { requireApiUserSession } from "@/lib/session-server";
import { callWebsBot } from "@/lib/webs/bot";
import { after } from "next/server";
import type { SiteOverviewData } from "@/components/webs/site-checklist";

type Summary = Pick<SiteOverviewData, "slug" | "name" | "domain" | "url" | "status" | "reachable"
  | "leads" | "leadsUntil" | "checks" | "lastDeployAt">;

const ttl = 60_000;
let cached: { sites: Summary[]; expiresAt: number } | undefined;
let pending: Promise<Summary[]> | undefined;

async function loadPortfolio(email: string, refresh: boolean) {
  if (pending) return pending;
  if (!refresh && cached && cached.expiresAt > Date.now()) return cached.sites;

  // The signed admin operation returns the same portfolio to every administrator.
  // Only serve the cache after checking the current session's admin permission.
  pending = (async () => {
    const { status, data } = await callWebsBot<{ sites?: SiteOverviewData[] }>("/cms/overview", {
      op: "all", email, admin: true,
    }, { preferWorker: true });
    if (status !== 200 || !Array.isArray(data?.sites)) {
      throw createHttpError("Údaje o webech se nepodařilo načíst.", 502);
    }
    const sites = data.sites.map(({ slug, name, domain, url, status, reachable, leads, leadsUntil, checks, lastDeployAt }) => ({
      slug, name, domain, url, status, reachable, leads, leadsUntil, checks, lastDeployAt,
    }));
    cached = { sites, expiresAt: Date.now() + ttl };
    return sites;
  })().finally(() => { pending = undefined; });
  return pending;
}

export async function POST(request: Request) {
  try {
    if (!hasAppOrigin(request)) throw createHttpError("Neplatný původ požadavku.", 403);
    const session = await requireApiUserSession();
    if ("response" in session) return session.response;
    if (!session.user.email || !hasAdminAccess(session.user)) {
      throw createHttpError("Přehled všech webů je jen pro správce.", 403);
    }
    const refresh = new URL(request.url).searchParams.get("refresh") === "1";
    if (!refresh && cached) {
      const { sites, expiresAt } = cached;
      if (expiresAt <= Date.now()) {
        const { email } = session.user;
        after(() => loadPortfolio(email, false).then(() => undefined, () => undefined));
      }
      return Response.json({ sites }, { headers: { "cache-control": "private, no-store" } });
    }
    const sites = await loadPortfolio(session.user.email, refresh);
    return Response.json({ sites }, { headers: { "cache-control": "private, no-store" } });
  } catch (error) {
    return toErrorResponse(error);
  }
}
