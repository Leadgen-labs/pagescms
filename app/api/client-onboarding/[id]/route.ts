import { z } from "zod";
import { and, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { clientInvitationTable as invites, collaboratorTable } from "@/db/schema";
import { hasAppOrigin } from "@/lib/base-url";
import { clientSession, isPaidClientLaunch } from "@/lib/client-onboarding";
import { collaboratorMatchesInvite } from "@/lib/collaborator-access";
import { verifyWebsiteInstallation } from "@/lib/project-access";
import { publicProjectPath } from "@/lib/project-url";
import { callWebsBot } from "@/lib/webs/bot";
import { requireApiUserSession } from "@/lib/session-server";
import { toErrorResponse } from "@/lib/api-error";

const requestSchema = z.object({
  op: z.enum(["status", "domain", "checkout"]),
  domain: z.string().max(253).optional(),
  plan: z.enum(["standard", "recovery"]).optional(),
  paymentReturn: z.boolean().optional(),
  tier: z.enum(["self", "portfolio", "managed"]).optional(),
  interval: z.enum(["month", "year"]).optional(),
  expectedAmount: z.number().int().positive().optional(),
});

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!hasAppOrigin(request)) return new Response(null, { status: 403 });
  const session = await requireApiUserSession();
  if ("response" in session) return session.response;
  const { id } = await params;
  const { invite, user } = await clientSession(id, session.user);
  if (!invite) return Response.json({ error: "not_found" }, { status: 404 });

  const base = `/${invite.owner}/${invite.repo}/main`;
  const adminUrl = publicProjectPath(base + "/stav-webu");
  if (invite.activatedAt) return Response.json({ adminUrl });
  const raw = await request.text();
  if (raw.length > 2000) return Response.json({ error: "size" }, { status: 413 });

  let input;
  try { input = requestSchema.parse(JSON.parse(raw)); }
  catch { return Response.json({ error: "invalid_input" }, { status: 400 }); }
  if (input.op !== "status" && !invite.acceptedAt) {
    return Response.json({ error: "terms_required" }, { status: 403 });
  }
  if (input.op === "checkout" && (!invite.domain || !invite.billingCountry)) {
    return Response.json({ error: "invalid_billing_details" }, { status: 409 });
  }

  try {
    const { status, data } = await callWebsBot("/api/mobilut/orders/cms", {
      ...input, repo: `${invite.owner}/${invite.repo}`, branch: "main", email: invite.email, admin: false,
      ...(input.op === "checkout" ? { domain: invite.domain, billingCountry: invite.billingCountry } : {}),
      paymentReturn: input.op === "status" && Boolean(invite.acceptedAt && input.paymentReturn),
    });
    if (input.op === "status" && status === 200 && invite.acceptedAt && isPaidClientLaunch(data.launch)) {
      const project = await verifyWebsiteInstallation(invite.owner, invite.repo, true).catch(() => null);
      if (!project || project.repoAccess.repoId !== invite.repoId) {
        return Response.json({ launch: data.launch, accessPending: true }, { headers: { "cache-control": "no-store" } });
      }
      const { repoAccess, installation } = project;
      const activated = await db.transaction(async tx => {
        const [updated] = await tx.update(invites).set({ activatedAt: new Date() }).where(and(
          eq(invites.id, id), eq(invites.acceptedBy, user.id), isNull(invites.activatedAt),
        )).returning({ id: invites.id });
        if (!updated) return false;

        await tx.insert(collaboratorTable).values({
          type: repoAccess.ownerType, installationId: installation.id,
          ownerId: repoAccess.ownerId, repoId: invite.repoId, owner: invite.owner, repo: invite.repo,
          email: invite.email, userId: user.id, invitedBy: invite.invitedBy,
        }).onConflictDoNothing();
        const [manager] = await tx.update(collaboratorTable).set({ role: "manager", userId: user.id }).where(and(
          collaboratorMatchesInvite(invite.email, invite.owner, invite.repo),
          eq(collaboratorTable.repoId, invite.repoId),
          sql`(${collaboratorTable.userId} IS NULL OR ${collaboratorTable.userId} = ${user.id})`,
        )).returning({ id: collaboratorTable.id });
        if (!manager) throw new Error("Client identity changed");
        return true;
      });
      if (activated) return Response.json({ adminUrl });
      const current = await clientSession(id);
      if (current.invite?.activatedAt) return Response.json({ adminUrl });
      return Response.json({ error: "not_found" }, { status: 404 });
    }

    return Response.json(data, { status, headers: { "cache-control": "no-store" } });
  } catch (error) {
    return toErrorResponse(error);
  }
}
