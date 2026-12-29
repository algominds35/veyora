import { z } from "zod";
import { requireProject } from "@/auth/authorize";
import { isActiveJob } from "@/domain/generation";
import { reviewModel } from "@/generation/review";
import { getProjectRepository } from "@/persistence";
import { toPublicConfig } from "@/publishing/public-config";
import { RequestError, respond } from "@/server/respond";
import { reloadWorkspace } from "@/workspace/load";

type Context = { params: Promise<{ id: string }> };

/** Republishes an earlier version instead of the current draft. */
const requestSchema = z.object({ version: z.number().int().positive().optional() });

function refuseDemonstration(notice: string | undefined) {
  if (notice) {
    throw new RequestError(409, "DEMONSTRATION", "The demonstration showroom is always live.");
  }
}

export async function POST(request: Request, context: Context) {
  return respond(async () => {
    const { identity, project } = await requireProject((await context.params).id);
    const body = requestSchema.safeParse(await request.json().catch(() => ({})));
    if (!body.success) {
      throw new RequestError(400, "INVALID_VERSION", "That version does not exist.");
    }
    refuseDemonstration(project.showroomConfig?.specs.fictionalNotice);
    const repository = getProjectRepository();

    let config = project.showroomConfig;
    if (body.data.version) {
      const versions = await repository.listPublications(identity.organizationId, project.id);
      config = versions.find((entry) => entry.version === body.data.version)?.config ?? null;
      if (!config) {
        throw new RequestError(404, "INVALID_VERSION", "That version does not exist.");
      }
    } else {
      const job = await repository.getLatestGenerationJob(identity.organizationId, project.id);
      if (job && isActiveJob(job)) {
        throw new RequestError(409, "ALREADY_RUNNING", "Wait for the showroom to finish generating, then publish it.");
      }
      const blocker = project.propertyModel
        ? reviewModel(project.propertyModel).find((item) => item.level === "required")
        : undefined;
      if (!config || blocker) {
        throw new RequestError(
          409,
          "SHOWROOM_INCOMPLETE",
          blocker ? `Before publishing: ${blocker.title}.` : "Generate the showroom before publishing it.",
        );
      }
      const unapproved = config.scenes.find((scene) => scene.cinematicVideoAssetId && !scene.cinematicApproved);
      if (unapproved) {
        throw new RequestError(409, "SHOWROOM_INCOMPLETE", "Before publishing: approve the cinematic film.");
      }
    }

    await repository.publishProject({
      organizationId: identity.organizationId,
      projectId: project.id,
      config: toPublicConfig({ ...config, slug: project.slug }),
      userId: identity.userId,
    });
    return { workspace: await reloadWorkspace(identity.organizationId, project.id) };
  });
}

export async function DELETE(_request: Request, context: Context) {
  return respond(async () => {
    const { identity, project } = await requireProject((await context.params).id);
    refuseDemonstration(project.showroomConfig?.specs.fictionalNotice);
    await getProjectRepository().unpublishProject(identity.organizationId, project.id);
    return { workspace: await reloadWorkspace(identity.organizationId, project.id) };
  });
}
