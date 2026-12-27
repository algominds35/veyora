import { after } from "next/server";
import { requireProject } from "@/auth/authorize";
import { runGeneration } from "@/generation/run-generation";
import { getProjectRepository } from "@/persistence";
import { GenerationInProgressError } from "@/persistence/repository";
import { RequestError, respond } from "@/server/respond";
import { reloadWorkspace } from "@/workspace/load";

export const maxDuration = 300;

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    const { identity, project } = await requireProject((await context.params).id);
    const hasMaterial = project.assets.some(
      (asset) =>
        asset.sourceAssetId === null &&
        (asset.mimeType === "application/pdf" || asset.mimeType.startsWith("image/")),
    );
    if (!hasMaterial) {
      throw new RequestError(400, "NO_MATERIAL", "Upload a brochure or at least one property image first.");
    }
    try {
      const job = await getProjectRepository().startGenerationJob(identity.organizationId, project.id);
      after(() => runGeneration(job));
    } catch (error) {
      if (error instanceof GenerationInProgressError) {
        throw new RequestError(409, "ALREADY_RUNNING", error.message);
      }
      throw error;
    }
    return { workspace: await reloadWorkspace(identity.organizationId, project.id) };
  }, 202);
}
