import type {
  AssetRecord,
  DevelopmentRecord,
  MembershipRecord,
  OrganizationRecord,
  ProjectDetail,
  ProjectSummary,
  UserRecord,
} from "@/domain/project";
import type { GenerationJobRecord } from "@/domain/generation";
import type { PropertyModel } from "@/generation/model";
import type { ShowroomConfig } from "@/engine/schema";

export type CreateProjectInput = {
  organizationId: string;
  name: string;
  locationLabel: string;
};

export type UpdateProjectInput = {
  name?: string;
  locationLabel?: string;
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
  updateProject(
    organizationId: string,
    projectId: string,
    input: UpdateProjectInput,
  ): Promise<ProjectDetail | null>;
  publishProject(organizationId: string, projectId: string): Promise<DevelopmentRecord>;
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
  getAsset(organizationId: string, assetId: string): Promise<AssetRecord | null>;
  getAssetById(assetId: string): Promise<AssetRecord | null>;
  readAssetBytes(asset: AssetRecord): Promise<Uint8Array | null>;
  getPublishedShowroomBySlug(slug: string): Promise<ShowroomConfig | null>;
  getDevelopmentBySlug(slug: string): Promise<DevelopmentRecord | null>;
}
