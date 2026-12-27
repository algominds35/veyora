import { NextResponse } from "next/server";
import { AuthorizationError, requireIdentity } from "@/auth/authorize";
import { createProjectSchema } from "@/domain/project";
import { getProjectRepository } from "@/persistence";
import { persistenceMode } from "@/persistence/config";

function errorResponse(error: unknown) {
  if (error instanceof AuthorizationError) {
    return NextResponse.json(
      { ok: false, code: error.code, message: error.message },
      { status: error.status },
    );
  }
  const message = error instanceof Error ? error.message : "The project store is unavailable.";
  return NextResponse.json({ ok: false, code: "STORE_ERROR", message }, { status: 500 });
}

export async function GET() {
  try {
    const identity = await requireIdentity();
    const projects = await getProjectRepository().listProjects(identity.organizationId);
    return NextResponse.json({
      ok: true,
      persistence: persistenceMode(),
      organization: {
        id: identity.organizationId,
        name: identity.organizationName,
      },
      projects,
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const identity = await requireIdentity();
    const body: unknown = await request.json();
    const parsed = createProjectSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          code: "INVALID_PROJECT",
          message: "Enter a development name of at least two characters.",
        },
        { status: 400 },
      );
    }

    const project = await getProjectRepository().createProject({
      organizationId: identity.organizationId,
      name: parsed.data.name,
      locationLabel: parsed.data.locationLabel,
    });

    return NextResponse.json({ ok: true, project }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
