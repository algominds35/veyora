import { NextResponse } from "next/server";
import { AuthorizationError, requireProject } from "@/auth/authorize";
import { updateProjectSchema } from "@/domain/project";
import { getProjectRepository } from "@/persistence";

function errorResponse(error: unknown) {
  if (error instanceof AuthorizationError) {
    return NextResponse.json(
      { ok: false, code: error.code, message: error.message },
      { status: error.status },
    );
  }
  const message = error instanceof Error ? error.message : "The project could not be loaded.";
  return NextResponse.json({ ok: false, code: "STORE_ERROR", message }, { status: 500 });
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const { project } = await requireProject(id);
    return NextResponse.json({ ok: true, project });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const { identity } = await requireProject(id);
    const body: unknown = await request.json();
    const parsed = updateProjectSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, code: "INVALID_PROJECT", message: "The project details are invalid." },
        { status: 400 },
      );
    }
    const project = await getProjectRepository().updateProject(
      identity.organizationId,
      id,
      parsed.data,
    );
    if (!project) {
      return NextResponse.json(
        { ok: false, code: "PROJECT_NOT_FOUND", message: "This project is not available in the current workspace." },
        { status: 404 },
      );
    }
    return NextResponse.json({ ok: true, project });
  } catch (error) {
    return errorResponse(error);
  }
}
