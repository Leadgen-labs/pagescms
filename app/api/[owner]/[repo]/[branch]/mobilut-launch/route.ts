import { getToken } from "@/lib/token";
import { hasAppOrigin } from "@/lib/base-url";
import { createHttpError, toErrorResponse } from "@/lib/api-error";
import { requireApiUserSession } from "@/lib/session-server";
import { hasAdminAccess } from "@/lib/admin";
import { callWebsBot } from "@/lib/webs/bot";
import { canReadSiteOverview } from "@/lib/webs/overview-access";
import { getDnsRegistrar } from "@/lib/webs/dns-registrar";

export async function POST(request: Request, context: { params: Promise<{ owner: string; repo: string; branch: string }> }) {
  try {
    if (!hasAppOrigin(request)) throw createHttpError("Neplatný původ požadavku.", 403);
    const session = await requireApiUserSession();
    if ("response" in session) return session.response;
    const { owner, repo, branch } = await context.params;
    if (!session.user.email) throw createHttpError("Účet nemá e-mail.", 403);
    const access = await getToken(session.user, owner, repo, "manage");
    if (!await canReadSiteOverview(session.user, owner, repo, access)) {
      throw createHttpError("K tomuto webu nemáte přístup.", 403);
    }
    const raw = await request.text();
    if (raw.length > 2000) throw createHttpError("Požadavek je příliš dlouhý.", 413);
    let input;
    try { input = JSON.parse(raw); } catch { throw createHttpError("Neplatný požadavek.", 400); }
    if (!["status", "price", "domain", "checkout", "portal", "portfolio_members", "portfolio_assign", "portfolio_remove"].includes(input?.op)) {
      throw createHttpError("Neplatný požadavek.", 400);
    }
    const { status, data } = await callWebsBot("/api/mobilut/orders/cms", {
      op: input?.op,
      domain: input?.domain,
      plan: input?.plan,
      member: input?.member,
      repo: `${owner}/${repo}`,
      branch,
      email: session.user.email,
      admin: hasAdminAccess(session.user),
    });
    const records = data.launch?.dnsSetup;
    if (input.op === "status" && status === 200 && records?.type === "NS" &&
      ["paid", "dns"].includes(data.launch?.state)) {
      data.launch.dnsRegistrar = await getDnsRegistrar(records.host);
    }
    return Response.json(data, { status, headers: { "cache-control": "no-store" } });
  } catch (error) {
    return toErrorResponse(error);
  }
}
