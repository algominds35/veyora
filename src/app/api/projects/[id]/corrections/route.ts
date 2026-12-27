import { requireProject } from "@/auth/authorize";
import { isActiveJob } from "@/domain/generation";
import { assembleShowroom } from "@/generation/assemble";
import { applyCorrection, CorrectionError, correctionSchema } from "@/generation/corrections";
import { propertyModelSchema } from "@/generation/model";
import { getProjectRepository } from "@/persistence";
import { RequestError, respond } from "@/server/respond";
import { reloadWorkspace } from "@/workspace/load";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    const { identity, project } = await requireProject((await context.params).id);
    const correction = correctionSchema.safeParse(await request.json().catch(() => null));
    if (!correction.success) {
      throw new RequestError(400, "INVALID_CORRECTION", "That value is not valid. Please check it and try again.");
    }
    if (!project.propertyModel) {
      throw new RequestError(409, "NOT_GENERATED", "Generate the showroom before editing it.");
    }
    const repository = getProjectRepository();
    const job = await repository.getLatestGenerationJob(identity.organizationId, project.id);
    if (job && isActiveJob(job)) {
      throw new RequestError(409, "ALREADY_RUNNING", "Wait for the showroom to finish generating, then make this change.");
    }

    let model;
    try {
      model = propertyModelSchema.parse(
        applyCorrection(propertyModelSchema.parse(project.propertyModel), correction.data),
      );
    } catch (error) {
      if (error instanceof CorrectionError) {
        throw new RequestError(400, "INVALID_CORRECTION", error.message);
      }
      throw error;
    }
    const config = assembleShowroom(model, {
      organizationId: project.organizationId,
      developmentId: project.id,
      slug: project.slug,
      fallbackName: project.name,
    });
    await repository.saveShowroom(identity.organizationId, project.id, { model, config });
    return { workspace: await reloadWorkspace(identity.organizationId, project.id) };
  });
}
