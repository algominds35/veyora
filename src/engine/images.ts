export type ImageSize = "thumbnail" | "panorama";

/** Widths the asset routes resize to. 4096 is the largest texture every phone can hold. */
export const IMAGE_WIDTHS: Record<ImageSize, number> = { thumbnail: 640, panorama: 4096 };

/** Uploads are resized by their own route, and files that ship with the site by the image optimizer. */
export function imageUrl(src: string, size: ImageSize): string {
  if (src.startsWith("/api/")) {
    return `${src}?size=${size}`;
  }
  return size === "thumbnail" && /^\/.*\.(?:jpe?g|png|webp)$/i.test(src)
    ? `/_next/image?url=${encodeURIComponent(src)}&w=384&q=75`
    : src;
}
