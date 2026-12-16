import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { and, eq, gt, isNull, or, sql } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/db";
import { clientInvitationTable as invites } from "@/db/schema";
import type { User } from "@/types/user";
import { collaboratorMatchesUserForRepo } from "@/lib/collaborator-access";

// Immutable copies in public/terms from the Mobilut publication commit.
export const TERMS_VERSION = "28a76c6e";

type ClientLaunch = {
  state?: string;
  test?: boolean;
  adminPilot?: boolean;
  canCheckout?: boolean;
};

const paidStates = new Set(["paid", "dns", "active", "past_due", "paused", "suspending", "ended"]);

export function isPaidClientLaunch(launch?: ClientLaunch) {
  return launch?.test === false && launch.adminPilot === false && paidStates.has(launch.state ?? "");
}

export function canInviteClient(launch?: ClientLaunch) {
  return isPaidClientLaunch(launch) ||
    (launch?.test === false && launch.adminPilot === false && launch.canCheckout === true);
}

export async function clientSession(id: string) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/sign-in?redirect=" + encodeURIComponent("/client-onboarding/" + id));
  const user = session.user;
  const invite = user.emailVerified && await db.query.clientInvitationTable.findFirst({
    where: and(eq(invites.id, id), eq(invites.email, user.email.trim().toLowerCase())),
  });
  if (!invite || (invite.acceptedAt
    ? invite.acceptedBy !== user.id || (invite.activatedAt && !await db.query.collaboratorTable.findFirst({
        where: collaboratorMatchesUserForRepo(user, invite.owner, invite.repo), columns: { id: true },
      }))
    : invite.expiresAt <= new Date())) return { user, invite: null };
  return { user, invite };
}

export async function pendingClientInvitation(user: User, owner: string, repo: string) {
  if (!user.emailVerified) return null;
  return db.query.clientInvitationTable.findFirst({
    where: and(
      eq(invites.email, user.email.trim().toLowerCase()),
      sql`lower(${invites.owner}) = lower(${owner})`,
      sql`lower(${invites.repo}) = lower(${repo})`,
      isNull(invites.activatedAt),
      or(eq(invites.acceptedBy, user.id), and(isNull(invites.acceptedAt), gt(invites.expiresAt, new Date()))),
    ),
    columns: { id: true },
  });
}
