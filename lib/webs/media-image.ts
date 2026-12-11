import { isContentRepoName, isContentRepoOwner } from "./content-repositories";

export const MEDIA_SIZE_LIMIT = 8 * 1024 * 1024;
export const MEDIA_JSON_BODY_LIMIT = 11 * 1024 * 1024;
export const MEDIA_FORM_BODY_LIMIT = MEDIA_SIZE_LIMIT + 16 * 1024;

const imageTypes = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" } as const;
export type MediaImageType = typeof imageTypes[keyof typeof imageTypes];

export function mediaImageType(path: string): MediaImageType | undefined {
  const extension = /\.([a-z]+)$/i.exec(path)?.[1].toLowerCase();
  return extension && Object.hasOwn(imageTypes, extension) ? imageTypes[extension as keyof typeof imageTypes] : undefined;
}

export function managedMediaImageType(owner: string, repo: string, path: string) {
  return path.startsWith("media/") && isContentRepoOwner(owner) && isContentRepoName(repo) ? mediaImageType(path) : undefined;
}

const pngSignature = [137, 80, 78, 71, 13, 10, 26, 10];
function tagAt(bytes: Uint8Array, offset: number, tag: string) {
  for (let index = 0; index < tag.length; index++) {
    if (bytes[offset + index] !== tag.charCodeAt(index)) return false;
  }
  return true;
}

export function matchesImageType(bytes: Uint8Array, mime: MediaImageType) {
  if (mime === "image/jpeg") return bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  if (mime === "image/png") return pngSignature.every((byte, index) => bytes[index] === byte);
  return tagAt(bytes, 0, "RIFF") && tagAt(bytes, 8, "WEBP");
}

// libvips can report only the default PNG image for an APNG. Inspect container
// chunks before decoding, rather than looking for marker strings in pixel data.
export function isAnimatedMediaImage(bytes: Uint8Array, mime: MediaImageType) {
  if (mime === "image/jpeg" || !matchesImageType(bytes, mime)) return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (mime === "image/png") {
    for (let offset = 8; offset + 12 <= bytes.length;) {
      const length = view.getUint32(offset);
      if (length > bytes.length - offset - 12) break;
      if (length === 8 && tagAt(bytes, offset + 4, "acTL")) return true;
      if (tagAt(bytes, offset + 4, "IEND")) break;
      offset += 12 + length;
    }
  } else {
    const end = Math.min(bytes.length, view.getUint32(4, true) + 8);
    for (let offset = 12; offset + 8 <= end;) {
      const length = view.getUint32(offset + 4, true);
      if (length > end - offset - 8) break;
      if (tagAt(bytes, offset, "ANIM") || tagAt(bytes, offset, "ANMF") ||
        (length === 10 && tagAt(bytes, offset, "VP8X") && (bytes[offset + 8] & 2) !== 0)) return true;
      offset += 8 + length + (length % 2);
    }
  }
  return false;
}
