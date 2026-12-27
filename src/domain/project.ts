import { z } from "zod";
import { publicationStatusSchema, type ShowroomConfig } from "@/engine/schema";

export const projectNameSchema = z.string().trim().min(2).max(120);
export const locationLabelSchema = z.string().trim().max(160);

export const createProjectSchema = z.object({
  name: projectNameSchema,
  locationLabel: locationLabelSchema.optional().default(""),
});

export const updateProjectSchema = z.object({
  name: projectNameSchema.optional(),
  locationLabel: locationLabelSchema.optional(),
});

export type OrganizationRecord = {
  id: string;
  name: string;
  createdAt: string;
};

export type UserRecord = {
  id: string;
  email: string;
  displayName: string;
};

export type MembershipRecord = {
  organizationId: string;
  userId: string;
  role: "owner" | "admin" | "editor" | "viewer";
};

export type AssetRecord = {
  id: string;
  organizationId: string;
  developmentId: string;
  kind: string;
  originalFilename: string;
  mimeType: string;
  byteSize: number;
  checksumSha256: string;
  storagePath: string;
  alt: string;
  createdAt: string;
};

export type BuildingRecord = {
  id: string;
  organizationId: string;
  developmentId: string;
  name: string;
};

export type FloorRecord = {
  id: string;
  organizationId: string;
  developmentId: string;
  buildingId: string;
  level: number;
  label: string;
};

export type ResidenceRecord = {
  id: string;
  organizationId: string;
  developmentId: string;
  buildingId: string | null;
  floorId: string | null;
  unitNumber: string;
  availability: string | null;
  price: number | null;
  currency: string | null;
};

export type RoomRecord = {
  id: string;
  organizationId: string;
  developmentId: string;
  residenceId: string;
  name: string;
  kind: string;
};

export type FloorPlanRecord = {
  id: string;
  organizationId: string;
  developmentId: string;
  residenceId: string;
  assetId: string;
  levelLabel: string;
};

export type SceneRecord = {
  id: string;
  organizationId: string;
  developmentId: string;
  sceneType: string;
  visualizationMode: string;
  mediaAssetId: string | null;
  payload: Record<string, unknown>;
};

export type HotspotRecord = {
  id: string;
  organizationId: string;
  developmentId: string;
  sceneId: string;
  label: string;
  x: number;
  y: number;
  polygon: unknown;
  target: Record<string, unknown>;
};

export type DevelopmentRecord = {
  id: string;
  organizationId: string;
  slug: string;
  name: string;
  locationLabel: string;
  residenceCount: number;
  publicationStatus: z.infer<typeof publicationStatusSchema>;
  templateId: string;
  thumbnailAssetId: string | null;
  showroomConfig: ShowroomConfig | null;
  createdAt: string;
  updatedAt: string;
};

export type ProjectSummary = {
  id: string;
  organizationId: string;
  slug: string;
  name: string;
  locationLabel: string;
  residenceCount: number;
  publicationStatus: DevelopmentRecord["publicationStatus"];
  thumbnailUrl: string | null;
  hasShowroomConfig: boolean;
  updatedAt: string;
};

export type ProjectDetail = DevelopmentRecord & {
  assets: AssetRecord[];
};

export type StoreSnapshot = {
  version: 1;
  organizations: OrganizationRecord[];
  users: UserRecord[];
  memberships: MembershipRecord[];
  developments: DevelopmentRecord[];
  assets: AssetRecord[];
  buildings: BuildingRecord[];
  floors: FloorRecord[];
  residences: ResidenceRecord[];
  rooms: RoomRecord[];
  floorPlans: FloorPlanRecord[];
  scenes: SceneRecord[];
  hotspots: HotspotRecord[];
};

export function emptySnapshot(): StoreSnapshot {
  return {
    version: 1,
    organizations: [],
    users: [],
    memberships: [],
    developments: [],
    assets: [],
    buildings: [],
    floors: [],
    residences: [],
    rooms: [],
    floorPlans: [],
    scenes: [],
    hotspots: [],
  };
}
