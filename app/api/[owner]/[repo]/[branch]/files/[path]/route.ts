import { type NextRequest } from "next/server";
import { createOctokitInstance } from "@/lib/utils/octokit";
import { isContentOperationAllowed } from "@/lib/operations";
import { preserveUnchangedDateFields } from "@/lib/preserve-date-fields";
import { readFns, writeFns } from "@/fields/registry";
import { configVersion, parseConfig, normalizeConfig } from "@/lib/config";
import { stringify, parse } from "@/lib/serialization";
import { deepMap, generateZodSchema, getSchemaByName, sanitizeObject } from "@/lib/schema";
import { getConfig, updateConfig } from "@/lib/config-store";
import { getFileExtension, getFileName, normalizePath, serializedTypes, getParentPath } from "@/lib/utils/file";
import { requireProjectTools } from "@/lib/authz-server";
import { getToken } from "@/lib/token";
import { updateFileCache } from "@/lib/github-cache-file";
import { createHttpError, toErrorResponse } from "@/lib/api-error";
import mergeWith from "lodash.mergewith";
import { buildCommitTokens, resolveCommitIdentity, resolveCommitMessage } from "@/lib/commit-message";
import { requireApiUserSession } from "@/lib/session-server";
import { editorialEntryPath, editorialCollection } from "@/lib/editorial-article";
import { editorialPageIdentity } from "@/lib/editorial-page-reference";
import { articleRevision } from "@/lib/editorial-revision";
import { requiresVisualPageDraft } from "@/lib/webs/visual-page";
import { readBoundedRequestBody } from "@/lib/bounded-request-body";
import { managedMediaImageType, MEDIA_JSON_BODY_LIMIT } from "@/lib/webs/media-image";
import { mediaPathInFolder } from "@/lib/webs/media-metadata";
import { decodeMediaBase64, optimizeMediaImage } from "@/lib/webs/optimize-media-image";

/**
 * Create, update and delete individual files in a GitHub repository.
 * 
 * POST /api/[owner]/[repo]/[branch]/files/[path]
 * DELETE /api/[owner]/[repo]/[branch]/files/[path]
 * 
 * Requires authentication.
 */

export async function POST(
  request: Request,
  context: { params: Promise<{ owner: string, repo: string, branch: string, path: string }> }
) {
  try {
    const params = await context.params;
    const sessionResult = await requireApiUserSession();
    if ("response" in sessionResult) return sessionResult.response;
    const user = sessionResult.user;

    const { token, role } = await getToken(user, params.owner, params.repo, "edit");
    if (!token) throw new Error("Token not found");

    const normalizedPath = normalizePath(params.path);
    if (requiresVisualPageDraft(params.owner, params.repo, params.branch, normalizedPath)) {
      throw createHttpError("Tato stránka se ukládá přes koncept. Otevřete editor stránky znovu.", 409);
    }

    const config = await getConfig(params.owner, params.repo, params.branch, {
      getToken: async () => token,
    });
    if (!config && normalizedPath !== ".pages.yml") throw new Error(`Configuration not found for ${params.owner}/${params.repo}/${params.branch}.`);

    const imageType = managedMediaImageType(params.owner, params.repo, normalizedPath);
    const body = imageType ? await readBoundedRequestBody(request, MEDIA_JSON_BODY_LIMIT) : undefined;
    const data: any = await (body ? new Response(body) : request).json().catch(() => {
      throw createHttpError("Invalid file request JSON.", 400);
    });
    if (role) {
      const media = data.type === "media" && /^media\/(?:[\w.-]+\/)*[^/\\]+$/.test(normalizedPath);
      const content = data.type === "content" && typeof data.name === "string" && data.name && (
        editorialEntryPath(normalizedPath, data.name) ||
        (data.name.startsWith("stranka-") && /^stranky\/[a-z]{2}(?:-[a-z]{2})?\/[a-z0-9_-]+\.json$/.test(normalizedPath)
          && getSchemaByName(config?.object, data.name)?.path === normalizedPath)
      );
      if (params.branch !== "main" || (!media && !content) || normalizedPath.split("/").some(part => part.startsWith("."))) {
        throw createHttpError("Editors may only save articles, pages and media.", 403);
      }
    }
    const onConflict = data.onConflict === "error" ? "error" : "rename";

    let contentBase64;
    let schema;
    let schemaCommitTemplates: Record<string, string> | undefined;
    let schemaCommitIdentity: "app" | "user" | undefined;

    switch (data.type) {
      case "content":
        if (!data.name) throw new Error(`"name" is required for content.`);

        schema = getSchemaByName(config?.object, data.name);
        if (!schema) throw new Error(`Content schema not found for ${data.name}.`);
        if (!data.sha && !isContentOperationAllowed("create", { schema })) {
          throw createHttpError(`Creating entries isn't allowed for "${data.name}".`, 403);
        }
        if (!data.sha && editorialCollection(params.repo, params.branch, data.name) && !editorialEntryPath(normalizedPath, data.name)) {
          throw createHttpError("Articles must be saved directly in the language folder.", 400);
        }
        schemaCommitTemplates = schema?.commit?.templates;
        schemaCommitIdentity = schema?.commit?.identity;

        if (!normalizedPath.startsWith(schema.path)) throw new Error(`Invalid path "${params.path}" for ${data.type} "${data.name}".`);

        if (schema.subfolders === false && getParentPath(normalizedPath) !== schema.path) {
          throw new Error(`Subfolders are not allowed for collection "${data.name}".`);
        }

        if (getFileName(normalizedPath) === ".gitkeep") {
          // Folder creation
          contentBase64 = "";
        } else {
          if (getFileExtension(normalizedPath) !== (schema.extension ?? "")) throw new Error(`Invalid extension "${getFileExtension(normalizedPath)}" for ${data.type} "${data.name}".`);

          if (serializedTypes.includes(schema.format) && schema.fields) {
            let contentFields;
            let contentObject;

            // Wrapping things in listWrapper to deal with lists at the root
            if (schema.list) {
              contentObject = { listWrapper: data.content };
              contentFields = [{
                name: "listWrapper",
                type: "object",
                list: true,
                fields: schema.fields
              }]
            } else {
              contentObject = data.content;
              contentFields = schema.fields;
            }
            
            // Use mapBlocks to convert config blocks array to a map
            const zodSchema = generateZodSchema(contentFields);
            const zodValidation = zodSchema.safeParse(contentObject);
            
            if (zodValidation.success === false ) {
              const errorMessages = zodValidation.error.errors.map((error: any) => {
                let message = error.message;
                if (error.path.length > 0) message = `${message} at ${error.path.join(".")}`;
                return message;
              });
              throw new Error(`Content validation failed: ${errorMessages.join(", ")}`);
            }

            const validatedContentObject = deepMap(
              zodValidation.data,
              contentFields,
              (value, field) => {
                const fieldType = field.type as string;
                return writeFns[fieldType] ? writeFns[fieldType](value, field, config || {}) : value;
              }
            );

            const unwrappedContentObject = schema.list
              ? validatedContentObject.listWrapper
              : validatedContentObject;

            let finalContentObject = JSON.parse(JSON.stringify(unwrappedContentObject));

            const mergeContent = config?.object?.settings?.content?.merge;
            const preserveLegacyPrivacy = !schema.fields.some((field: { name?: string }) => field.name === "visibility")
              && editorialCollection(params.repo, params.branch, data.name, normalizedPath);
            if ((mergeContent || preserveLegacyPrivacy) && data.sha && !schema.list) {
              const octokit = createOctokitInstance(token);
              const response = await octokit.rest.repos.getContent({
                owner: params.owner,
                repo: params.repo,
                path: normalizedPath,
                ref: params.branch
              });
              
              if (Array.isArray(response.data)) {
                throw new Error("Expected a file but found a directory");
              } else if (response.data.type !== "file") {
                throw new Error("Invalid response type");
              }

              const existingContent = Buffer.from(response.data.content, "base64").toString();
              const existingContentObject = parse(existingContent, { format: schema.format, delimiters: schema.delimiters });

              if (mergeContent) {
                const contentWithDates = preserveUnchangedDateFields(
                  existingContentObject, data.content, unwrappedContentObject, schema.fields ?? [],
                  (value, field) => readFns.date(value, field, config),
                );
                finalContentObject = mergeWith({}, existingContentObject, contentWithDates, (objValue: any, srcValue: any) => {
                  if (Array.isArray(srcValue)) {
                    return srcValue;
                  }
                });
              }
              if (preserveLegacyPrivacy && existingContentObject?.visibility === "private") finalContentObject.visibility = "private";
            }
            
            if (data.name?.startsWith("redakcni-stranky-") && editorialCollection(params.repo, params.branch, data.name, normalizedPath)) {
              if (!editorialPageIdentity(normalizedPath, null)) throw createHttpError("Neplatná adresa redakční stránky.", 400);
              let pageId: string = crypto.randomUUID();
              if (data.sha) {
                const { data: previous } = await createOctokitInstance(token).rest.git.getBlob({ owner:params.owner, repo:params.repo, file_sha:data.sha });
                const original = JSON.parse(Buffer.from(previous.content,"base64").toString("utf8").replace(/^\uFEFF/,""));
                pageId = editorialPageIdentity(normalizedPath,original)!;
              }
              finalContentObject.page_id = pageId;
            }
            const stringifiedContentObject = stringify(
              sanitizeObject(finalContentObject),
              {
                format: schema.format,
                delimiters: schema.delimiters
              }
            );
            contentBase64 = Buffer.from(stringifiedContentObject).toString("base64");
          } else {
            contentBase64 = Buffer.from(data.content.body ?? "").toString("base64");
          }
        }
        break;
      case "media":
        if (!data.name) throw new Error(`"name" is required for media.`);

        schema = getSchemaByName(config?.object, data.name, "media");
        if (!schema) throw new Error(`Media schema not found for ${data.name}.`);
        schemaCommitTemplates = schema?.commit?.templates;
        schemaCommitIdentity = schema?.commit?.identity;

        if (!normalizedPath.startsWith(schema.input)) throw new Error(`Invalid path "${params.path}" for media "${data.name}".`);
        
        if (getFileName(normalizedPath) === ".gitkeep") {
          // Folder creation
          contentBase64 = "";
        } else {
          if (
            schema.extensions?.length > 0 &&
            !schema.extensions.includes(getFileExtension(normalizedPath))
          ) throw new Error(`Invalid extension "${getFileExtension(normalizedPath)}" for media.`);

          if (imageType) {
            if (!mediaPathInFolder(normalizedPath, schema.input)) throw createHttpError("Invalid media path.", 400);
            const image = await optimizeMediaImage(decodeMediaBase64(data.content), imageType);
            contentBase64 = image.toString("base64");
          } else {
            contentBase64 = data.content;
          }
        }
        break;
      case "settings":
        requireProjectTools(user, params);
        if (normalizedPath !== ".pages.yml") throw new Error(`Invalid path "${params.path}" for settings.`);
        if (!data.sha && !isContentOperationAllowed("create", { scope: "settings" })) {
          throw createHttpError(`Creating the settings file isn't allowed.`, 403);
        }

        contentBase64 = Buffer.from(data.content.body ?? "").toString("base64");
        break;
      default:
        throw new Error(`Invalid type "${data.type}".`);
    }

    const commitIdentity = resolveCommitIdentity({
      configObject: config?.object,
      identityOverride: schemaCommitIdentity,
    });
    const committer = (
      commitIdentity === "user" &&
      user.email
    )
      ? {
          name: user.name?.trim() || user.email,
          email: user.email,
        }
      : undefined;
    
    const response = await githubSaveFile(
      token,
      params.owner,
      params.repo,
      params.branch,
      normalizedPath,
      contentBase64,
      data.sha,
      {
        configObject: config?.object,
        templatesOverride: schemaCommitTemplates,
        contentName: data.name,
        user: user.email || user.name || String(user.id || ""),
        onConflict,
        committer,
      }
    );
  
    const savedPath = response?.data.content?.path;

    let newConfig;
    if (data.type === "settings") {
      const parsedConfig = parseConfig(data.content.body ?? "");
      const configObject = normalizeConfig(parsedConfig.document.toJSON());
      newConfig = {
        owner: params.owner,
        repo: params.repo,
        branch: params.branch,
        sha: response?.data.content?.sha as string,
        version: configVersion ?? "0.0",
        object: configObject
      };
      
      await updateConfig(newConfig);
    }
    
    if (response?.data.content && response?.data.commit) {
      // If the file is successfully saved, update the cache
      await updateFileCache(
        data.type === 'content' ? 'collection' : 'media',
        params.owner,
        params.repo,
        params.branch,
        {
          type: data.sha ? 'modify' : 'add',
          path: response.data.content.path!,
          sha: response.data.content.sha!,
          content: data.type === 'media' ? undefined : Buffer.from(contentBase64, 'base64').toString('utf-8'),
          size: response.data.content.size,
          downloadUrl: response.data.content.download_url,
          commit: {
            sha: response.data.commit.sha!,
            timestamp: new Date(response.data.commit.committer?.date ?? new Date().toISOString()).getTime()
          }
        }
      );
    }

    return Response.json({
      status: "success",
      message: savedPath !== normalizedPath
        ? `File "${normalizedPath}" saved successfully but renamed to "${savedPath}" to avoid naming conflict.`
        : `File "${normalizedPath}" saved successfully.`,
      data: {
        type: response?.data.content?.type,
        sha: response?.data.content?.sha,
        name: response?.data.content?.name,
        path: savedPath,
        revision: savedPath && data.type === "content" && editorialCollection(params.repo, params.branch, data.name, savedPath)
          ? articleRevision(Buffer.from(contentBase64, "base64")) : undefined,
        extension: getFileExtension(response?.data.content?.name || ""),
        size: response?.data.content?.size,
        url: response?.data.content?.download_url,
        config: newConfig ?? undefined,
      }
    });
  } catch (error: any) {
    console.error(error);
    return toErrorResponse(error);
  }
};

// Helper function to save a file to GitHub (with retry logic for new files)
const githubSaveFile = async (
  token: string,
  owner: string,
  repo: string,
  branch: string,
  path: string,
  contentBase64: string,
  sha?: string,
  options?: {
    configObject?: Record<string, any>;
    templatesOverride?: Record<string, string>;
    contentName?: string;
    user?: string;
    onConflict?: "rename" | "error";
    committer?: { name: string; email: string };
  },
) => {
  // We disable retries for 409 errors as it means the file has changed (conflict on SHA)
  const octokit = createOctokitInstance(token, { retry: { doNotRetry: [409] } });
  
  const message = resolveCommitMessage({
    configObject: options?.configObject,
    templatesOverride: options?.templatesOverride,
    action: sha ? "update" : "create",
    tokens: buildCommitTokens({
      action: sha ? "update" : "create",
      owner,
      repo,
      branch,
      path,
      contentName: options?.contentName,
      user: options?.user,
      userName: options?.committer?.name,
      userEmail: options?.committer?.email,
    }),
  });

  try {
    // First attempt: try with original path
    const response = await octokit.rest.repos.createOrUpdateFileContents({
      owner,
      repo,
      path,
      message,
      content: contentBase64,
      branch,
      sha: sha || undefined,
      committer: options?.committer,
    });

    if (response.data.content && response.data.commit) {
      return response;
    }
    throw new Error("Invalid response structure");
  } catch (error: any) {
    const githubMessage = typeof error?.response?.data?.message === "string"
      ? error.response.data.message
      : undefined;

    if (error.status === 409) {
      if (githubMessage?.includes("Repository rule violations found")) {
        throw createHttpError(
          "This repository requires changes through a pull request. Save to a different branch or fork, or ask a maintainer to relax the repository rule for direct edits.",
          409,
        );
      }

      if (sha) {
        throw createHttpError(
          "File has changed since you last loaded it. Please refresh the page and try again.",
          409,
        );
      }
    }

    // Only handle 422 errors for new files (no sha)
    if (error.status === 422 && !sha) {
      if (options?.onConflict === "error") {
        throw createHttpError(`File \"${path}\" already exists.`, 409);
      }

      // Get directory contents to find next available name
      const parentDir = getParentPath(path);
      const { data } = await octokit.rest.repos.getContent({
        owner,
        repo,
        path: parentDir || '.',
        ref: branch,
      });

      if (!Array.isArray(data)) {
        throw new Error('Expected directory listing');
      }

      const basename = path.split('/').pop() || "";
      const lastDotIndex = basename.lastIndexOf(".");
      const filename = lastDotIndex > 0 ? basename.slice(0, lastDotIndex) : basename;
      const extension = lastDotIndex > 0 ? basename.slice(lastDotIndex + 1) : "";
      const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const escapedFilename = escapeRegExp(filename);
      const escapedExtension = escapeRegExp(extension);
      const pattern = extension
        ? new RegExp(`^${escapedFilename}-(\\d+)\\.${escapedExtension}$`)
        : new RegExp(`^${escapedFilename}-(\\d+)$`);
      const maxNumber = Math.max(0, ...data
        .map(file => {
          const match = file.name.match(pattern);
          return match ? parseInt(match[1], 10) : 0;
        }));

      // Try up to 3 times with incrementing numbers
      for (let i = 1; i <= 3; i++) {
        const candidateFilename = extension
          ? `${filename}-${maxNumber + i}.${extension}`
          : `${filename}-${maxNumber + i}`;
        const newPath = `${parentDir ? parentDir + '/' : ''}${candidateFilename}`;
        const fallbackMessage = resolveCommitMessage({
          configObject: options?.configObject,
          templatesOverride: options?.templatesOverride,
          action: "create",
          tokens: buildCommitTokens({
            action: "create",
            owner,
            repo,
            branch,
            path: newPath,
            contentName: options?.contentName,
            user: options?.user,
            userName: options?.committer?.name,
            userEmail: options?.committer?.email,
          }),
        });
        try {
          const response = await octokit.rest.repos.createOrUpdateFileContents({
            owner,
            repo,
            path: newPath,
            message: fallbackMessage,
            content: contentBase64,
            branch,
            committer: options?.committer,
          });

          if (response.data.content && response.data.commit) {
            return response;
          }
        } catch (error: any) {
          if (i === 3 || error.status !== 422) throw error;
          // Continue to next attempt if 422 (file already exists)
        }
      }
    }
    throw error;
  }
};

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ owner: string, repo: string, branch: string, path: string }> }
) {
  try {
    const params = await context.params;
    const sessionResult = await requireApiUserSession();
    if ("response" in sessionResult) return sessionResult.response;
    const user = sessionResult.user;

    const { token } = await getToken(user, params.owner, params.repo, true);
    if (!token) throw new Error("Token not found");

    if (!isContentOperationAllowed("delete", { scope: "settings" }) && params.path === ".pages.yml") {
      throw createHttpError(`Deleting the settings file isn't allowed.`, 403);
    }

    const searchParams = request.nextUrl.searchParams;
    const sha = searchParams.get("sha");
    const type = searchParams.get("type");
    const name = searchParams.get("name");

    if (!type || !["content", "media"].includes(type)) throw new Error(`"type" is required and must be set to "content" or "media".`);
    if (!name && type === "content") throw new Error(`"name" is required.`);
    if (!sha) throw new Error(`"sha" is required.`);

    const config = await getConfig(params.owner, params.repo, params.branch, {
      getToken: async () => token,
    });
    if (!config) throw new Error(`Configuration not found for ${params.owner}/${params.repo}/${params.branch}.`);

    const normalizedPath = normalizePath(params.path);
    if (requiresVisualPageDraft(params.owner, params.repo, params.branch, normalizedPath)) {
      throw createHttpError("Stránku zapojenou do vizuálního editoru nelze smazat.", 409);
    }
    let schema;
    let schemaCommitTemplates: Record<string, string> | undefined;
    let schemaCommitIdentity: "app" | "user" | undefined;

    switch (type) {
      case "content":
        if (!name) throw new Error(`"name" is required for content.`);

        schema = getSchemaByName(config.object, name);
        if (!schema) throw new Error(`Content schema not found for ${name}.`);
        if (!isContentOperationAllowed("delete", { schema })) {
          throw createHttpError(`Deleting entries isn't allowed for "${name}".`, 403);
        }
        schemaCommitTemplates = schema?.commit?.templates;
        schemaCommitIdentity = schema?.commit?.identity;
        
        if (!normalizedPath.startsWith(schema.path)) throw new Error(`Invalid path "${params.path}" for ${type} "${name}".`);
        
        if (schema.subfolders === false && getParentPath(normalizedPath) !== schema.path) {
          throw new Error(`Subfolders are not allowed for collection "${name}".`);
        }
        
        if (getFileExtension(normalizedPath) !== (schema.extension ?? "")) throw new Error(`Invalid extension "${getFileExtension(normalizedPath)}" for ${type} "${name}".`);
        break;
      case "media":
        if (!name) throw new Error(`"name" is required for media.`);

        schema = getSchemaByName(config.object, name, "media");
        if (!schema) throw new Error(`Media schema not found for ${name}.`);
        schemaCommitTemplates = schema?.commit?.templates;
        schemaCommitIdentity = schema?.commit?.identity;

        if (!normalizedPath.startsWith(schema.input)) throw new Error(`Invalid path "${params.path}" for media "${name}".`);

        if (
          schema.extensions?.length > 0 &&
          !schema.extensions.includes(getFileExtension(normalizedPath))
        ) throw new Error(`Invalid extension "${getFileExtension(normalizedPath)}" for media.`);
        break;
    }

    const commitIdentity = resolveCommitIdentity({
      configObject: config.object,
      identityOverride: schemaCommitIdentity,
    });
    const committer = (
      commitIdentity === "user" &&
      user.email
    )
      ? {
          name: user.name?.trim() || user.email,
          email: user.email,
        }
      : undefined;
    
    const octokit = createOctokitInstance(token);
    const response = await octokit.rest.repos.deleteFile({
      owner: params.owner,
      repo: params.repo,
      branch: params.branch,
      path: normalizedPath,
      sha: sha,
      message: resolveCommitMessage({
        configObject: config.object,
        templatesOverride: schemaCommitTemplates,
        action: "delete",
        tokens: buildCommitTokens({
          action: "delete",
          owner: params.owner,
          repo: params.repo,
          branch: params.branch,
          path: normalizedPath,
          contentName: name || undefined,
          user: user.email || user.name || String(user.id || ""),
          userName: committer?.name,
          userEmail: committer?.email,
        }),
      }),
      committer,
    });

    // Update cache after successful deletion
    await updateFileCache(
      type === "content" ? "collection" : "media",
      params.owner,
      params.repo,
      params.branch,
      {
        type: 'delete',
        path: normalizedPath,
        commit: response?.data.commit?.sha
          ? {
              sha: response.data.commit.sha,
              timestamp: new Date(
                response.data.commit.committer?.date ?? new Date().toISOString(),
              ).getTime(),
            }
          : undefined,
      }
    );

    return Response.json({
      status: "success",
      message: `File "${normalizedPath}" deleted successfully.`,
      data: {
        sha: response?.data.commit.sha,
        name: response?.data.content?.name,
        path: response?.data.content?.path,
      }
    });
  } catch (error: any) {
    console.error(error);
    return toErrorResponse(error);
  }
};
