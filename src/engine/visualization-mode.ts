import type { SceneMedia } from "./navigation";
import type { MediaAsset, VisualizationMode } from "./schema";

/** What the buyer's device can draw. Both viewers need WebGL. */
export type ViewerSupport = { webgl: boolean };

/**
 * The ways one view can be shown, best first. A mode is offered only when a real asset for it was
 * supplied: a photograph is never wrapped into a panorama or presented as a model.
 */
export function modesForMedia(media: SceneMedia | null, { webgl }: ViewerSupport): VisualizationMode[] {
  if (!media) {
    return [];
  }
  const modes: VisualizationMode[] = [];
  if (media.panorama && webgl) modes.push("panorama");
  if (media.src) modes.push("image_cinematic");
  if (media.cinematic) modes.push("cinematic_film");
  if (media.model && webgl) modes.push("realtime_3d");
  return modes;
}

/** Uses the way of looking the buyer last chose where this view has it, and the best one elsewhere. */
export function modeForMedia(
  media: SceneMedia | null,
  support: ViewerSupport,
  chosen: VisualizationMode | undefined,
): VisualizationMode {
  const modes = modesForMedia(media, support);
  return chosen && modes.includes(chosen) ? chosen : (modes[0] ?? "image_cinematic");
}

export function hasGenuine3dAsset(assets: MediaAsset[]): boolean {
  return assets.some((asset) => asset.kind === "model_3d");
}

export function hasGenuinePanorama(assets: MediaAsset[]): boolean {
  return assets.some((asset) => asset.kind === "panorama");
}
