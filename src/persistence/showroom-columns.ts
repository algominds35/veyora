import type { GenerationJobRecord } from "@/domain/generation";
import type { AssetRecord, DevelopmentRecord, ProjectSummary } from "@/domain/project";
import { hasUnpublishedChanges } from "@/publishing/public-config";
import type { SaveShowroomInput } from "./repository";
import { slugifyName, uniqueSlug } from "./slug";
import { thumbnailUrl } from "./thumbnail";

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
export function showroomColumns(
  project: DevelopmentRecord,
  { model, config }: SaveShowroomInput,
  takenSlugs: string[],
) {
  const entry = config.scenes.find((scene) => scene.id === config.entrySceneId);
  // The address follows the name until buyers may have it, then never changes.
  const slug =
    project.publishedVersion === null
      ? uniqueSlug(slugifyName(config.branding.displayName), takenSlugs)
      : project.slug;
  return {
    slug,
    name: config.branding.displayName,
    locationLabel: config.specs.locationLabel ?? "",
    residenceCount: config.residences.length,
    templateId: config.templateId,
    thumbnailAssetId: entry?.mediaAssetId ?? project.thumbnailAssetId,
    propertyModel: model,
    showroomConfig: { ...config, slug, publicationStatus: "draft" as const },
  };
}

export function toSummary(project: DevelopmentRecord, assets: AssetRecord[], enquiryCount: number): ProjectSummary {
  return {
    id: project.id,
    organizationId: project.organizationId,
    slug: project.slug,
    name: project.name,
    locationLabel: project.locationLabel,
    residenceCount: project.residenceCount,
    publicationStatus: project.publicationStatus,
    thumbnailUrl: thumbnailUrl(project, assets),
    hasShowroomConfig: project.showroomConfig !== null,
    hasUnpublishedChanges: hasUnpublishedChanges(project),
    isDemonstration: Boolean(project.showroomConfig?.specs.fictionalNotice),
    enquiryCount,
    updatedAt: project.updatedAt,
  };
}
