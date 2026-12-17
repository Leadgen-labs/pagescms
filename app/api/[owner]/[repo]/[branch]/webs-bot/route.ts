import { callWebsBot } from "@/lib/webs/bot";
import { getToken } from "@/lib/token";
import { createHttpError, toErrorResponse } from "@/lib/api-error";
import { requireApiUserSession } from "@/lib/session-server";

/**
 * Chat s botem agentury webs (úprava instance). Ověří přihlášení a přístup
 * k repu a požadavek podepíše pro bota (WEBS_BOT_URL, WEBS_BOT_SECRET =
 * CMS_CHAT_SECRET bota). Bez nich je chat vypnutý (404).
 *
 * POST /api/[owner]/[repo]/[branch]/webs-bot
 *   { op: "poll" } | { op: "send", text } | { op: "action", action, value }
 *
 * Requires authentication.
 */

export async function POST(
  request: Request,
  context: { params: Promise<{ owner: string, repo: string, branch: string }> }
) {
  try {
    const params = await context.params;
    const sessionResult = await requireApiUserSession();
    if ("response" in sessionResult) return sessionResult.response;
    const user = sessionResult.user;

    const raw = await request.text();
    if (raw.length > 840000) throw createHttpError("Příloha je příliš velká.", 413);
    const data = JSON.parse(raw || "null");
    if (!["archive","restore","prepareArticle","publishArticle","poll", "send", "action", "available", "pages", "settings", "save", "suggest", "forget", "annotate", "screenshot", "credit", "creditStatus", "editLimit"].includes(data?.op)) throw createHttpError("Neplatná operace.", 400);
    if (["credit", "creditStatus", "editLimit"].includes(data.op) && !user.emailVerified) throw createHttpError("Ověřte svůj e-mail.", 403);
    const permission = data.op === "suggest" || data.op === "available" ? "edit" : "manage";
    const { token } = await getToken(user, params.owner, params.repo, permission);
    if (!token) throw createHttpError("Token not found", 401);
    if (!user.email) throw createHttpError("Účet nemá e-mail.", 403);

    const { status, data: json } = await callWebsBot("/cms/chat", {
      ...(data.op === "credit" && data.billing ? {billing:data.billing,branch:params.branch} : {}),
      ...(data.op === "save" ? { settings: data.settings } : {}),
      ...(data.op === "suggest" ? { suggestion: data.suggestion } : {}),
      ...(["archive","restore","forget"].includes(data.op) ? { conversation: data.conversation } : {}),
      ...(data.op === "send" && typeof data.research==="string" ? { research:data.research } : {}),
      ...(data.op === "send" && data.image ? { image: data.image } : {}),
      ...(data.op === "send" && data.annotation === true ? {annotation:true} : {}),
      ...(["send","annotate"].includes(data.op) && data.page ? { page: data.page } : {}),
      ...(typeof data.thread === "string" ? { thread: data.thread } : {}),
      repo: `${params.owner}/${params.repo}`,
      email: user.email,
      op: data.op,
      ...(typeof data.text === "string" ? { text: data.text.slice(0, 8000) } : {}),
      ...(typeof data.action === "string" ? { action: data.action } : {}),
      ...(typeof data.value === "string" ? { value: data.value } : {}),
    });
    if (status !== 200) throw createHttpError(json?.error || "Bot teď neodpovídá, zkuste to prosím za chvíli.", status);
    return Response.json({ status: "success", data: json }, { headers: { "cache-control": "no-store" } });
  } catch (error: any) {
    console.error(error);
    return toErrorResponse(error);
  }
}
