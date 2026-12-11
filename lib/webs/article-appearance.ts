type Repository = { owner: string; repo: string; branch: string };
export type ArticlePreviewDraft = { title: string; description: string; body: string };

export async function fetchArticleAppearance(repository: Repository, locale: string, signal: AbortSignal, draft?: ArticlePreviewDraft, mode?: "block") {
  const endpoint = "/api/" + [repository.owner, repository.repo, repository.branch].map(encodeURIComponent).join("/") + "/webs-article";
  const response = await fetch(endpoint, { method: "POST", cache: "no-store", signal, headers: { "content-type": "application/json" },
    body: JSON.stringify({ appearance: true, locale, ...(draft ? { draft } : {}), mode }) });
  const result = await response.json();
  return response.ok && typeof result.data?.html === "string" ? result.data.html as string : null;
}
