import { NextResponse } from "next/server";
import { AuthorizationError, requireProject } from "@/auth/authorize";
import { getProjectRepository } from "@/persistence";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const { identity } = await requireProject(id);
    const project = await getProjectRepository().publishProject(identity.organizationId, id);
    return NextResponse.json({
      ok: true,
      project: {
        id: project.id,
        slug: project.slug,
        publicationStatus: project.publicationStatus,
      },
    });
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return NextResponse.json(
        { ok: false, code: error.code, message: error.message },
        { status: error.status },
      );
    }
    if (error instanceof Error && error.message === "SHOWROOM_INCOMPLETE") {
      return NextResponse.json(
        {
          ok: false,
          code: "SHOWROOM_INCOMPLETE",
          message:
            "This draft cannot be published yet. A complete showroom configuration is required. Automatic generation arrives in a later phase.",
        },
        { status: 409 },
      );
    }
    const message = error instanceof Error ? error.message : "The project could not be published.";
    return NextResponse.json({ ok: false, code: "PUBLISH_FAILED", message }, { status: 500 });
  }
}
