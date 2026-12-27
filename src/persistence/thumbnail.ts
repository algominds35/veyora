import type { AssetRecord, DevelopmentRecord } from "@/domain/project";
import { isImageMime } from "@/storage/validate-upload";

function assetThumbnail(asset: AssetRecord): string {
  if (asset.storagePath.startsWith("/demo/")) {
    return asset.storagePath;
  }
  return `/api/assets/${asset.id}?size=thumbnail`;
}

export function thumbnailUrl(project: DevelopmentRecord, assets: AssetRecord[]): string | null {
  if (project.thumbnailAssetId) {
    const thumbnail = assets.find((asset) => asset.id === project.thumbnailAssetId);
    if (thumbnail) {
      return assetThumbnail(thumbnail);
    }
  }

  const image = assets.find(
    (asset) => asset.developmentId === project.id && isImageMime(asset.mimeType),
  );
  return image ? assetThumbnail(image) : null;
}
