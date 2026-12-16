import "server-only";

import type { User } from "@/types/user";
import { assertGithubIdentity, isManagedWebsite, hasGithubIdentity } from "@/lib/authz-shared";
import { hasAdminAccess } from "@/lib/admin";
import { createHttpError } from "@/lib/api-error";
import { getRepoInstallation, getUserToken } from "@/lib/token";
import { createOctokitInstance } from "@/lib/utils/octokit";

export function canManageProjectTools(user: Pick<User, "email" | "githubUsername">, project: { owner: string; repo: string }) {
  return isManagedWebsite(project.owner, project.repo) ? hasAdminAccess(user) : hasGithubIdentity(user);
}

export function requireProjectTools(user: Pick<User, "email" | "githubUsername">, project: { owner: string; repo: string }) {
  if (!canManageProjectTools(user, project)) throw createHttpError("Project administrator access required.", 403);
}

export async function requireCacheAccess(user: User, owner: string, repo: string) {
  if (!isManagedWebsite(owner, repo)) return requireGithubRepoWriteAccess(user, owner, repo);
  requireProjectTools(user, { owner, repo });
  return getRepoInstallation(owner, repo);
}

const requireGithubUserToken = async (
  user: Pick<User, "id" | "githubUsername">,
  identityErrorMessage = "Only GitHub users can perform this action.",
) => {
  assertGithubIdentity(user, identityErrorMessage);
  return getUserToken(user.id);
};

const requireGithubRepoWriteAccess = async (
  user: Pick<User, "id" | "githubUsername">,
  owner: string,
  repo: string,
  identityErrorMessage = "Only GitHub users can perform this action.",
) => {
  const token = await requireGithubUserToken(user, identityErrorMessage);
  const octokit = createOctokitInstance(token);
  const response = await octokit.rest.repos.get({ owner, repo });

  if (!response.data.permissions?.push) {
    throw new Error(`You do not have write access to "${owner}/${repo}".`);
  }

  const repoAccess = {
    repoId: response.data.id,
    ownerId: response.data.owner.id,
    ownerLogin: response.data.owner.login,
    repoName: response.data.name,
    ownerType: response.data.owner.type === "User" ? "user" : "org",
  };

  return { token, repoAccess };
};

export { requireGithubUserToken, requireGithubRepoWriteAccess };
