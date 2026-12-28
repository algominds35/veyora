import type { GenerationJobRecord } from "@/domain/generation";
import { UNTITLED_PROJECT, type AssetRecord, type ProjectDetail } from "@/domain/project";
import { getProjectRepository } from "@/persistence";
import { sha256Hex } from "@/storage/validate-upload";
import { configuredAnalyst } from "./ai/openai";
import { generateShowroom, GenerationInputError } from "./generate";
import type { PropertyModel } from "./model";
import { pictureRecognizer } from "./vision/recognizer";
import { textReader } from "./vision/text-reader";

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
    models: [],
    marks: [],
    notices: [],
    dismissed: [],
    removed: [],
    ...previous,
    facts,
  };
}

/**
 * Decoding a brochure keeps the processor busy, so one runs at a time and the
 * server stays responsive for everyone else. Shared across route bundles.
 */
const shared = globalThis as typeof globalThis & { veyoraGenerationQueue?: Promise<void> };

function takeTurn(work: () => Promise<void>): { waiting: boolean; finished: Promise<void> } {
  const ahead = shared.veyoraGenerationQueue;
  const finished = (ahead ?? Promise.resolve()).then(work);
  const settled = finished.catch(() => undefined).then(() => {
    if (shared.veyoraGenerationQueue === settled) {
      shared.veyoraGenerationQueue = undefined;
    }
  });
  shared.veyoraGenerationQueue = settled;
  return { waiting: ahead !== undefined, finished };
}

/** Runs one generation to its end. Every outcome is written to the job. */
export async function runGeneration(job: GenerationJobRecord): Promise<void> {
  const repository = getProjectRepository();
  const heartbeat = setInterval(() => {
    void repository.updateGenerationJob(job.id, {}).catch(() => undefined);
  }, HEARTBEAT_MS);

  const { waiting, finished } = takeTurn(() => generate(job));
  try {
    if (waiting) {
      await repository.updateGenerationJob(job.id, { detail: "Waiting for another showroom to finish" });
    }
    await finished;
  } finally {
    clearInterval(heartbeat);
  }
}

async function generate(job: GenerationJobRecord): Promise<void> {
  const repository = getProjectRepository();
  const analyst = configuredAnalyst();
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
        .filter((asset: AssetRecord) => asset.sourceAssetId === null && asset.removedAt === null)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
      previous: withCustomerDetails(project),
      analyst,
      recognizer: await pictureRecognizer(),
      textReader: await textReader(),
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
  }
}
