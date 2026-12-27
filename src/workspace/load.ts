import { isActiveJob } from "@/domain/generation";
import type { ProjectDetail } from "@/domain/project";
import { propertyModelSchema, type PropertyModel } from "@/generation/model";
import { reviewModel } from "@/generation/review";
import { getProjectRepository } from "@/persistence";
import { hasUnpublishedChanges } from "@/publishing/public-config";
import type { WorkspaceState } from "./state";

function sourceAssets(model: PropertyModel): Set<string> {
  const facts = Object.values(model.facts).filter((fact) => fact !== undefined);
  return new Set(
    [...facts, ...model.residences, ...model.amenities, ...model.images, ...model.plans].flatMap(
      ({ source }) => (source.kind === "customer" ? [] : [source.assetId]),
    ),
  );
}

export async function loadWorkspace(project: ProjectDetail): Promise<WorkspaceState> {
  const repository = getProjectRepository();
  const [job, publications] = await Promise.all([
    repository.getLatestGenerationJob(project.organizationId, project.id),
    repository.listPublications(project.organizationId, project.id),
  ]);
  const model = project.propertyModel ? propertyModelSchema.parse(project.propertyModel) : null;
  const originals = project.assets
    .filter((asset) => asset.sourceAssetId === null)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const present = new Set(originals.map((asset) => asset.id));
  const interrupted = job?.status === "running" && !isActiveJob(job);

  return {
    project: {
      id: project.id,
      name: project.name,
      slug: project.slug,
      status: project.publicationStatus,
      publishedVersion: project.publishedVersion,
      hasUnpublishedChanges: hasUnpublishedChanges(project),
      isDemonstration: Boolean(project.showroomConfig?.specs.fictionalNotice),
    },
    files: originals.map(({ id, originalFilename, mimeType, byteSize }) => ({
      id,
      originalFilename,
      mimeType,
      byteSize,
    })),
    filesChanged:
      model !== null &&
      job !== null &&
      (originals.some((asset) => asset.createdAt > job.createdAt) ||
        [...sourceAssets(model)].some((id) => !present.has(id))),
    job: job && {
      id: job.id,
      status: interrupted ? "failed" : job.status,
      stage: job.stage,
      detail: job.detail,
      error: interrupted
        ? "Generation was interrupted. Your files are safe. Please try again."
        : job.error,
    },
    review: model ? reviewModel(model) : [],
    model,
    config: project.showroomConfig,
    versions: publications.map(({ version, createdAt }) => ({ version, createdAt })),
  };
}

/** Reloads the project so the response shows what was actually stored. */
export async function reloadWorkspace(organizationId: string, projectId: string) {
  const project = await getProjectRepository().getProject(organizationId, projectId);
  return project ? loadWorkspace(project) : null;
}
