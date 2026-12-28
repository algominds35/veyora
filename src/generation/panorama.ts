import sharp from "sharp";

export type PanoramaReading = "panorama" | "claimed" | "picture";

/**
 * A 360° view needs a full equirectangular image, which is always twice as wide as it is tall.
 * `claimed` is a file named as a panorama that is not one, and would look bent if it were wrapped.
 */
export async function readPanorama(bytes: Uint8Array, namedAsPanorama: boolean): Promise<PanoramaReading> {
  const { autoOrient, xmp } = await sharp(bytes).metadata().catch(() => ({ autoOrient: undefined, xmp: undefined }));
  const ratio = autoOrient ? autoOrient.width / autoOrient.height : 0;
  const declared = /ProjectionType[^a-z]{1,4}equirectangular/i.test(xmp?.toString("utf8") ?? "");
  if (Math.abs(ratio - 2) <= 0.04 && (namedAsPanorama || declared)) {
    return "panorama";
  }
  return namedAsPanorama ? "claimed" : "picture";
}

/** "Roof garden 360 pano" names the same place as "Roof garden". */
export function withoutPanoramaWords(name: string): string {
  return name.replace(/\b(?:360(?:\s?°|\s?deg(?:rees)?)?|pano(?:rama|ramic)?|equirectangular|vr)(?=\s|$)/gi, " ").replace(/\s+/g, " ").trim();
}
