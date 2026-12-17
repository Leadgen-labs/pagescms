"use server";

import { randomUUID } from "node:crypto";
import { z } from "zod";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { render, toPlainText } from "@react-email/render";
import { db } from "@/db";
import { clientInvitationTable as invites, languagePreferenceTable } from "@/db/schema";
import { requireAdminSession } from "@/lib/admin";
import { isManagedWebsite } from "@/lib/authz-shared";
import { verifyWebsiteInstallation } from "@/lib/project-access";
import { invitationSiteName } from "@/lib/invitation-site";
import { getBaseUrl } from "@/lib/base-url";
import { sendEmail } from "@/lib/mailer";
import { InviteEmailTemplate } from "@/components/email/invite";
import { canInviteClient, clientInvitationSandbox, clientSession, TERMS_VERSION } from "@/lib/client-onboarding";
import { callWebsBot } from "@/lib/webs/bot";
import { revalidatePath } from "next/cache";
import { isBillingCountry } from "@/lib/billing-country";

const details = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  language: z.enum(["cs", "en"]),
  company: z.string().trim().min(1).max(200),
  registration: z.string().trim().min(1).max(40),
  vat: z.string().trim().max(40),
  address: z.string().trim().min(1).max(300),
  billingCountry: z.string().trim().toUpperCase().refine(isBillingCountry),
  monthlyPrice: z.enum(["", "29900", "31920"]).transform(value => value ? Number(value) : undefined).optional(),
  domain: z.string().trim().toLowerCase().max(253)
    .transform(value => value.replace(/\.$/, ""))
    .refine(value => /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}$/.test(value)).optional(),
});

async function admin(owner: string, repo: string) {
  const { user } = await requireAdminSession();
  if (!isManagedWebsite(owner, repo)) throw new Error("Invalid project");
  return user;
}

export async function getClientInvitation(owner: string, repo: string) {
  const user = await admin(owner, repo);
  const [invitation, project] = await Promise.all([
    db.query.clientInvitationTable.findFirst({
      where: and(sql`lower(${invites.owner}) = lower(${owner})`, sql`lower(${invites.repo}) = lower(${repo})`),
    }),
    callWebsBot<{ domain: string | null }>("/cms/overview", {
      op: "configured_domain", repo: `${owner}/${repo}`, email: user.email, admin: true,
    }, { preferWorker: true }),
  ]);
  if (project.status !== 200 || (project.data.domain !== null && typeof project.data.domain !== "string")) {
    throw new Error("Could not verify the project's configured domain.");
  }
  return { invitation: invitation ?? null, domain: project.data.domain ?? invitation?.domain ?? null };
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
  const billing = await callWebsBot("/api/mobilut/orders/cms", {
    op: "prepare_invite", repo: repoAccess.ownerLogin + "/" + repoAccess.repoName, branch: "main",
    email: input.email, admin: true, locale: input.language, sandbox: clientInvitationSandbox(),
    domain: input.domain, billingCountry: input.billingCountry, monthlyPrice: input.monthlyPrice,
  }).catch(() => null);
  if (billing?.data.error === "domain_unavailable" || billing?.data.error === "domain_changed") {
    return { checkoutNotReady: true, domainUnavailable: true };
  }
  if (billing?.status !== 200 || !canInviteClient(billing.data.launch) || typeof billing.data.launch?.domain !== "string") {
    return { checkoutNotReady: true };
  }
  const site = await invitationSiteName(owner, repo);
  const id = randomUUID();
  const values = {
    ...input, monthlyPrice: input.monthlyPrice ?? null, domain: billing.data.launch.domain,
    site, id, owner: repoAccess.ownerLogin, repo: repoAccess.repoName,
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
  await db.update(invites).set({
    acceptedAt: new Date(), acceptedBy: user.id, termsVersion: TERMS_VERSION,
  }).where(and(eq(invites.id, id), isNull(invites.acceptedAt), gt(invites.expiresAt, new Date())));
  revalidatePath("/client-onboarding/" + id);
}
