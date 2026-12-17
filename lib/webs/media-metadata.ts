import { createHash } from "node:crypto";
import { createHttpError } from "@/lib/api-error";
import type { createOctokitInstance } from "@/lib/utils/octokit";

export const MEDIA_METADATA_PATH = "nastaveni/media-metadata.json";
export type MediaMetadata = { title: string; alt: string; description: string };
export type MediaMetadataEntry = MediaMetadata & { assetSha: string };
export type MediaMetadataIndex = Record<string, MediaMetadataEntry>;
type Github = ReturnType<typeof createOctokitInstance>;
type RepoRef = { owner: string; repo: string; ref: string };

export function mediaPathInFolder(path: string, input: string): boolean {
  const valid = (value: string) => !value.includes("\\") && !/[\u0000-\u001f\u007f]/.test(value)
    && value.split("/").every(part => !!part && part !== "." && part !== "..");
  const root = input.replace(/^\/+|\/+$/g, "");
  return valid(path) && (!root || valid(root) && path.startsWith(root + "/")) && path !== MEDIA_METADATA_PATH;
}

export function readMetadataFields(value: unknown): MediaMetadata {
  if (!value || typeof value !== "object") throw createHttpError("Invalid media metadata.", 400);
  const fields = value as Record<string, unknown>;
  function read(name: keyof MediaMetadata, max: number) {
    const text = fields[name];
    if (typeof text !== "string" || text.length > max) throw createHttpError("Invalid media metadata.", 400);
    return text.trim();
  }
  return { title: read("title", 160), alt: read("alt", 300), description: read("description", 2000) };
}

export function parseMediaMetadata(text: string): MediaMetadataIndex {
  const value = JSON.parse(text);
  if (!value || typeof value !== "object" || Array.isArray(value)) throw createHttpError("Invalid media metadata index.", 422);
  const index: MediaMetadataIndex = Object.create(null);
  for (const [path, entry] of Object.entries(value)) {
    if (!mediaPathInFolder(path, "") || !entry || typeof entry !== "object" || !("assetSha" in entry) ||
      typeof entry.assetSha !== "string" || !/^[a-f0-9]{40}$/.test(entry.assetSha)) {
      throw createHttpError("Invalid media metadata index.", 422);
    }
    index[path] = { ...readMetadataFields(entry), assetSha: entry.assetSha };
  }
  return index;
}

export async function fetchMediaMetadata(github: Github, ref: RepoRef): Promise<MediaMetadataIndex> {
  try {
    const { data } = await github.rest.repos.getContent({ ...ref, path: MEDIA_METADATA_PATH });
    if (Array.isArray(data) || data.type !== "file" || data.encoding !== "base64") {
      throw createHttpError("Invalid media metadata index.", 422);
    }
    return parseMediaMetadata(Buffer.from(data.content, "base64").toString("utf8"));
  } catch (error) {
    if ((error as { status?: number }).status === 404) return Object.create(null);
    throw error;
  }
}

export const encodeMediaMetadata = (index: MediaMetadataIndex) => JSON.stringify(index, null, 2) + "\n";
export const metadataVersion = (entry?: MediaMetadataEntry) => createHash("sha256").update(JSON.stringify(entry ?? null)).digest("hex");

