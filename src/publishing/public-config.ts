import { isDeepStrictEqual } from "node:util";
import type { DevelopmentRecord } from "@/domain/project";
import { parseShowroomConfig } from "@/engine/parse";
import type { ShowroomConfig } from "@/engine/schema";

const PRIVATE_PREFIX = "/api/assets/";

export function publicAssetPath(assetId: string): string {
  return `/api/public-assets/${assetId}`;
}

/** The copy buyers receive: media resolves without a customer session. */
export function toPublicConfig(config: ShowroomConfig): ShowroomConfig {
  return parseShowroomConfig({
    ...config,
    publicationStatus: "published",
    assets: config.assets.map((asset) => ({
      ...asset,
      src: asset.src.startsWith(PRIVATE_PREFIX)
        ? publicAssetPath(asset.src.slice(PRIVATE_PREFIX.length))
        : asset.src,
    })),
  });
}

function comparable(config: ShowroomConfig): unknown {
  return JSON.parse(JSON.stringify(toPublicConfig(config)));
}

export function hasUnpublishedChanges(
  project: Pick<DevelopmentRecord, "showroomConfig" | "publishedConfig">,
): boolean {
  return Boolean(
    project.showroomConfig &&
      project.publishedConfig &&
      !isDeepStrictEqual(comparable(project.showroomConfig), comparable(project.publishedConfig)),
  );
}
