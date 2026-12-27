import type { MediaAsset, ShowroomConfig, VisualizationMode } from "./schema";

export type ModeSelection = {
  mode: VisualizationMode;
  reason: string;
  genuine3dAvailable: boolean;
  genuinePanoramaAvailable: boolean;
};

export function selectVisualizationMode(
  config: Pick<ShowroomConfig, "assets" | "preferredMode">,
): ModeSelection {
  const genuine3dAvailable = hasGenuine3dAsset(config.assets);
  const genuinePanoramaAvailable = hasGenuinePanorama(config.assets);

  if (config.preferredMode === "realtime_3d") {
    if (genuine3dAvailable) {
      return {
        mode: "realtime_3d",
        reason: "A GLB or glTF model is present, so real-time 3D can be used.",
        genuine3dAvailable,
        genuinePanoramaAvailable,
      };
    }
    return {
      mode: "image_cinematic",
      reason:
        "Real-time 3D was requested, but no genuine architectural model is available. Photographs and floor plans are not treated as a navigable 3D building.",
      genuine3dAvailable,
      genuinePanoramaAvailable,
    };
  }

  if (config.preferredMode === "panorama") {
    if (genuinePanoramaAvailable) {
      return {
        mode: "panorama",
        reason: "Genuine panoramic imagery is present.",
        genuine3dAvailable,
        genuinePanoramaAvailable,
      };
    }
    return {
      mode: "image_cinematic",
      reason:
        "Panorama mode was requested, but no genuine panoramic images are available.",
      genuine3dAvailable,
      genuinePanoramaAvailable,
    };
  }

  if (genuine3dAvailable) {
    return {
      mode: "realtime_3d",
      reason: "A genuine architectural model is available.",
      genuine3dAvailable,
      genuinePanoramaAvailable,
    };
  }

  if (genuinePanoramaAvailable) {
    return {
      mode: "panorama",
      reason: "Genuine panoramic imagery is available.",
      genuine3dAvailable,
      genuinePanoramaAvailable,
    };
  }

  return {
    mode: "image_cinematic",
    reason:
      "Ordinary architectural images and floor plans are available, so the cinematic image-based showroom is used.",
    genuine3dAvailable,
    genuinePanoramaAvailable,
  };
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
