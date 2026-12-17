import { getToken } from "@/lib/token";
import { hasAppOrigin } from "@/lib/base-url";
import { createHttpError, toErrorResponse } from "@/lib/api-error";
import { requireApiUserSession } from "@/lib/session-server";
import { hasAdminAccess } from "@/lib/admin";
import { callWebsBot } from "@/lib/webs/bot";
import { canReadSiteOverview } from "@/lib/webs/overview-access";
import { getDnsRegistrar } from "@/lib/webs/dns-registrar";
import { checkLaunchDns } from "@/lib/webs/launch-dns-check";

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
    if (!["status", "check_dns", "price", "domain", "checkout", "portal", "portfolio_members", "portfolio_assign", "portfolio_remove"].includes(input?.op)) {
      throw createHttpError("Neplatný požadavek.", 400);
    }
    const manual = input.op === "check_dns";
    const op = manual ? "status" : input.op;
    const { status, data } = await callWebsBot("/api/mobilut/orders/cms", {
      op,
      domain: input?.domain,
      plan: input?.plan,
      member: input?.member,
      repo: `${owner}/${repo}`,
      branch,
      email: session.user.email,
      admin: hasAdminAccess(session.user),
    });
    const records = data.launch?.dnsSetup;
    if (op === "status" && status === 200 && ["paid", "dns"].includes(data.launch?.state)) {
      const [registrar, dnsCheck] = await Promise.all([
        records?.type === "NS" ? getDnsRegistrar(records.host) : null,
        manual ? checkLaunchDns(records) : null,
      ]);
      if (registrar) data.launch.dnsRegistrar = registrar;
      if (dnsCheck) data.dnsCheck = dnsCheck;
    }
    return Response.json(data, { status, headers: { "cache-control": "no-store" } });
  } catch (error) {
    return toErrorResponse(error);
  }
}
