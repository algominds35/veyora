import { aurelisShowroom } from "@/data/aurelis";
import type { AssetRecord, StoreSnapshot } from "@/domain/project";
import { emptySnapshot } from "@/domain/project";
import { writeDevelopmentStructure } from "./structure";

export const DEMO_ORGANIZATIONS = [
  {
    id: "org-veyora-demo",
    name: "Harbour Atelier",
    userId: "user-harbour-owner",
    email: "harbour@veyora.local",
    displayName: "Harbour Atelier",
  },
  {
    id: "org-northline-studio",
    name: "Northline Studio",
    userId: "user-northline-owner",
    email: "northline@veyora.local",
    displayName: "Northline Studio",
  },
] as const;

export function buildSeedSnapshot(now = new Date().toISOString()): StoreSnapshot {
  const snapshot = emptySnapshot();

  for (const organization of DEMO_ORGANIZATIONS) {
    snapshot.organizations.push({
      id: organization.id,
      name: organization.name,
      createdAt: now,
    });
    snapshot.users.push({
      id: organization.userId,
      email: organization.email,
      displayName: organization.displayName,
    });
    snapshot.memberships.push({
      organizationId: organization.id,
      userId: organization.userId,
      role: "owner",
    });
  }

  snapshot.developments.push({
    id: aurelisShowroom.developmentId,
    organizationId: aurelisShowroom.organizationId,
    slug: aurelisShowroom.slug,
    name: aurelisShowroom.branding.displayName,
    locationLabel: aurelisShowroom.specs.locationLabel ?? "",
    residenceCount: aurelisShowroom.residences.length,
    publicationStatus: "published",
    templateId: aurelisShowroom.templateId,
    thumbnailAssetId: "asset-exterior",
    showroomConfig: aurelisShowroom,
    createdAt: now,
    updatedAt: now,
  });

  const aurelisAssets: AssetRecord[] = aurelisShowroom.assets.map((asset) => ({
    id: asset.id,
    organizationId: aurelisShowroom.organizationId,
    developmentId: aurelisShowroom.developmentId,
    kind: asset.kind,
    originalFilename: asset.src.split("/").pop() ?? asset.id,
    mimeType: "image/jpeg",
    byteSize: 0,
    checksumSha256: "",
    storagePath: asset.src,
    alt: asset.alt,
    createdAt: now,
  }));
  snapshot.assets.push(...aurelisAssets);
  writeDevelopmentStructure(
    snapshot,
    aurelisShowroom.organizationId,
    aurelisShowroom.developmentId,
    aurelisShowroom,
  );

  return snapshot;
}

export function isSeeded(snapshot: StoreSnapshot): boolean {
  return DEMO_ORGANIZATIONS.every((organization) =>
    snapshot.organizations.some((row) => row.id === organization.id),
  );
}
