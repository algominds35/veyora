import { NextResponse } from "next/server";
import { AuthorizationError, requireProject } from "@/auth/authorize";
import { getProjectRepository } from "@/persistence";
import { UploadValidationError, validateUpload } from "@/storage/validate-upload";

const uploadWindows = new Map<string, number[]>();

function allowUpload(organizationId: string): boolean {
  const now = Date.now();
  const windowStart = now - 60_000;
  const recent = (uploadWindows.get(organizationId) ?? []).filter((stamp) => stamp > windowStart);
  if (recent.length >= 40) {
    uploadWindows.set(organizationId, recent);
    return false;
  }
  recent.push(now);
  uploadWindows.set(organizationId, recent);
  return true;
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const { identity, project } = await requireProject(id);

    if (!allowUpload(identity.organizationId)) {
      return NextResponse.json(
        {
          ok: false,
          code: "RATE_LIMITED",
          message: "Too many uploads in a short time. Wait a moment and try again.",
        },
        { status: 429 },
      );
    }

    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json(
        { ok: false, code: "MISSING_FILE", message: "Choose a file to upload." },
        { status: 400 },
      );
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const validated = await validateUpload(file.name, bytes);
    const asset = await getProjectRepository().saveAsset({
      organizationId: identity.organizationId,
      developmentId: project.id,
      originalFilename: validated.originalFilename,
      mimeType: validated.mimeType,
      byteSize: validated.byteSize,
      checksumSha256: validated.checksumSha256,
      kind: validated.kind,
      bytes,
    });

    return NextResponse.json({ ok: true, asset }, { status: 201 });
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return NextResponse.json(
        { ok: false, code: error.code, message: error.message },
        { status: error.status },
      );
    }
    if (error instanceof UploadValidationError) {
      return NextResponse.json(
        { ok: false, code: error.code, message: error.message },
        { status: 400 },
      );
    }
    const message = error instanceof Error ? error.message : "The file could not be saved.";
    return NextResponse.json(
      {
        ok: false,
        code: "UPLOAD_FAILED",
        message: `${message} The original file was not stored.`,
      },
      { status: 500 },
    );
  }
}
