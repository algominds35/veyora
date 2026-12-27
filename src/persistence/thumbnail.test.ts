import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AssetRecord, DevelopmentRecord } from "@/domain/project";
import { thumbnailUrl } from "./thumbnail";

const project: DevelopmentRecord = {
  id: "dev-1",
  organizationId: "org-1",
  slug: "house",
  name: "House",
  locationLabel: "Quay",
  residenceCount: 0,
  publicationStatus: "draft",
  templateId: "signature",
  thumbnailAssetId: "asset-1",
  showroomConfig: null,
  publishedConfig: null,
  publishedVersion: null,
  publishedAt: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

describe("project thumbnails", () => {
  it("serves uploaded originals through the private asset route", () => {
    const asset: AssetRecord = {
      id: "asset-1",
      organizationId: "org-1",
      developmentId: "dev-1",
      kind: "image",
      originalFilename: "exterior.jpg",
      mimeType: "image/jpeg",
      byteSize: 12,
      checksumSha256: "abc",
      storagePath: "/agent/repos/veyora/.data/assets/org-1/dev-1/asset-1/original.jpg",
      alt: "exterior.jpg",
      sourceAssetId: null,
      sourcePage: null,
      removedAt: null,
      createdAt: "2026-01-01T00:00:00.000Z",
    };
    assert.equal(thumbnailUrl(project, [asset]), "/api/assets/asset-1?size=thumbnail");
  });

  it("keeps demonstration assets on their public demo path", () => {
    const asset: AssetRecord = {
      id: "asset-1",
      organizationId: "org-1",
      developmentId: "dev-1",
      kind: "exterior",
      originalFilename: "exterior-hero.jpg",
      mimeType: "image/jpeg",
      byteSize: 0,
      checksumSha256: "",
      storagePath: "/demo/aurelis/exterior-hero.jpg",
      alt: "Exterior",
      sourceAssetId: null,
      sourcePage: null,
      removedAt: null,
      createdAt: "2026-01-01T00:00:00.000Z",
    };
    assert.equal(thumbnailUrl(project, [asset]), "/demo/aurelis/exterior-hero.jpg");
  });
});
