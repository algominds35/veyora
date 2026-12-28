import type {
  AssetRecord,
  DevelopmentRecord,
  MembershipRecord,
  OrganizationRecord,
  ProjectDetail,
  ProjectSummary,
  PublicationRecord,
  UserRecord,
} from "@/domain/project";
import type { EnquiryRecord } from "@/domain/enquiry";
import type { GenerationJobRecord } from "@/domain/generation";
import type { PropertyModel } from "@/generation/model";
import type { ShowroomConfig } from "@/engine/schema";

export type CreateProjectInput = {
  organizationId: string;
  name: string;
  locationLabel: string;
};

export type SaveAssetInput = {
  organizationId: string;
  developmentId: string;
  originalFilename: string;
  mimeType: string;
  byteSize: number;
  checksumSha256: string;
  kind: string;
  bytes: Uint8Array;
  sourceAssetId?: string;
  sourcePage?: number;
};

export type SaveShowroomInput = {
  model: PropertyModel;
  config: ShowroomConfig;
};

export type PublishProjectInput = {
  organizationId: string;
  projectId: string;
  config: ShowroomConfig;
  userId: string;
};

export type GenerationJobUpdate = Partial<
  Pick<GenerationJobRecord, "status" | "stage" | "detail" | "method" | "error" | "usage" | "finishedAt">
>;

export class GenerationInProgressError extends Error {
  constructor() {
    super("A showroom is already being generated for this project.");
    this.name = "GenerationInProgressError";
  }
}

export interface ProjectRepository {
  ensureReady(): Promise<void>;
  listDemoIdentities(): Promise<
    Array<{
      userId: string;
      organizationId: string;
      organizationName: string;
      displayName: string;
      email: string;
    }>
  >;
  getUser(userId: string): Promise<UserRecord | null>;
  getOrganization(organizationId: string): Promise<OrganizationRecord | null>;
  getMembership(userId: string, organizationId: string): Promise<MembershipRecord | null>;
  listProjects(organizationId: string): Promise<ProjectSummary[]>;
  getProject(organizationId: string, projectId: string): Promise<ProjectDetail | null>;
  createProject(input: CreateProjectInput): Promise<ProjectDetail>;
  deleteProject(organizationId: string, projectId: string): Promise<boolean>;
  /** Makes this configuration live and records it as the next version. */
  publishProject(input: PublishProjectInput): Promise<DevelopmentRecord>;
  unpublishProject(organizationId: string, projectId: string): Promise<DevelopmentRecord>;
  /** Newest first. */
  listPublications(organizationId: string, projectId: string): Promise<PublicationRecord[]>;
  /** Replaces the draft showroom with one assembled from the property model. */
  saveShowroom(
    organizationId: string,
    projectId: string,
    input: SaveShowroomInput,
  ): Promise<DevelopmentRecord>;
  /** Throws GenerationInProgressError when a live run already exists. */
  startGenerationJob(organizationId: string, projectId: string): Promise<GenerationJobRecord>;
  updateGenerationJob(jobId: string, update: GenerationJobUpdate): Promise<void>;
  getLatestGenerationJob(organizationId: string, projectId: string): Promise<GenerationJobRecord | null>;
  /** Storing the same file twice in a project returns the existing asset. */
  saveAsset(input: SaveAssetInput): Promise<AssetRecord>;
  /** Hides an uploaded file from the project; returns false when it is not found. */
  removeAsset(organizationId: string, projectId: string, assetId: string): Promise<boolean>;
  getAsset(organizationId: string, assetId: string): Promise<AssetRecord | null>;
  getAssetById(assetId: string): Promise<AssetRecord | null>;
  readAssetBytes(asset: AssetRecord): Promise<Uint8Array | null>;
  saveEnquiry(enquiry: EnquiryRecord): Promise<void>;
  /** Newest first. */
  listEnquiries(organizationId: string, projectId: string): Promise<EnquiryRecord[]>;
  getPublishedShowroomBySlug(slug: string): Promise<ShowroomConfig | null>;
}
