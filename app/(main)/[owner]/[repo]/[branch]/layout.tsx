import { UiText } from "@/components/ui-text";
import type { Metadata } from "next";
import { cache } from "react";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { getConfig } from "@/lib/config-store";
import { ConfigProvider } from "@/contexts/config-context";
import { RepoLayout } from "@/components/repo/repo-layout";
import { getServerSession } from "@/lib/session-server";
import { pendingClientInvitation } from "@/lib/client-onboarding";
import { getToken } from "@/lib/token";
import { projectName } from "@/lib/project-name";
import type { User } from "@/types/user";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

type BranchParams = Promise<{ owner: string; repo: string; branch: string }>;

const getBranchConfig = cache(async (user: User, owner: string, repo: string, branch: string) => {
  const { token } = await getToken(user, owner, repo);
  return getConfig(owner, repo, branch, { getToken: async () => token });
});

export async function generateMetadata({ params }: { params: BranchParams }): Promise<Metadata> {
  const { owner, repo, branch } = await params;
  if (!repo.toLowerCase().startsWith("webs-obsah-")) return {};
  const session = await getServerSession();
  if (!session?.user) return {};

  try {
    const config = await getBranchConfig(session.user, owner, repo, decodeURIComponent(branch));
    return { title: projectName(config?.repo ?? repo.toLowerCase(), config?.object) };
  } catch {
    // The branch layout handles access and configuration errors.
    return {};
  }
}

export default async function Layout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: BranchParams;
}) {
  const { owner, repo, branch } = await params;
  const requestHeaders = await headers();
  const session = await getServerSession();
  const user = session?.user;
  const returnTo = requestHeaders.get("x-return-to");
  const signInUrl =
    returnTo && returnTo !== "/sign-in"
      ? `/sign-in?redirect=${encodeURIComponent(returnTo)}`
      : "/sign-in";
  if (!user) return redirect(signInUrl);

  if (returnTo?.includes("payment=return")) {
    const pending = await pendingClientInvitation(user, owner, repo);
    if (pending) redirect("/client-onboarding/" + pending.id + "?payment=return");
  }

  const decodedBranch = decodeURIComponent(branch);

  let config = {
    owner: owner.toLowerCase(),
    repo: repo.toLowerCase(),
    branch: decodedBranch,
    sha: "",
    version: "",
    object: {}
  }

  let role: "editor" | "reader" | undefined;
  let errorMessage = null;

  try {
    role = (await getToken(user, owner, repo)).role;
    const syncedConfig = await getBranchConfig(user, owner, repo, decodedBranch);

    if (syncedConfig) {
      config = syncedConfig;
    }
  } catch (error: any) {
    if (error.status === 404) {
      if (error.response?.data?.message === "Not Found") {
        // Let downstream pages (especially /configuration via Entry) handle missing .pages.yml.
      } else {
        // We assume the branch is not valid
        errorMessage = (
          <Empty className="absolute inset-0 border-0 rounded-none">
            <EmptyHeader>
              <EmptyTitle><UiText text={"Branch not found"} /></EmptyTitle>
              <EmptyDescription>{`The branch "${decodedBranch}" could not be found. It may have been removed or renamed.`}</EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Link className={buttonVariants({ variant: "default" })} href={`/${owner}/${repo}`}>
                <UiText text={"Open default branch"} /> </Link>
            </EmptyContent>
          </Empty>
        );
      }
    } else if (error.status === 403) {
      errorMessage = (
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
    } else {
      throw error;
    }
  }

  return (
    <ConfigProvider value={config} role={role}>
      <RepoLayout>{errorMessage ? errorMessage : children}</RepoLayout>
    </ConfigProvider>
  );
}
