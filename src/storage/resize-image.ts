import sharp from "sharp";
import { IMAGE_WIDTHS, type ImageSize } from "@/engine/images";
import { isImageMime } from "./validate-upload";

const QUALITY: Record<ImageSize, number> = { thumbnail: 78, panorama: 84 };

/** The smaller copy asked for with `?size=`, or null when the original should be sent. */
export async function resizedImage(request: Request, mimeType: string, bytes: Uint8Array): Promise<Uint8Array<ArrayBuffer> | null> {
  const size = new URL(request.url).searchParams.get("size");
  if ((size !== "thumbnail" && size !== "panorama") || !isImageMime(mimeType)) {
    return null;
  }
  const resized = await sharp(bytes)
    .rotate()
    .resize({ width: IMAGE_WIDTHS[size], withoutEnlargement: true })
    .webp({ quality: QUALITY[size] })
    .toBuffer();
  return new Uint8Array(resized);
}
