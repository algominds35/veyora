import { requireProject } from "@/auth/authorize";
import { planOneCinematicScene } from "@/generation/higgsfield/plan";
import { RequestError, respond } from "@/server/respond";

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    const { project } = await requireProject((await context.params).id);
    const assets = project.showroomConfig?.assets ?? [];
    const plan = planOneCinematicScene(assets);
    if (!plan) {
      throw new RequestError(400, "NO_SCENE", "No architectural image is available for a cinematic scene.");
    }
    return {
      plan,
      submitted: false,
      message: "No Higgsfield request was sent. The still image remains the showroom fallback.",
    };
  });
}
