import type { MediaAsset, ShowroomConfig, VisualizationMode } from "./schema";

export type ModeSelection = {
  mode: VisualizationMode;
  reason: string;
  genuine3dAvailable: boolean;
  genuinePanoramaAvailable: boolean;
};

/**
 * Modes with a working viewer. A mode is added here in the same change as its
 * viewer, so supplying a model or panorama can never take a showroom offline.
 */
const RENDERABLE_MODES: ReadonlySet<VisualizationMode> = new Set(["image_cinematic"]);

export function selectVisualizationMode(
  config: Pick<ShowroomConfig, "assets" | "preferredMode">,
  renderable: ReadonlySet<VisualizationMode> = RENDERABLE_MODES,
): ModeSelection {
  const genuine3dAvailable = hasGenuine3dAsset(config.assets);
  const genuinePanoramaAvailable = hasGenuinePanorama(config.assets);
  const select = (mode: VisualizationMode, reason: string): ModeSelection => ({
    mode,
    reason,
    genuine3dAvailable,
    genuinePanoramaAvailable,
  });

  const supported: Record<VisualizationMode, boolean> = {
    realtime_3d: genuine3dAvailable && renderable.has("realtime_3d"),
    panorama: genuinePanoramaAvailable && renderable.has("panorama"),
    image_cinematic: true,
  };

  if (config.preferredMode && supported[config.preferredMode]) {
    return select(config.preferredMode, "The preferred mode is supported by the supplied assets.");
  }
  if (!config.preferredMode && supported.realtime_3d) {
    return select("realtime_3d", "A genuine architectural model is available.");
  }
  if (!config.preferredMode && supported.panorama) {
    return select("panorama", "Genuine panoramic imagery is available.");
  }
  return select(
    "image_cinematic",
    genuine3dAvailable || genuinePanoramaAvailable
      ? "The supplied model or panorama is stored, and the image-based showroom is used."
      : "The image-based showroom is used. Photographs and floor plans are never treated as a 3D building.",
  );
}

export function hasGenuine3dAsset(assets: MediaAsset[]): boolean {
  return assets.some(
    (asset) =>
      asset.kind === "model_3d" ||
      asset.src.endsWith(".glb") ||
      asset.src.endsWith(".gltf"),
  );
}

export function hasGenuinePanorama(assets: MediaAsset[]): boolean {
  return assets.some((asset) => asset.kind === "panorama");
}
