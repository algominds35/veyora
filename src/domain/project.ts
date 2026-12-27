import { z } from "zod";
import type { PropertyModel } from "@/generation/model";
import type { GenerationJobRecord } from "./generation";
import { publicationStatusSchema, type ShowroomConfig } from "@/engine/schema";

export const projectNameSchema = z.string().trim().min(2).max(120);
export const locationLabelSchema = z.string().trim().max(160);

/** Used until the brochure or the customer supplies a name. */
export const UNTITLED_PROJECT = "Untitled showroom";

export const createProjectSchema = z.object({
  name: projectNameSchema.default(UNTITLED_PROJECT),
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
  /** Set on images and plans extracted from an uploaded document. */
  sourceAssetId: string | null;
  sourcePage: number | null;
  createdAt: string;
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
  propertyModel?: PropertyModel | null;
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
  jobs?: GenerationJobRecord[];
};

export function emptySnapshot(): StoreSnapshot {
  return {
    version: 1,
    organizations: [],
    users: [],
    memberships: [],
    developments: [],
    assets: [],
    jobs: [],
  };
}
