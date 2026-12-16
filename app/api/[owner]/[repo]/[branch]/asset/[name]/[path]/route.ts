import { createHttpError, toErrorResponse } from "@/lib/api-error";
import { getRepoReadContext } from "@/lib/api-repo-context";
import { hasAppOrigin } from "@/lib/base-url";
import { setBranchHeadSha, updateFileCache } from "@/lib/github-cache-file";
import { getSchemaByName } from "@/lib/schema";
import { getToken } from "@/lib/token";
import { createOctokitInstance } from "@/lib/utils/octokit";
import { MEDIA_METADATA_PATH, encodeMediaMetadata, fetchMediaMetadata, mediaPathInFolder, metadataVersion, readMetadataFields } from "@/lib/webs/media-metadata";
import { readBoundedRequestBody } from "@/lib/bounded-request-body";
import { managedMediaImageType, matchesImageType, MEDIA_FORM_BODY_LIMIT, MEDIA_SIZE_LIMIT, mediaImageType } from "@/lib/webs/media-image";
import { optimizeMediaImage } from "@/lib/webs/optimize-media-image";

type Params = { owner: string; repo: string; branch: string; name: string; path: string };
type Context = { params: Promise<Params> };
const privateHeaders = { "cache-control": "private, no-store", "x-content-type-options": "nosniff" };
const details = (data: unknown) => Response.json({ status: "success", data }, { headers: privateHeaders });

async function target(params: Params, write: boolean) {
  const { owner, repo, branch, name, path } = params;
  const context = await getRepoReadContext(params);
  const media = getSchemaByName(context.config.object, name, "media");
  const extension = path.split(".").pop()?.toLowerCase() ?? "";
  if (!media || !mediaPathInFolder(path, media.input ?? "") ||
    (media.extensions?.length && !media.extensions.includes(extension))) {
    throw createHttpError("Invalid media path.", 400);
  }
  let token = context.token;
  if (write) {
    const access = await getToken(context.user, owner, repo, "edit");
    if (access.role && (branch !== "main" || !path.startsWith("media/"))) throw createHttpError("Invalid media scope.", 403);
    if (!access.token) throw createHttpError("No write access to this repository.", 403);
    token = access.token;
    if (access.source === "user") {
      const { data } = await createOctokitInstance(token).rest.repos.get({ owner, repo });
      if (!data.permissions?.push) throw createHttpError("No write access to this repository.", 403);
    }
  }
  const github = createOctokitInstance(token);
  const { data: head } = await github.rest.git.getRef({ owner, repo, ref: `heads/${branch}` });
  const ref = head.object.sha;
  const { data: asset } = await github.rest.repos.getContent({ owner, repo, ref, path });
  if (Array.isArray(asset) || asset.type !== "file" || !asset.sha) throw createHttpError("File not found.", 404);
  return { github, user: context.user, asset, ref, repoRef: { owner, repo, ref } };
}

export async function GET(request: Request, context: Context) {
  try {
    const params = await context.params;
    const { github, asset, repoRef } = await target(params, false);
    const type = mediaImageType(asset.path);
    if (new URL(request.url).searchParams.has("image")) {
      if (!type || asset.size > MEDIA_SIZE_LIMIT) throw createHttpError("Image preview is unavailable for this format or size.", 415);
      const { data } = await github.rest.git.getBlob({ owner: params.owner, repo: params.repo, file_sha: asset.sha });
      const bytes = Buffer.from(data.content, "base64");
      if (!matchesImageType(bytes,type)) throw createHttpError("Invalid image format.", 415);
      return new Response(new Uint8Array(bytes), { headers: { ...privateHeaders, "content-type": type } });
    }
    const index = await fetchMediaMetadata(github, repoRef);
    const entry = index[asset.path]?.assetSha === asset.sha ? index[asset.path] : undefined;
    return details({ sha: asset.sha, size: asset.size, type, metadata: entry ?? { title: "", alt: "", description: "" }, version: metadataVersion(entry) });
  } catch (error) { return toErrorResponse(error); }
}

export async function POST(request: Request, context: Context) {
  try {
    if (!hasAppOrigin(request)) throw createHttpError("Invalid request origin.", 403);
    const params = await context.params;
    const { owner, repo, branch, path } = params;
    const { github, asset, ref, repoRef, user } = await target(params, true);
    const body = await readBoundedRequestBody(request, MEDIA_FORM_BODY_LIMIT);
    const form = await new Response(body, {
      headers: { "content-type": request.headers.get("content-type") ?? "" },
    }).formData().catch(() => { throw createHttpError("Invalid media form data.", 400); });
    const metadata = readMetadataFields({ title: form.get("title"), alt: form.get("alt"), description: form.get("description") });
    const index = await fetchMediaMetadata(github, repoRef);
    const original = index[path]?.assetSha === asset.sha ? index[path] : undefined;
    if (form.get("sha") !== asset.sha || form.get("version") !== metadataVersion(original)) {
      throw createHttpError("The file or its metadata changed. Reload before saving.", 409);
    }
    const image = form.get("image");
    const type = mediaImageType(path);
    let sha = asset.sha;
    let size = asset.size;
    const tree: Array<{ path: string; mode: "100644"; type: "blob"; sha?: string; content?: string }> = [];
    if (image !== null) {
      if (!(image instanceof File) || !type || !image.size) {
        throw createHttpError("Choose a supported image in the original format.", 415);
      }
      if (image.size > MEDIA_SIZE_LIMIT) throw createHttpError("The image must be at most 8 MiB.", 413);
      const bytes = Buffer.from(await image.arrayBuffer());
      const managedType = managedMediaImageType(owner, repo, path);
      if (!managedType && !matchesImageType(bytes, type)) throw createHttpError("The image must be in the original format.", 415);
      const saved = managedType ? await optimizeMediaImage(bytes, managedType) : bytes;
      const blob = await github.rest.git.createBlob({ owner, repo, content: saved.toString("base64"), encoding: "base64" });
      sha = blob.data.sha; size = saved.length;
      tree.push({ path, mode: "100644", type: "blob", sha });
    }
    const entry = { ...metadata, assetSha: sha };
    if (metadata.title || metadata.alt || metadata.description) index[path] = entry;
    else delete index[path];
    const version = metadataVersion(index[path]);
    if (version === metadataVersion(original) && sha === asset.sha) return details({ sha, size, type, metadata, version });
    tree.push({ path: MEDIA_METADATA_PATH, mode: "100644", type: "blob", content: encodeMediaMetadata(index) });
    const { data: previous } = await github.rest.git.getCommit({ owner, repo, commit_sha: ref });
    const { data: next } = await github.rest.git.createTree({ owner, repo, base_tree: previous.tree.sha, tree });
    const identity = user.email ? { name: user.name?.trim() || user.email, email: user.email } : undefined;
    const { data: commit } = await github.rest.git.createCommit({ owner, repo, message: `Update media: ${asset.name}`, tree: next.sha, parents: [ref], author: identity });
    try { await github.rest.git.updateRef({ owner, repo, ref: `heads/${branch}`, sha: commit.sha, force: false }); }
    catch (error) {
      if ([409, 422].includes((error as { status?: number }).status ?? 0)) throw createHttpError("The repository changed or rejected the update. Reload before saving.", 409);
      throw error;
    }
    try {
      await setBranchHeadSha(owner, repo, branch, commit.sha);
      if (sha !== asset.sha) await updateFileCache("media", owner, repo, branch, { type: "modify", path, sha, size, commit: { sha: commit.sha, timestamp: Date.now() } });
    } catch (error) { console.error("Media saved but cache refresh failed", error); }
    return details({ sha, size, type, metadata, version });
  } catch (error) { return toErrorResponse(error); }
}
