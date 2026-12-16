import "server-only";
import { db } from "@/db";
import { hasAdminAccess } from "@/lib/admin";
import { createHttpError } from "@/lib/api-error";
import { hasGithubIdentity, isManagedWebsite } from "@/lib/authz-shared";
import { requireGithubRepoWriteAccess } from "@/lib/authz-server";
import { collaboratorMatchesUserForRepo } from "@/lib/collaborator-access";
import { getInstallationRepos, getInstallations } from "@/lib/github-app";
import { getRepoInstallation } from "@/lib/token";
import { createOctokitInstance } from "@/lib/utils/octokit";
import type { User } from "@/types/user";

export async function canManageWebsiteAccess(user: User, owner: string, repo: string) {
  if (!isManagedWebsite(owner, repo)) return hasGithubIdentity(user);
  if (hasAdminAccess(user)) return true;
  if (!user.emailVerified) return false;
  const membership = await db.query.collaboratorTable.findFirst({
    where: collaboratorMatchesUserForRepo(user, owner, repo),
    columns: { id: true, role: true },
  });
  return membership?.role === "manager";
}

export async function requireProjectAccessManager(user: User, owner: string, repo: string, grant = false) {
  if (isManagedWebsite(owner, repo)) {
    if (!await canManageWebsiteAccess(user, owner, repo)) {
      throw createHttpError("Website administrator access required.", 403);
    }
    return verifyWebsiteInstallation(owner, repo, grant);
  }

  const { token, repoAccess } = await requireGithubRepoWriteAccess(
    user,
    owner,
    repo,
    "You must be signed in with GitHub to manage collaborators.",
  );
  const installations = await getInstallations(token, [owner]);
  if (installations.length !== 1) throw new Error(`"${owner}" is not part of your GitHub App installations`);
  const installationRepos = await getInstallationRepos(token, installations[0].id);
  const isInstalledForRepo = installationRepos.some((installationRepo) =>
    installationRepo.id === repoAccess.repoId ||
    (
      installationRepo.owner?.login?.toLowerCase() === owner.toLowerCase() &&
      installationRepo.name?.toLowerCase() === repo.toLowerCase()
    )
  );
  if (!isInstalledForRepo) throw new Error(`"${owner}/${repo}" is not part of your Pages CMS installation.`);

  return {
    repoAccess,
    installation: installations[0],
  };
}

export async function verifyWebsiteInstallation(owner: string, repo: string, grant: boolean) {
  const installation = await getRepoInstallation(owner, repo);
  const client = createOctokitInstance(installation.token);
  const { data } = await client.rest.repos.get({ owner, repo });
  if (data.owner.login.toLowerCase() !== owner.toLowerCase() || data.name.toLowerCase() !== repo.toLowerCase()) {
    throw createHttpError("Repository identity changed.", 403);
  }
  if (grant) {
    const file = await client.rest.repos.getContent({
      owner, repo, path: ".pages.yml", ref: data.default_branch,
    });
    if (Array.isArray(file.data) || file.data.type !== "file" || !file.data.content) {
      throw createHttpError("Cannot read .pages.yml on the default branch.", 403);
    }
  }
  return {
    installation: { id: installation.id },
    repoAccess: {
      repoId: data.id, ownerId: data.owner.id, ownerLogin: data.owner.login,
      repoName: data.name, ownerType: data.owner.type === "User" ? "user" : "org",
    },
  };
}
