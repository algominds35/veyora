export const HIGGSFIELD_API = "https://api.higgsfield.ai";
export const HIGGSFIELD_MODEL = "kling-video/v4.5-preview/image-to-video";

/** Documented Kling 4.5 Preview image-to-video prices, in US dollars per second. */
export const KLING_45_USD_PER_SECOND = {
  "480p": 0.049,
  "1080p": 0.197,
} as const;

export type CinematicResolution = keyof typeof KLING_45_USD_PER_SECOND;

export type CinematicEstimate = {
  model: typeof HIGGSFIELD_MODEL;
  durationSeconds: number;
  resolution: CinematicResolution;
  usd: number;
};

export function estimateCinematicScene(
  durationSeconds = 5,
  resolution: CinematicResolution = "480p",
): CinematicEstimate {
  const seconds = Math.min(45, Math.max(3, Math.round(durationSeconds)));
  const usd = Number((seconds * KLING_45_USD_PER_SECOND[resolution]).toFixed(3));
  return { model: HIGGSFIELD_MODEL, durationSeconds: seconds, resolution, usd };
}
