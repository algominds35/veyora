import type { GenerationJobRecord } from "@/domain/generation";
import type { DevelopmentRecord } from "@/domain/project";
import type { SaveShowroomInput } from "./repository";

export function newGenerationJob(organizationId: string, developmentId: string): GenerationJobRecord {
  const now = new Date().toISOString();
  return {
    id: `job-${crypto.randomUUID()}`,
    organizationId,
    developmentId,
    status: "running",
    stage: "reading",
    detail: "",
    method: "rules",
    error: null,
    usage: null,
    createdAt: now,
    updatedAt: now,
    finishedAt: null,
  };
}

/** Project fields that follow from its showroom, so lists and cards match the content. */
export function showroomColumns(project: DevelopmentRecord, { model, config }: SaveShowroomInput) {
  const entry = config.scenes.find((scene) => scene.id === config.entrySceneId);
  return {
    name: config.branding.displayName,
    locationLabel: config.specs.locationLabel ?? project.locationLabel,
    residenceCount: config.residences.length,
    templateId: config.templateId,
    thumbnailAssetId: entry?.mediaAssetId ?? project.thumbnailAssetId,
    propertyModel: model,
    showroomConfig: { ...config, publicationStatus: project.publicationStatus },
  };
}
