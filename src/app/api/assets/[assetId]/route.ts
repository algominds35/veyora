import { NextResponse } from "next/server";
import { AuthorizationError, requireIdentity } from "@/auth/authorize";
import { getProjectRepository } from "@/persistence";

export async function GET(
  _request: Request,
  context: { params: Promise<{ assetId: string }> },
) {
  try {
    const identity = await requireIdentity();
    const { assetId } = await context.params;
    const repository = getProjectRepository();
    const asset = await repository.getAsset(identity.organizationId, assetId);
    if (!asset) {
      return NextResponse.json(
        { ok: false, code: "ASSET_NOT_FOUND", message: "This asset is not available in the current workspace." },
        { status: 404 },
      );
    }

    const bytes = await repository.readAssetBytes(asset);
    if (!bytes) {
      return NextResponse.json(
        { ok: false, code: "ASSET_MISSING", message: "The stored original could not be read." },
        { status: 404 },
      );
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
      return NextResponse.json(
        { ok: false, code: error.code, message: error.message },
        { status: error.status },
      );
    }
    return NextResponse.json(
      { ok: false, code: "ASSET_ERROR", message: "The asset could not be read." },
      { status: 500 },
    );
  }
}
