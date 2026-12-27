import type { GenerationJobRecord } from "@/domain/generation";
import type { AssetRecord } from "@/domain/project";
import type { PublicationStatus, ShowroomConfig } from "@/engine/schema";
import type { PropertyModel } from "@/generation/model";
import type { ReviewItem } from "@/generation/review";

export type WorkspaceFile = Pick<AssetRecord, "id" | "originalFilename" | "mimeType" | "byteSize">;

/** Everything the creation flow needs about one project. */
export type WorkspaceState = {
  project: {
    id: string;
    name: string;
    slug: string;
    status: PublicationStatus;
    publishedVersion: number | null;
    hasUnpublishedChanges: boolean;
    isDemonstration: boolean;
  };
  files: WorkspaceFile[];
  /** Files were added or removed after the showroom was generated. */
  filesChanged: boolean;
  job: Pick<GenerationJobRecord, "id" | "status" | "stage" | "detail" | "error"> | null;
  review: ReviewItem[];
  model: PropertyModel | null;
  config: ShowroomConfig | null;
  versions: Array<{ version: number; createdAt: string }>;
};

export const STEPS = ["upload", "generate", "review", "publish"] as const;
export type Step = (typeof STEPS)[number];

export function isStep(value: unknown): value is Step {
  return STEPS.includes(value as Step);
}

export function canOpenStep(step: Step, workspace: WorkspaceState | null): boolean {
  if (step === "upload") {
    return true;
  }
  if (!workspace) {
    return false;
  }
  if (step === "generate") {
    return workspace.job !== null;
  }
  return workspace.config !== null && workspace.job?.status !== "running";
}

export function defaultStep(workspace: WorkspaceState | null): Step {
  if (workspace?.job?.status === "running" || (workspace?.job?.status === "failed" && !workspace.config)) {
    return "generate";
  }
  if (!workspace?.config) {
    return "upload";
  }
  const { status, hasUnpublishedChanges } = workspace.project;
  return status === "published" && !hasUnpublishedChanges ? "publish" : "review";
}
