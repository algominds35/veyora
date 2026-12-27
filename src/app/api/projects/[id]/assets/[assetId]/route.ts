import { requireProject } from "@/auth/authorize";
import { getProjectRepository } from "@/persistence";
import { RequestError, respond } from "@/server/respond";
import { reloadWorkspace } from "@/workspace/load";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string; assetId: string }> },
) {
  return respond(async () => {
    const { id, assetId } = await context.params;
    const { identity } = await requireProject(id);
    if (!(await getProjectRepository().removeAsset(identity.organizationId, id, assetId))) {
      throw new RequestError(404, "ASSET_NOT_FOUND", "This file is no longer part of the project.");
    }
    return { workspace: await reloadWorkspace(identity.organizationId, id) };
  });
}
