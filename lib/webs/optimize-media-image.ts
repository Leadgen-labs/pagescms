import sharp from "sharp";
import { createHttpError } from "@/lib/api-error";
import { isAnimatedMediaImage, matchesImageType, MEDIA_SIZE_LIMIT, type MediaImageType } from "./media-image";

const MAX_PIXELS = 40_000_000;
const MAX_SIDE = 2400;
const MIN_BYTES = 256 * 1024;
const sharpFormat = { "image/jpeg": "jpeg", "image/png": "png", "image/webp": "webp" } as const;

export function decodeMediaBase64(content: unknown) {
  if (typeof content !== "string" || !content.length) throw createHttpError("No image data was provided.", 422);
  if (content.length > Math.ceil(MEDIA_SIZE_LIMIT / 3) * 4) {
    throw createHttpError("The image must be at most 8 MiB.", 413);
  }
  const bytes = Buffer.from(content, "base64");
  if (bytes.length > MEDIA_SIZE_LIMIT) throw createHttpError("The image must be at most 8 MiB.", 413);
  if (bytes.toString("base64") !== content) throw createHttpError("Invalid Base64 image data.", 422);
  return bytes;
}

export async function optimizeMediaImage(bytes: Buffer, type: MediaImageType): Promise<Buffer> {
  if (bytes.length > MEDIA_SIZE_LIMIT) throw createHttpError("The image must be at most 8 MiB.", 413);
  if (!bytes.length) throw createHttpError("No image data was provided.", 422);
  if (!matchesImageType(bytes, type)) throw createHttpError("The image data must match the file extension.", 415);

  const image = sharp(bytes, { failOn: "warning", limitInputPixels: MAX_PIXELS, pages: 1 });
  try {
    const metadata = await image.metadata();
    const { width, height } = metadata;
    if (metadata.format !== sharpFormat[type] || !width || !height) {
      throw createHttpError("The image could not be decoded.", 422);
    }
    if (width * height > MAX_PIXELS) throw createHttpError("The image must be at most 40 megapixels.", 413);

    if (isAnimatedMediaImage(bytes, type) || (metadata.pages ?? 1) > 1 ||
      (bytes.length < MIN_BYTES && Math.max(width, height) <= MAX_SIDE)) {
      // Metadata alone can succeed on a truncated file. Validate the first
      // image without decoding all frames or changing the bytes we return.
      await image.stats();
      return bytes;
    }

    const resized = image.autoOrient().resize({
      width: MAX_SIDE, height: MAX_SIDE, fit: "inside", withoutEnlargement: true,
    });
    if (type === "image/png" && metadata.depth === "ushort") {
      resized.pipelineColourspace("rgb16").toColourspace("rgb16");
    }
    const encoded = type === "image/jpeg"
      ? resized.jpeg({ quality: 82, mozjpeg: true })
      : type === "image/png"
        ? resized.png({ compressionLevel: 9, palette: false })
        : resized.webp({ quality: 82, alphaQuality: 100 });
    const result = await encoded.toBuffer();
    return result.length < bytes.length ? result : bytes;
  } catch (error) {
    if (error instanceof Error && "status" in error) throw error;
    if (error instanceof Error && /pixel limit/i.test(error.message)) {
      throw createHttpError("The image must be at most 40 megapixels.", 413);
    }
    throw createHttpError("The image could not be decoded or optimized.", 422);
  }
}
