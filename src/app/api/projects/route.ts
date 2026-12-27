import { requireIdentity } from "@/auth/authorize";
import { createProjectSchema } from "@/domain/project";
import { getProjectRepository } from "@/persistence";
import { RequestError, respond } from "@/server/respond";
import { loadWorkspace } from "@/workspace/load";

export async function GET() {
  return respond(async () => {
    const identity = await requireIdentity();
    return { projects: await getProjectRepository().listProjects(identity.organizationId) };
  });
}

export async function POST(request: Request) {
  return respond(async () => {
    const identity = await requireIdentity();
    const parsed = createProjectSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      throw new RequestError(400, "INVALID_PROJECT", "Enter a development name of at least two characters.");
    }
    const project = await getProjectRepository().createProject({
      organizationId: identity.organizationId,
      name: parsed.data.name,
      locationLabel: parsed.data.locationLabel,
    });
    return { workspace: await loadWorkspace(project) };
  }, 201);
}
