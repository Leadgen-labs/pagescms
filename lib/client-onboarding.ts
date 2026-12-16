import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/db";
import { clientInvitationTable as invites } from "@/db/schema";
import { collaboratorMatchesUserForRepo } from "@/lib/collaborator-access";

// Immutable copies in public/terms from the Mobilut publication commit.
export const TERMS_VERSION = "28a76c6e";

export async function clientSession(id: string) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/sign-in?redirect=" + encodeURIComponent("/client-onboarding/" + id));
  const user = session.user;
  const invite = user.emailVerified && await db.query.clientInvitationTable.findFirst({
    where: and(eq(invites.id, id), eq(invites.email, user.email.trim().toLowerCase())),
  });
  if (!invite || (invite.acceptedAt
    ? invite.acceptedBy !== user.id || !await db.query.collaboratorTable.findFirst({
        where: collaboratorMatchesUserForRepo(user, invite.owner, invite.repo), columns: { id: true },
      })
    : invite.expiresAt <= new Date())) return { user, invite: null };
  return { user, invite };
}
