"use server";

import { randomUUID } from "node:crypto";
import { z } from "zod";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { render, toPlainText } from "@react-email/render";
import { db } from "@/db";
import { clientInvitationTable as invites, languagePreferenceTable, collaboratorTable } from "@/db/schema";
import { requireAdminSession } from "@/lib/admin";
import { isManagedWebsite } from "@/lib/authz-shared";
import { verifyWebsiteInstallation } from "@/lib/project-access";
import { invitationSiteName } from "@/lib/invitation-site";
import { getBaseUrl } from "@/lib/base-url";
import { sendEmail } from "@/lib/mailer";
import { InviteEmailTemplate } from "@/components/email/invite";
import { collaboratorMatchesInvite } from "@/lib/collaborator-access";
import { clientSession, TERMS_VERSION } from "@/lib/client-onboarding";
import { revalidatePath } from "next/cache";

const details = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  language: z.enum(["cs", "en"]),
  company: z.string().trim().min(1).max(200),
  registration: z.string().trim().min(1).max(40),
  vat: z.string().trim().max(40),
  address: z.string().trim().min(1).max(300),
});

async function admin(owner: string, repo: string) {
  const { user } = await requireAdminSession();
  if (!isManagedWebsite(owner, repo)) throw new Error("Invalid project");
  return user;
}

export async function getClientInvitation(owner: string, repo: string) {
  await admin(owner, repo);
  return await db.query.clientInvitationTable.findFirst({
    where: and(sql`lower(${invites.owner}) = lower(${owner})`, sql`lower(${invites.repo}) = lower(${repo})`),
  }) ?? null;
}

export async function cancelClientInvitation(owner: string, repo: string, id: string) {
  await admin(owner, repo);
  const rows = await db.delete(invites).where(and(eq(invites.id, id), isNull(invites.acceptedAt),
    sql`lower(${invites.owner}) = lower(${owner})`, sql`lower(${invites.repo}) = lower(${repo})`)).returning({ id: invites.id });
  return rows.length === 1;
}

export async function inviteClient(owner: string, repo: string, previous: string | null, form: FormData) {
  const user = await admin(owner, repo);
  const input = details.parse(Object.fromEntries(form));
  const { repoAccess } = await verifyWebsiteInstallation(owner, repo, true);
  const site = await invitationSiteName(owner, repo);
  const id = randomUUID();
  const values = {
    ...input, site, id, owner: repoAccess.ownerLogin, repo: repoAccess.repoName,
    repoId: repoAccess.repoId, invitedBy: user.id, createdAt: new Date(),
    expiresAt: new Date(Date.now() + 7 * 86400000),
  };
  const inviteUrl = new URL("/client-onboarding/" + id, getBaseUrl()).href;
  const html = await render(InviteEmailTemplate({
    email: input.email, repoName: site, language: input.language, inviteUrl, client: true,
  }));
  // A failed delivery must not invalidate an earlier working link.
  await db.transaction(async tx => {
    if (previous) {
      const updated = await tx.update(invites).set(values).where(and(
        eq(invites.id, previous), eq(invites.repoId, values.repoId), isNull(invites.acceptedAt),
      )).returning({ id: invites.id });
      if (!updated.length) throw new Error("Invitation changed");
    } else {
      await tx.insert(invites).values(values);
    }
    await tx.insert(languagePreferenceTable).values({ email: input.email, language: input.language }).onConflictDoNothing();
    await sendEmail({
      to: input.email, html, text: toPlainText(html),
      subject: input.language === "en" ? "Mobilut · Accept your website invitation – " + site : "Mobilut · Převzetí webu " + site,
    });
  });
}

export async function acceptClientInvitation(id: string, form: FormData) {
  const { user, invite } = await clientSession(id);
  if (!invite || invite.acceptedAt || form.get("terms") !== TERMS_VERSION) return;
  const { repoAccess, installation } = await verifyWebsiteInstallation(invite.owner, invite.repo, true);
  if (repoAccess.repoId !== invite.repoId) throw new Error("Project changed");
  await db.transaction(async tx => {
    const updated = await tx.update(invites).set({
      acceptedAt: new Date(), acceptedBy: user.id, termsVersion: TERMS_VERSION,
    }).where(and(eq(invites.id, id), isNull(invites.acceptedAt), gt(invites.expiresAt, new Date())))
      .returning({ id: invites.id });
    if (!updated.length) return;
    await tx.insert(collaboratorTable).values({
      type: repoAccess.ownerType, installationId: installation.id,
      ownerId: repoAccess.ownerId, repoId: invite.repoId, owner: invite.owner, repo: invite.repo,
      email: invite.email, userId: user.id, invitedBy: invite.invitedBy,
    }).onConflictDoNothing();
    // An existing editor accepting a superadmin's client invitation becomes the site manager.
    const [manager] = await tx.update(collaboratorTable).set({ role: "manager", userId: user.id }).where(and(
      collaboratorMatchesInvite(invite.email, invite.owner, invite.repo),
      eq(collaboratorTable.repoId, invite.repoId),
      sql`(${collaboratorTable.userId} IS NULL OR ${collaboratorTable.userId} = ${user.id})`,
    )).returning({ id: collaboratorTable.id });
    if (!manager) throw new Error("Client identity changed");
  });
  revalidatePath("/client-onboarding/" + id);
}
