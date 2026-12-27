import { requireProject } from "@/auth/authorize";
import { getProjectRepository } from "@/persistence";
import { RequestError, respond } from "@/server/respond";
import { MAX_UPLOAD_BYTES, UploadValidationError, validateUpload } from "@/storage/validate-upload";

const UPLOADS_PER_MINUTE = 120;
const MULTIPART_OVERHEAD = 1024 * 1024;
const uploadWindows = new Map<string, number[]>();

function allowUpload(organizationId: string): boolean {
  const now = Date.now();
  const recent = (uploadWindows.get(organizationId) ?? []).filter((stamp) => stamp > now - 60_000);
  const allowed = recent.length < UPLOADS_PER_MINUTE;
  uploadWindows.set(organizationId, allowed ? [...recent, now] : recent);
  return allowed;
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    const { identity, project } = await requireProject((await context.params).id);
    if (!allowUpload(identity.organizationId)) {
      throw new RequestError(429, "RATE_LIMITED", "Too many uploads in a short time. Wait a moment and try again.");
    }
    if (Number(request.headers.get("content-length")) > MAX_UPLOAD_BYTES + MULTIPART_OVERHEAD) {
      throw new RequestError(413, "FILE_TOO_LARGE", "This file is too large.");
    }

    const file = (await request.formData()).get("file");
    if (!(file instanceof File)) {
      throw new RequestError(400, "MISSING_FILE", "Choose a file to upload.");
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    let validated;
    try {
      validated = await validateUpload(file.name, bytes);
    } catch (error) {
      if (error instanceof UploadValidationError) {
        throw new RequestError(400, error.code, error.message);
      }
      throw error;
    }
    const { id, originalFilename, mimeType, byteSize } = await getProjectRepository().saveAsset({
      organizationId: identity.organizationId,
      developmentId: project.id,
      originalFilename: validated.originalFilename,
      mimeType: validated.mimeType,
      byteSize: validated.byteSize,
      checksumSha256: validated.checksumSha256,
      kind: validated.kind,
      bytes,
    });
    return { file: { id, originalFilename, mimeType, byteSize } };
  }, 201);
}
