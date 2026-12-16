import { createHttpError, toErrorResponse } from "@/lib/api-error";
import { hasAppOrigin } from "@/lib/base-url";
import { requireApiUserSession } from "@/lib/session-server";
import { getToken } from "@/lib/token";
import { createOctokitInstance } from "@/lib/utils/octokit";
import { callWebsBot } from "@/lib/webs/bot";
import { requiresVisualPageDraft } from "@/lib/webs/visual-page";

export async function POST(
  request: Request,
  context: { params: Promise<{ owner: string; repo: string; branch: string }> },
) {
  try {
    if (!hasAppOrigin(request)) throw createHttpError("Neplatný původ požadavku.", 403);
    const session = await requireApiUserSession();
    if ("response" in session) return session.response;
    const { owner, repo, branch } = await context.params;
    const body = await request.json().catch(() => null);
    if (typeof body?.path !== "string" || typeof body?.command?.op !== "string") {
      throw createHttpError("Neplatný požadavek.", 400);
    }
    if (!requiresVisualPageDraft(owner, repo, branch, body.path)) {
      return Response.json({ enabled: false }, { headers: { "cache-control": "no-store" } });
    }
    const { token, source, role } = await getToken(session.user, owner, repo, "edit");
    if (role && !["load", "save", "photo", "submit", "retry", "revise", "new"].includes(body.command.op)) throw createHttpError("Invalid editor action.", 403);
    if (!token || !session.user.email) throw createHttpError("K tomuto webu nemáte přístup.", 403);
    if (source === "user") {
      const { data: repository } = await createOctokitInstance(token).rest.repos.get({ owner, repo });
      if (!repository.permissions?.push) throw createHttpError("K úpravám tohoto webu nemáte oprávnění.", 403);
    }
    const { status, data } = await callWebsBot<Record<string, unknown>>("/cms/visual-page", {
      repo: `${owner}/${repo}`, email: session.user.email, path: body.path, command: body.command,
    });
    return Response.json({ ...data, enabled: true }, { status, headers: { "cache-control": "no-store" } });
  } catch (error) {
    return toErrorResponse(error);
  }
}
