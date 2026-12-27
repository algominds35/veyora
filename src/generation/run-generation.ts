import type { GenerationJobRecord } from "@/domain/generation";
import { UNTITLED_PROJECT, type AssetRecord, type ProjectDetail } from "@/domain/project";
import { getProjectRepository } from "@/persistence";
import { sha256Hex } from "@/storage/validate-upload";
import { configuredAnalyst } from "./ai/openai";
import { generateShowroom, GenerationInputError } from "./generate";
import type { PropertyModel } from "./model";

const HEARTBEAT_MS = 30_000;

/** Names and locations typed by the customer outrank whatever the brochure says. */
export function withCustomerDetails(project: ProjectDetail): PropertyModel | null {
  const previous = project.propertyModel ?? null;
  const facts: PropertyModel["facts"] = { ...previous?.facts };
  const typed = (value: string) => ({
    value,
    source: { kind: "customer" as const },
    confidence: "confirmed" as const,
  });
  if (project.name !== UNTITLED_PROJECT && project.name !== facts.name?.value) {
    facts.name = typed(project.name);
  }
  if (project.locationLabel && project.locationLabel !== facts.location?.value) {
    facts.location = typed(project.locationLabel);
  }
  return {
    version: 1,
    method: "rules",
    areaUnit: "sqm",
    residences: [],
    amenities: [],
    images: [],
    plans: [],
    notices: [],
    dismissed: [],
    ...previous,
    facts,
  };
}

/** Runs one generation to its end. Every outcome is written to the job. */
export async function runGeneration(job: GenerationJobRecord): Promise<void> {
  const repository = getProjectRepository();
  const analyst = configuredAnalyst();
  const heartbeat = setInterval(() => {
    void repository.updateGenerationJob(job.id, {}).catch(() => undefined);
  }, HEARTBEAT_MS);

  try {
    const project = await repository.getProject(job.organizationId, job.developmentId);
    if (!project) {
      throw new GenerationInputError("This project no longer exists.");
    }
    const result = await generateShowroom({
      identity: {
        organizationId: project.organizationId,
        developmentId: project.id,
        slug: project.slug,
        fallbackName: project.name,
      },
      assets: project.assets
        .filter((asset: AssetRecord) => asset.sourceAssetId === null)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
      previous: withCustomerDetails(project),
      analyst,
      readAsset: (asset) => repository.readAssetBytes(asset),
      saveDerived: async (derived) => {
        const bytes = new Uint8Array(derived.bytes);
        return repository.saveAsset({
          organizationId: project.organizationId,
          developmentId: project.id,
          originalFilename: derived.filename,
          mimeType: derived.mimeType,
          byteSize: bytes.byteLength,
          checksumSha256: await sha256Hex(bytes),
          kind: derived.kind,
          bytes,
          sourceAssetId: derived.sourceAssetId,
          sourcePage: derived.sourcePage,
        });
      },
      report: (stage, detail) => repository.updateGenerationJob(job.id, { stage, detail }),
    });
    await repository.saveShowroom(project.organizationId, project.id, result);
    await repository.updateGenerationJob(job.id, {
      status: "succeeded",
      detail: "",
      method: result.model.method,
      usage: analyst?.usage ?? null,
      finishedAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error("Showroom generation failed", { jobId: job.id, error });
    await repository.updateGenerationJob(job.id, {
      status: "failed",
      error:
        error instanceof GenerationInputError
          ? error.message
          : "Something went wrong while building the showroom. Your files are safe. Please try again.",
      usage: analyst?.usage ?? null,
      finishedAt: new Date().toISOString(),
    });
  } finally {
    clearInterval(heartbeat);
  }
}
