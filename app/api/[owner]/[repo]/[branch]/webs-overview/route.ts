import { getToken } from "@/lib/token";
import { hasAppOrigin } from "@/lib/base-url";
import { createHttpError, toErrorResponse } from "@/lib/api-error";
import { requireApiUserSession } from "@/lib/session-server";
import { hasAdminAccess } from "@/lib/admin";
import { callWebsBot } from "@/lib/webs/bot";
import { canReadSiteOverview } from "@/lib/webs/overview-access";

/**
 * Stav webu pro úvodní stránku administrace (POST, bez těla). Ověří přihlášení
 * a přístup k repu a předá podepsané oprávnění jen pro tento přehled. Správce agentury
 * (ADMIN_EMAILS) vidí přehled každého webu.
 */
export const dynamic = "force-dynamic";
export async function POST(request: Request, context: { params: Promise<{ owner: string; repo: string; branch: string }> }) {
  try {
    if (!hasAppOrigin(request)) throw createHttpError("Neplatný původ požadavku.", 403);
    const session = await requireApiUserSession();
    if ("response" in session) return session.response;
    const params = await context.params;
    const access = await getToken(session.user, params.owner, params.repo);
    if (access.role && new URL(request.url).searchParams.get("view") !== "navigation") {
      throw createHttpError("Website manager access required.", 403);
    }
    if (!session.user.email) throw createHttpError("Účet nemá e-mail.", 403);
    const { status, data } = await callWebsBot("/cms/overview", {
      op: new URL(request.url).searchParams.get("view") === "navigation" ? "navigation" : "site",
      repo: `${params.owner}/${params.repo}`,
      email: session.user.email,
      admin: hasAdminAccess(session.user),
      repositoryAccess: await canReadSiteOverview(session.user, params.owner, params.repo, access),
    });
    return Response.json(data, { status, headers: { "cache-control": "no-store" } });
  } catch (error) {
    return toErrorResponse(error);
  }
}
