import type { User } from "@/types/user";

import { isContentRepoName, isContentRepoOwner } from "@/lib/webs/content-repositories";

export function isManagedWebsite(owner: string, repo: string) {
  return isContentRepoOwner(owner) && isContentRepoName(repo);
}

export function canManageRepoTools(user: User | null, project?: { owner: string; repo: string } | null) {
  if (!project) return false;
  return isManagedWebsite(project.owner, project.repo) ? user?.isAdmin === true : hasGithubIdentity(user);
}

type UserLike = Pick<User, "githubUsername"> | null | undefined;

const hasGithubIdentity = (user: UserLike): boolean => Boolean(user?.githubUsername);

const assertGithubIdentity = (
  user: UserLike,
  message = "Only GitHub users can perform this action.",
) => {
  if (!hasGithubIdentity(user)) {
    throw new Error(message);
  }
};

export { hasGithubIdentity, assertGithubIdentity };
