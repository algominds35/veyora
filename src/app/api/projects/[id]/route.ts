import { requireProject } from "@/auth/authorize";
import { getProjectRepository } from "@/persistence";
import { respond } from "@/server/respond";
import { loadWorkspace } from "@/workspace/load";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  return respond(async () => {
    const { project } = await requireProject((await context.params).id);
    return { workspace: await loadWorkspace(project) };
  });
}

export async function DELETE(_request: Request, context: Context) {
  return respond(async () => {
    const { identity, project } = await requireProject((await context.params).id);
    await getProjectRepository().deleteProject(identity.organizationId, project.id);
    return {};
  });
}
