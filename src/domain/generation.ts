export const GENERATION_STAGES = [
  { key: "reading", label: "Reading your files" },
  { key: "media", label: "Preparing images and floor plans" },
  { key: "analysis", label: "Matching details to images" },
  { key: "assembly", label: "Building your showroom" },
] as const;

export type GenerationStage = (typeof GENERATION_STAGES)[number]["key"];

export type GenerationJobRecord = {
  id: string;
  organizationId: string;
  developmentId: string;
  status: "running" | "succeeded" | "failed";
  stage: GenerationStage;
  /** What is being worked on right now, for example "northlight.pdf, page 3 of 7". */
  detail: string;
  method: "rules" | "ai";
  error: string | null;
  usage: { model: string; inputTokens: number; outputTokens: number } | null;
  createdAt: string;
  updatedAt: string;
  finishedAt: string | null;
};

/** A run that stops reporting was interrupted, for example by a restart. */
export const GENERATION_STALE_MS = 5 * 60 * 1000;

export function isActiveJob(job: GenerationJobRecord, now = Date.now()): boolean {
  return job.status === "running" && now - Date.parse(job.updatedAt) < GENERATION_STALE_MS;
}
