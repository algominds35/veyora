import { NextResponse } from "next/server";
import { AuthorizationError, requireIdentity } from "@/auth/authorize";
import { getProjectRepository } from "@/persistence";
import { resizedImage } from "@/storage/resize-image";

export async function GET(request: Request, context: { params: Promise<{ assetId: string }> }) {
  const refuse = (status: number, code: string, message: string) =>
    NextResponse.json({ ok: false, code, message }, { status });
  try {
    const identity = await requireIdentity();
    const { assetId } = await context.params;
    const repository = getProjectRepository();
    const asset = await repository.getAsset(identity.organizationId, assetId);
    if (!asset) {
      return refuse(404, "ASSET_NOT_FOUND", "This asset is not available in the current workspace.");
    }
    const bytes = await repository.readAssetBytes(asset);
    if (!bytes) {
      return refuse(404, "ASSET_MISSING", "The stored original could not be read.");
    }

    const resized = await resizedImage(request, asset.mimeType, bytes);
    if (resized) {
      return new NextResponse(resized, {
        headers: { "Content-Type": "image/webp", "Cache-Control": "private, max-age=3600" },
      });
    }
    return new NextResponse(Buffer.from(bytes), {
      headers: {
        "Content-Type": asset.mimeType,
        "Content-Length": String(bytes.byteLength),
        "Cache-Control": "private, no-store",
        "Content-Disposition": `inline; filename="${asset.originalFilename.replace(/"/g, "")}"`,
      },
    });
  } catch (error) {
    if (error instanceof AuthorizationError) {
      return refuse(error.status, error.code, error.message);
    }
    console.error("Asset read failed", error);
    return refuse(500, "ASSET_ERROR", "The asset could not be read.");
  }
}
