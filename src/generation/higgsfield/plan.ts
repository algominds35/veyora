import type { MediaAsset } from "@/engine/schema";
import { assertCanGenerate, emptyLedger, fingerprintScene, readGenerationLimits, type SpendLedger } from "./guard";
import { estimateCinematicScene } from "./pricing";
import { promptFor, suitableArchitecturalImages } from "./suitable";

export type CinematicPlan = {
  assetId: string;
  kind: string;
  prompt: string;
  estimate: ReturnType<typeof estimateCinematicScene>;
  fingerprint: string;
  paidGeneration: "blocked" | "ready";
  reason?: string;
};

/** Plans one scene. This stage never submits a paid request. */
export function planOneCinematicScene(assets: MediaAsset[], ledger: SpendLedger = emptyLedger()): CinematicPlan | null {
  const image = suitableArchitecturalImages(assets)[0];
  if (!image) return null;
  const estimate = estimateCinematicScene(5, "480p");
  const fingerprint = fingerprintScene({
    assetId: image.assetId,
    kind: image.kind,
    durationSeconds: estimate.durationSeconds,
    resolution: estimate.resolution,
  });
  const limits = readGenerationLimits();
  try {
    assertCanGenerate(limits, ledger, estimate, fingerprint);
    return {
      assetId: image.assetId,
      kind: image.kind,
      prompt: promptFor(image.kind),
      estimate,
      fingerprint,
      paidGeneration: "ready",
    };
  } catch (error) {
    return {
      assetId: image.assetId,
      kind: image.kind,
      prompt: promptFor(image.kind),
      estimate,
      fingerprint,
      paidGeneration: "blocked",
      reason: error instanceof Error ? error.message : "Generation is blocked.",
    };
  }
}
