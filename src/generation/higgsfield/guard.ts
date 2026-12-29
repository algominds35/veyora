import { createHash } from "node:crypto";
import { estimateCinematicScene, type CinematicEstimate, type CinematicResolution } from "./pricing";

export type SpendLedger = {
  spentUsd: number;
  scenes: number;
  fingerprints: string[];
};

export type GenerationLimits = {
  allowPaid: boolean;
  spendLimitUsd: number;
  sceneQuota: number;
  hasKey: boolean;
};

export class CinematicBlockedError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "CinematicBlockedError";
  }
}

export function fingerprintScene(input: {
  assetId: string;
  kind: string;
  durationSeconds: number;
  resolution: CinematicResolution;
}): string {
  return createHash("sha256")
    .update(`${input.assetId}|${input.kind}|${input.durationSeconds}|${input.resolution}`)
    .digest("hex");
}

export function readGenerationLimits(env: Record<string, string | undefined> = process.env): GenerationLimits {
  const spend = Number(env.HIGGSFIELD_SPEND_LIMIT_USD ?? "0");
  const quota = Number(env.HIGGSFIELD_SCENE_QUOTA ?? "1");
  return {
    allowPaid: env.HIGGSFIELD_ALLOW_PAID === "on",
    spendLimitUsd: Number.isFinite(spend) ? Math.max(0, spend) : 0,
    sceneQuota: Number.isFinite(quota) ? Math.max(0, Math.floor(quota)) : 1,
    hasKey: Boolean(env.HIGGSFIELD_API_KEY?.trim()),
  };
}

export function assertCanGenerate(
  limits: GenerationLimits,
  ledger: SpendLedger,
  estimate: CinematicEstimate,
  fingerprint: string,
): void {
  if (!limits.allowPaid || limits.spendLimitUsd <= 0) {
    throw new CinematicBlockedError(
      "PAID_GENERATION_OFF",
      "Paid Higgsfield generation is switched off. The still image stays in the showroom.",
    );
  }
  if (!limits.hasKey) {
    throw new CinematicBlockedError("NO_KEY", "No Higgsfield API key is configured on the server.");
  }
  if (ledger.fingerprints.includes(fingerprint)) {
    throw new CinematicBlockedError("DUPLICATE", "This scene was already generated. The stored film will be reused.");
  }
  if (ledger.scenes >= limits.sceneQuota) {
    throw new CinematicBlockedError("QUOTA", "This showroom has reached its cinematic scene quota.");
  }
  if (ledger.spentUsd + estimate.usd > limits.spendLimitUsd) {
    throw new CinematicBlockedError(
      "SPEND_LIMIT",
      `This scene would cost about $${estimate.usd.toFixed(3)}, which is over the spending limit.`,
    );
  }
}

export function emptyLedger(): SpendLedger {
  return { spentUsd: 0, scenes: 0, fingerprints: [] };
}

export { estimateCinematicScene };
