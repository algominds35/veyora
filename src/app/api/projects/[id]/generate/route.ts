import { after, NextResponse } from "next/server";
import { AuthorizationError, requireProject } from "@/auth/authorize";
import { isActiveJob } from "@/domain/generation";
import { reviewModel } from "@/generation/review";
import { runGeneration } from "@/generation/run-generation";
import { getProjectRepository } from "@/persistence";
import { GenerationInProgressError } from "@/persistence/repository";

export const maxDuration = 300;

function failure(error: unknown) {
  if (error instanceof AuthorizationError) {
    return NextResponse.json({ ok: false, code: error.code, message: error.message }, { status: error.status });
  }
  if (error instanceof GenerationInProgressError) {
    return NextResponse.json({ ok: false, code: "ALREADY_RUNNING", message: error.message }, { status: 409 });
  }
  console.error("Generation request failed", error);
  return NextResponse.json(
    { ok: false, code: "GENERATION_ERROR", message: "The showroom could not be generated. Please try again." },
    { status: 500 },
  );
}

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { identity, project } = await requireProject((await context.params).id);
    const job = await getProjectRepository().getLatestGenerationJob(identity.organizationId, project.id);
    const interrupted = job?.status === "running" && !isActiveJob(job);
    return NextResponse.json({
      ok: true,
      job: job && {
        id: job.id,
        status: interrupted ? "failed" : job.status,
        stage: job.stage,
        detail: job.detail,
        method: job.method,
        error: interrupted ? "Generation was interrupted. Your files are safe. Please try again." : job.error,
      },
      review: project.propertyModel ? reviewModel(project.propertyModel) : [],
    });
  } catch (error) {
    return failure(error);
  }
}

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { identity, project } = await requireProject((await context.params).id);
    const hasMaterial = project.assets.some(
      (asset) => asset.mimeType === "application/pdf" || asset.mimeType.startsWith("image/"),
    );
    if (!hasMaterial) {
      return NextResponse.json(
        { ok: false, code: "NO_MATERIAL", message: "Upload a brochure or at least one property image first." },
        { status: 400 },
      );
    }
    const job = await getProjectRepository().startGenerationJob(identity.organizationId, project.id);
    after(() => runGeneration(job));
    return NextResponse.json({ ok: true, jobId: job.id }, { status: 202 });
  } catch (error) {
    return failure(error);
  }
}
