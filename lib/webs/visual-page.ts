import { isContentRepoOwner } from "./content-repositories";

export const visualPagePath = "stranky/cs/index.json";

export function isVisualPage(owner: string, repo: string, branch: string, path: string) {
  return isContentRepoOwner(owner) && repo.toLowerCase() === "webs-obsah-demo"
    && branch === "main" && path === visualPagePath;
}

export function requiresVisualPageDraft(owner: string, repo: string, branch: string, path: string) {
  return process.env.WEBS_VISUAL_PAGE_EDITOR === "1" && isVisualPage(owner, repo, branch, path);
}
