import { canManageWebsiteAccess } from "@/lib/project-access";
import { UiText } from "@/components/ui-text";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { pendingClientInvitation } from "@/lib/client-onboarding";
import { getToken } from "@/lib/token";
import { RepoProvider } from "@/contexts/repo-context";
import { getServerSession } from "@/lib/session-server";
import { getRepoSnapshot } from "@/lib/github-cache-file";
import { GithubAuthExpired } from "@/components/github-auth-expired";
import { isGithubAuthError } from "@/lib/github-auth";
import { invalidateSessionForGithubAuthError } from "@/lib/github-auth-server";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

export default async function Layout({
  children,
  params
}: {
  children: React.ReactNode;
  params: Promise<{ owner: string; repo: string; }>;
}) {
  const { owner, repo } = await params;
  const requestHeaders = await headers();
  const session = await getServerSession();
  const user = session?.user;
  const returnTo = requestHeaders.get("x-return-to");
  const signInUrl =
    returnTo && returnTo !== "/sign-in"
      ? `/sign-in?redirect=${encodeURIComponent(returnTo)}`
      : "/sign-in";
  if (!user) return redirect(signInUrl);

  if (new URLSearchParams(returnTo?.split("?")[1]).get("payment") === "return") {
    const pending = await pendingClientInvitation(user, owner, repo);
    if (pending) redirect("/client-onboarding/" + pending.id + "?payment=return");
  }

  try {
    const { token } = await getToken(user, owner, repo);
    if (!token) throw new Error("Token not found");

    const [repoInfo, canManageAccess] = await Promise.all([
      getRepoSnapshot(owner, repo, token),
      canManageWebsiteAccess(user, owner, repo),
    ]);
    const branchNames = repoInfo.branches ?? [];

    if (branchNames.length === 0) {
      return(
        <Empty className="absolute inset-0 border-0 rounded-none">
          <EmptyHeader>
            <EmptyTitle><UiText text={"Empty repository"} /></EmptyTitle>
            <EmptyDescription><UiText text={"Create a branch and add a \".pages.yml\" file to configure this repository."}/></EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Link className={buttonVariants({ variant: "default" })} href="/">
              <UiText text={"Choose another repository"} /> </Link>
          </EmptyContent>
        </Empty>
      );
    }

    return (
      <RepoProvider repo={{ ...repoInfo, canManageAccess }}>
        {children}
      </RepoProvider>
    );
  } catch (error: any) {
    if (isGithubAuthError(error)) {
      await invalidateSessionForGithubAuthError(session);
      return <GithubAuthExpired />;
    }

    switch (error.status) {
      case 404:
        // TODO: adjust as it may be the permissions as insufficient (suggest installing the app)
        return(
          <Empty className="absolute inset-0 border-0 rounded-none">
            <EmptyHeader>
              <EmptyTitle><UiText text={"Repository not found"} /></EmptyTitle>
              <EmptyDescription><UiText text={"It may have been removed, renamed, or the URL may be incorrect."} /></EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Link className={buttonVariants({ variant: "default" })} href="/">
                <UiText text={"Choose another repository"} /> </Link>
            </EmptyContent>
          </Empty>
        );
      case 403: {
        const pending = await pendingClientInvitation(user, owner, repo);
        if (pending) redirect("/client-onboarding/" + pending.id);
        return(
          <Empty className="absolute inset-0 border-0 rounded-none">
            <EmptyHeader>
              <EmptyTitle><UiText text={"Access denied"} /></EmptyTitle>
              <EmptyDescription><UiText text={"You do not have permission to access this repository."} /></EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Link className={buttonVariants({ variant: "default" })} href="/">
                <UiText text={"Choose another repository"} /> </Link>
            </EmptyContent>
          </Empty>
        );
      }
      default:
        throw error;
    }
  }
}
