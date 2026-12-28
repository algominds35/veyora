import { NextResponse } from "next/server";
import { getProjectRepository } from "@/persistence";
import { publicAssetPath } from "@/publishing/public-config";
import { resizedImage } from "@/storage/resize-image";

export async function GET(
  request: Request,
  context: { params: Promise<{ assetId: string }> },
) {
  const { assetId } = await context.params;
  const repository = getProjectRepository();
  await repository.ensureReady();
  const asset = await repository.getAssetById(assetId);
  if (!asset) {
    return NextResponse.json(
      { ok: false, code: "ASSET_NOT_FOUND", message: "This asset is not public." },
      { status: 404 },
    );
  }

  const development = await repository.getProject(asset.organizationId, asset.developmentId);
  // Brochures, inventories and unused images stay private even when the project is live.
  const shown =
    development?.publicationStatus === "published" &&
    development.publishedConfig?.assets.some((entry) => entry.src === publicAssetPath(assetId));
  if (!shown) {
    return NextResponse.json(
      { ok: false, code: "ASSET_NOT_FOUND", message: "This asset is not public." },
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

  const resized = await resizedImage(request, asset.mimeType, bytes);
  if (resized) {
    return new NextResponse(resized, {
      headers: { "Content-Type": "image/webp", "Cache-Control": "public, max-age=300" },
    });
  }

  return new NextResponse(Buffer.from(bytes), {
    headers: {
      "Content-Type": asset.mimeType,
      "Content-Length": String(bytes.byteLength),
      "Cache-Control": "public, max-age=300",
    },
  });
}
