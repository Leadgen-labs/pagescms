import { callWebsBot } from "@/lib/webs/bot";
import { getToken } from "@/lib/token";
import { createHttpError, toErrorResponse } from "@/lib/api-error";
import { requireApiUserSession } from "@/lib/session-server";
import { db } from "@/db";
import { clientInvitationTable } from "@/db/schema";
import { and, eq, sql } from "drizzle-orm";

async function creditBillingProfile(owner: string, repo: string) {
  const [record] = await db.select({
    name: clientInvitationTable.company,
    address: clientInvitationTable.address,
    ico: clientInvitationTable.registration,
    dic: clientInvitationTable.vat,
    country: clientInvitationTable.billingCountry,
  }).from(clientInvitationTable).where(and(
    eq(sql`lower(${clientInvitationTable.owner})`,owner.toLowerCase()),
    eq(sql`lower(${clientInvitationTable.repo})`,repo.toLowerCase()),
  )).limit(1);
  if (!record) return undefined;
  const name=record.name.trim().slice(0,140);
  const ico=record.ico.trim();
  const dic=record.dic.trim().toUpperCase();
  const address=record.address.trim().match(/^(.{3,140})[,\n]+\s*(\d{3} ?\d{2})\s+([^,\n]{2,100})(?:,\s*(?:CZ|Česko|Česká republika))?$/i);
  return {
    ...(name ? {name} : {}),
    ...(/^\d{8}$/.test(ico) ? {ico} : {}),
    ...(/^CZ\d{8,10}$/.test(dic) ? {dic} : {}),
    ...(/^[A-Z]{2}$/.test(record.country??"") ? {country:record.country} : {}),
    ...(address ? {street:address[1].trim(),postal:address[2],city:address[3].trim()} : {}),
  };
}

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
    if (!["share","unshare","archive","restore","prepareArticle","publishArticle","poll", "send", "action", "available", "pages", "settings", "save", "suggest", "forget", "annotate", "screenshot", "credit", "creditStatus", "editLimit"].includes(data?.op)) throw createHttpError("Neplatná operace.", 400);
    if (["credit", "creditStatus", "editLimit"].includes(data.op) && !user.emailVerified) throw createHttpError("Ověřte svůj e-mail.", 403);
    const permission = data.op === "suggest" || data.op === "available" ? "edit" : "manage";
    const { token } = await getToken(user, params.owner, params.repo, permission);
    if (!token) throw createHttpError("Token not found", 401);
    if (!user.email) throw createHttpError("Účet nemá e-mail.", 403);

    const checkout = data.op === "credit"
      ? {billing:await creditBillingProfile(params.owner,params.repo),branch:params.branch}
      : {};
    const { status, data: json } = await callWebsBot("/cms/chat", {
      ...checkout,
      ...(data.op === "save" ? { settings: data.settings } : {}),
      ...(data.op === "suggest" ? { suggestion: data.suggestion } : {}),
      ...(["share","unshare","archive","restore","forget"].includes(data.op) ? { conversation: data.conversation } : {}),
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
