import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { GENERATION_STALE_MS, type GenerationJobRecord } from "@/domain/generation";
import type { PropertyModel } from "@/generation/model";
import type {
  AssetRecord,
  DevelopmentRecord,
  ProjectDetail,
  ProjectSummary,
} from "@/domain/project";
import { parseShowroomConfig } from "@/engine/parse";
import type { ShowroomConfig } from "@/engine/schema";
import { isImageMime } from "@/storage/validate-upload";
import { extensionOf } from "@/storage/validate-upload";
import { newGenerationJob, showroomColumns } from "./showroom-columns";
import { thumbnailUrl } from "./thumbnail";
import { supabaseServiceRoleKey, supabaseUrl } from "./config";
import {
  GenerationInProgressError,
  type CreateProjectInput,
  type GenerationJobUpdate,
  type ProjectRepository,
  type SaveAssetInput,
  type SaveShowroomInput,
  type UpdateProjectInput,
} from "./repository";
import { DEMO_ORGANIZATIONS } from "./seed";
import { slugifyName, uniqueSlug } from "./slug";
import { aurelisShowroom } from "@/data/aurelis";

const BUCKET = "veyora-private";

type DevelopmentRow = {
  id: string;
  organization_id: string;
  slug: string;
  name: string;
  location_label: string | null;
  residence_count: number | null;
  publication_status: DevelopmentRecord["publicationStatus"];
  template_id: string;
  thumbnail_asset_id: string | null;
  showroom_config: ShowroomConfig | null;
  property_model: PropertyModel | null;
  created_at: string;
  updated_at: string;
};

type AssetRow = {
  id: string;
  organization_id: string;
  development_id: string;
  kind: string;
  storage_path: string;
  alt: string;
  original_filename: string | null;
  mime_type: string | null;
  byte_size: number | null;
  checksum_sha256: string | null;
  source_asset_id: string | null;
  source_page: number | null;
  created_at: string | null;
};

function client(): SupabaseClient {
  return createClient(supabaseUrl(), supabaseServiceRoleKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function mapDevelopment(row: DevelopmentRow): DevelopmentRecord {
  return {
    id: row.id,
    organizationId: row.organization_id,
    slug: row.slug,
    name: row.name,
    locationLabel: row.location_label ?? "",
    residenceCount: row.residence_count ?? 0,
    publicationStatus: row.publication_status,
    templateId: row.template_id,
    thumbnailAssetId: row.thumbnail_asset_id,
    showroomConfig: row.showroom_config,
    propertyModel: row.property_model,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapAsset(row: AssetRow): AssetRecord {
  return {
    id: row.id,
    organizationId: row.organization_id,
    developmentId: row.development_id,
    kind: row.kind,
    originalFilename: row.original_filename ?? row.alt,
    mimeType: row.mime_type ?? "application/octet-stream",
    byteSize: row.byte_size ?? 0,
    checksumSha256: row.checksum_sha256 ?? "",
    storagePath: row.storage_path,
    alt: row.alt,
    sourceAssetId: row.source_asset_id,
    sourcePage: row.source_page,
    createdAt: row.created_at ?? new Date().toISOString(),
  };
}

type JobRow = {
  id: string;
  organization_id: string;
  development_id: string;
  status: GenerationJobRecord["status"];
  stage: GenerationJobRecord["stage"];
  detail: string;
  method: GenerationJobRecord["method"];
  error: string | null;
  usage: GenerationJobRecord["usage"];
  created_at: string;
  updated_at: string;
  finished_at: string | null;
};

function mapJob(row: JobRow): GenerationJobRecord {
  return {
    id: row.id,
    organizationId: row.organization_id,
    developmentId: row.development_id,
    status: row.status,
    stage: row.stage,
    detail: row.detail,
    method: row.method,
    error: row.error,
    usage: row.usage,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    finishedAt: row.finished_at,
  };
}

async function throwIfError(error: { message: string } | null, fallback: string): Promise<void> {
  if (error) {
    throw new Error(`${fallback}: ${error.message}`);
  }
}

export class SupabaseProjectRepository implements ProjectRepository {
  private readonly supabase = client();
  private ready: Promise<void> | null = null;

  async ensureReady(): Promise<void> {
    if (!this.ready) {
      this.ready = this.seedIfNeeded();
    }
    await this.ready;
  }

  private async seedIfNeeded(): Promise<void> {
    const { data, error } = await this.supabase.from("organizations").select("id").limit(1);
    await throwIfError(error, "Could not read organizations from Supabase");
    if (data && data.length > 0) {
      return;
    }

    const now = new Date().toISOString();
    for (const organization of DEMO_ORGANIZATIONS) {
      const orgInsert = await this.supabase.from("organizations").insert({
        id: organization.id,
        name: organization.name,
        created_at: now,
      });
      await throwIfError(orgInsert.error, "Could not seed organization");

      const userInsert = await this.supabase.from("users").insert({
        id: organization.userId,
        email: organization.email,
        display_name: organization.displayName,
      });
      await throwIfError(userInsert.error, "Could not seed user");

      const membershipInsert = await this.supabase.from("organization_memberships").insert({
        organization_id: organization.id,
        user_id: organization.userId,
        role: "owner",
      });
      await throwIfError(membershipInsert.error, "Could not seed membership");
    }

    const developmentInsert = await this.supabase.from("developments").insert({
      id: aurelisShowroom.developmentId,
      organization_id: aurelisShowroom.organizationId,
      slug: aurelisShowroom.slug,
      name: aurelisShowroom.branding.displayName,
      location_label: aurelisShowroom.specs.locationLabel,
      residence_count: aurelisShowroom.residences.length,
      publication_status: "published",
      template_id: aurelisShowroom.templateId,
      thumbnail_asset_id: "asset-exterior",
      showroom_config: aurelisShowroom,
      created_at: now,
      updated_at: now,
    });
    await throwIfError(developmentInsert.error, "Could not seed Aurelis development");

    const assetRows = aurelisShowroom.assets.map((asset) => ({
      id: asset.id,
      organization_id: aurelisShowroom.organizationId,
      development_id: aurelisShowroom.developmentId,
      kind: asset.kind,
      storage_path: asset.src,
      alt: asset.alt,
      original_filename: asset.src.split("/").pop() ?? asset.id,
      mime_type: "image/jpeg",
      byte_size: 0,
      checksum_sha256: "",
      created_at: now,
    }));
    const assetsInsert = await this.supabase.from("assets").insert(assetRows);
    await throwIfError(assetsInsert.error, "Could not seed Aurelis assets");
  }

  async listDemoIdentities() {
    await this.ensureReady();
    return DEMO_ORGANIZATIONS.map((organization) => ({
      userId: organization.userId,
      organizationId: organization.id,
      organizationName: organization.name,
      displayName: organization.displayName,
      email: organization.email,
    }));
  }

  async getUser(userId: string) {
    await this.ensureReady();
    const { data, error } = await this.supabase.from("users").select("*").eq("id", userId).maybeSingle();
    await throwIfError(error, "Could not read user");
    if (!data) {
      return null;
    }
    return { id: data.id, email: data.email, displayName: data.display_name };
  }

  async getOrganization(organizationId: string) {
    await this.ensureReady();
    const { data, error } = await this.supabase
      .from("organizations")
      .select("*")
      .eq("id", organizationId)
      .maybeSingle();
    await throwIfError(error, "Could not read organization");
    if (!data) {
      return null;
    }
    return { id: data.id, name: data.name, createdAt: data.created_at };
  }

  async getMembership(userId: string, organizationId: string) {
    await this.ensureReady();
    const { data, error } = await this.supabase
      .from("organization_memberships")
      .select("*")
      .eq("user_id", userId)
      .eq("organization_id", organizationId)
      .maybeSingle();
    await throwIfError(error, "Could not read membership");
    if (!data) {
      return null;
    }
    return {
      organizationId: data.organization_id,
      userId: data.user_id,
      role: data.role,
    };
  }

  private async assetsForOrganization(organizationId: string): Promise<AssetRecord[]> {
    const { data, error } = await this.supabase
      .from("assets")
      .select("*")
      .eq("organization_id", organizationId);
    await throwIfError(error, "Could not read assets");
    return (data ?? []).map((row) => mapAsset(row as AssetRow));
  }

  async listProjects(organizationId: string): Promise<ProjectSummary[]> {
    await this.ensureReady();
    const { data, error } = await this.supabase
      .from("developments")
      .select("*")
      .eq("organization_id", organizationId)
      .order("updated_at", { ascending: false });
    await throwIfError(error, "Could not list developments");
    const assets = await this.assetsForOrganization(organizationId);
    return (data ?? []).map((row) => {
      const project = mapDevelopment(row as DevelopmentRow);
      return {
        id: project.id,
        organizationId: project.organizationId,
        slug: project.slug,
        name: project.name,
        locationLabel: project.locationLabel,
        residenceCount: project.residenceCount,
        publicationStatus: project.publicationStatus,
        thumbnailUrl: thumbnailUrl(project, assets),
        hasShowroomConfig: project.showroomConfig !== null,
        updatedAt: project.updatedAt,
      };
    });
  }

  async getProject(organizationId: string, projectId: string): Promise<ProjectDetail | null> {
    await this.ensureReady();
    const { data, error } = await this.supabase
      .from("developments")
      .select("*")
      .eq("organization_id", organizationId)
      .eq("id", projectId)
      .maybeSingle();
    await throwIfError(error, "Could not read development");
    if (!data) {
      return null;
    }
    const project = mapDevelopment(data as DevelopmentRow);
    const { data: assetRows, error: assetError } = await this.supabase
      .from("assets")
      .select("*")
      .eq("organization_id", organizationId)
      .eq("development_id", projectId);
    await throwIfError(assetError, "Could not read development assets");
    return { ...project, assets: (assetRows ?? []).map((row) => mapAsset(row as AssetRow)) };
  }

  async createProject(input: CreateProjectInput): Promise<ProjectDetail> {
    await this.ensureReady();
    const { data: existing, error: listError } = await this.supabase.from("developments").select("slug");
    await throwIfError(listError, "Could not check existing slugs");
    const now = new Date().toISOString();
    const project: DevelopmentRecord = {
      id: `dev-${crypto.randomUUID()}`,
      organizationId: input.organizationId,
      slug: uniqueSlug(
        slugifyName(input.name),
        (existing ?? []).map((row) => row.slug as string),
      ),
      name: input.name,
      locationLabel: input.locationLabel,
      residenceCount: 0,
      publicationStatus: "draft",
      templateId: "signature",
      thumbnailAssetId: null,
      showroomConfig: null,
      createdAt: now,
      updatedAt: now,
    };
    const insert = await this.supabase.from("developments").insert({
      id: project.id,
      organization_id: project.organizationId,
      slug: project.slug,
      name: project.name,
      location_label: project.locationLabel,
      residence_count: 0,
      publication_status: "draft",
      template_id: project.templateId,
      thumbnail_asset_id: null,
      showroom_config: null,
      created_at: now,
      updated_at: now,
    });
    await throwIfError(insert.error, "Could not create development");
    return { ...project, assets: [] };
  }

  async updateProject(
    organizationId: string,
    projectId: string,
    input: UpdateProjectInput,
  ): Promise<ProjectDetail | null> {
    const current = await this.getProject(organizationId, projectId);
    if (!current) {
      return null;
    }
    const nextConfig = current.showroomConfig
      ? {
          ...current.showroomConfig,
          branding: input.name
            ? { ...current.showroomConfig.branding, displayName: input.name }
            : current.showroomConfig.branding,
          specs:
            input.locationLabel !== undefined && input.locationLabel
              ? { ...current.showroomConfig.specs, locationLabel: input.locationLabel }
              : current.showroomConfig.specs,
        }
      : null;
    const patch = {
      name: input.name ?? current.name,
      location_label: input.locationLabel ?? current.locationLabel,
      showroom_config: nextConfig,
      updated_at: new Date().toISOString(),
    };
    const { error } = await this.supabase
      .from("developments")
      .update(patch)
      .eq("organization_id", organizationId)
      .eq("id", projectId);
    await throwIfError(error, "Could not update development");
    return this.getProject(organizationId, projectId);
  }

  async publishProject(organizationId: string, projectId: string): Promise<DevelopmentRecord> {
    const current = await this.getProject(organizationId, projectId);
    if (!current) {
      throw new Error("PROJECT_NOT_FOUND");
    }
    if (!current.showroomConfig) {
      throw new Error("SHOWROOM_INCOMPLETE");
    }
    const config = parseShowroomConfig({
      ...current.showroomConfig,
      publicationStatus: "published",
    });
    const { error } = await this.supabase
      .from("developments")
      .update({
        publication_status: "published",
        showroom_config: config,
        updated_at: new Date().toISOString(),
      })
      .eq("organization_id", organizationId)
      .eq("id", projectId);
    await throwIfError(error, "Could not publish development");
    return { ...current, publicationStatus: "published", showroomConfig: config };
  }

  async saveShowroom(
    organizationId: string,
    projectId: string,
    input: SaveShowroomInput,
  ): Promise<DevelopmentRecord> {
    const current = await this.getProject(organizationId, projectId);
    if (!current) {
      throw new Error("PROJECT_NOT_FOUND");
    }
    const columns = showroomColumns(current, input);
    const { error } = await this.supabase
      .from("developments")
      .update({
        name: columns.name,
        location_label: columns.locationLabel,
        residence_count: columns.residenceCount,
        template_id: columns.templateId,
        thumbnail_asset_id: columns.thumbnailAssetId,
        property_model: columns.propertyModel,
        showroom_config: columns.showroomConfig,
        updated_at: new Date().toISOString(),
      })
      .eq("organization_id", organizationId)
      .eq("id", projectId);
    await throwIfError(error, "Could not save the showroom");
    return { ...current, ...columns };
  }

  async startGenerationJob(organizationId: string, projectId: string): Promise<GenerationJobRecord> {
    const job = newGenerationJob(organizationId, projectId);
    const stale = await this.supabase
      .from("generation_jobs")
      .update({ status: "failed", error: "Interrupted", finished_at: job.createdAt })
      .eq("development_id", projectId)
      .eq("status", "running")
      .lt("updated_at", new Date(Date.now() - GENERATION_STALE_MS).toISOString());
    await throwIfError(stale.error, "Could not check earlier generation runs");
    const { error } = await this.supabase.from("generation_jobs").insert({
      id: job.id,
      organization_id: organizationId,
      development_id: projectId,
      status: job.status,
      stage: job.stage,
      detail: job.detail,
      method: job.method,
      created_at: job.createdAt,
      updated_at: job.updatedAt,
    });
    // A partial unique index allows one running job per project.
    if (error?.code === "23505") {
      throw new GenerationInProgressError();
    }
    await throwIfError(error, "Could not start generation");
    return job;
  }

  async updateGenerationJob(jobId: string, update: GenerationJobUpdate): Promise<void> {
    const { finishedAt, ...columns } = update;
    const { error } = await this.supabase
      .from("generation_jobs")
      .update({
        ...columns,
        ...(finishedAt === undefined ? {} : { finished_at: finishedAt }),
        updated_at: new Date().toISOString(),
      })
      .eq("id", jobId);
    await throwIfError(error, "Could not update generation progress");
  }

  async getLatestGenerationJob(organizationId: string, projectId: string) {
    await this.ensureReady();
    const { data, error } = await this.supabase
      .from("generation_jobs")
      .select("*")
      .eq("organization_id", organizationId)
      .eq("development_id", projectId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    await throwIfError(error, "Could not read generation progress");
    return data ? mapJob(data as JobRow) : null;
  }

  async saveAsset(input: SaveAssetInput): Promise<AssetRecord> {
    const project = await this.getProject(input.organizationId, input.developmentId);
    if (!project) {
      throw new Error("PROJECT_NOT_FOUND");
    }
    const duplicate = project.assets.find((asset) => asset.checksumSha256 === input.checksumSha256);
    if (duplicate) {
      return duplicate;
    }
    const assetId = `asset-${crypto.randomUUID()}`;
    const extension = extensionOf(input.originalFilename);
    const storagePath = `${input.organizationId}/${input.developmentId}/${assetId}/original${extension}`;
    const upload = await this.supabase.storage.from(BUCKET).upload(storagePath, input.bytes, {
      contentType: input.mimeType,
      upsert: false,
    });
    await throwIfError(upload.error, "Could not store the original file");

    const asset: AssetRecord = {
      id: assetId,
      organizationId: input.organizationId,
      developmentId: input.developmentId,
      kind: input.kind,
      originalFilename: input.originalFilename,
      mimeType: input.mimeType,
      byteSize: input.byteSize,
      checksumSha256: input.checksumSha256,
      storagePath,
      alt: input.originalFilename,
      sourceAssetId: input.sourceAssetId ?? null,
      sourcePage: input.sourcePage ?? null,
      createdAt: new Date().toISOString(),
    };
    const insert = await this.supabase.from("assets").insert({
      id: asset.id,
      organization_id: asset.organizationId,
      development_id: asset.developmentId,
      kind: asset.kind,
      storage_path: asset.storagePath,
      alt: asset.alt,
      original_filename: asset.originalFilename,
      mime_type: asset.mimeType,
      byte_size: asset.byteSize,
      checksum_sha256: asset.checksumSha256,
      source_asset_id: asset.sourceAssetId,
      source_page: asset.sourcePage,
      created_at: asset.createdAt,
    });
    if (insert.error) {
      await this.supabase.storage.from(BUCKET).remove([storagePath]);
      throw new Error(`Could not save asset metadata: ${insert.error.message}`);
    }

    if (!project.thumbnailAssetId && isImageMime(asset.mimeType)) {
      const update = await this.supabase
        .from("developments")
        .update({ thumbnail_asset_id: asset.id, updated_at: asset.createdAt })
        .eq("id", project.id)
        .eq("organization_id", project.organizationId);
      await throwIfError(update.error, "Could not update the project thumbnail");
    }

    return asset;
  }

  async getAsset(organizationId: string, assetId: string): Promise<AssetRecord | null> {
    await this.ensureReady();
    const { data, error } = await this.supabase
      .from("assets")
      .select("*")
      .eq("organization_id", organizationId)
      .eq("id", assetId)
      .maybeSingle();
    await throwIfError(error, "Could not read asset");
    return data ? mapAsset(data as AssetRow) : null;
  }

  async getAssetById(assetId: string): Promise<AssetRecord | null> {
    await this.ensureReady();
    const { data, error } = await this.supabase.from("assets").select("*").eq("id", assetId).maybeSingle();
    await throwIfError(error, "Could not read asset");
    return data ? mapAsset(data as AssetRow) : null;
  }

  async readAssetBytes(asset: AssetRecord): Promise<Uint8Array | null> {
    if (asset.storagePath.startsWith("/demo/")) {
      const { readLocalAsset } = await import("@/storage/local-files");
      const path = await import("node:path");
      return readLocalAsset(path.join(process.cwd(), "public", asset.storagePath));
    }
    const download = await this.supabase.storage.from(BUCKET).download(asset.storagePath);
    if (download.error || !download.data) {
      return null;
    }
    return new Uint8Array(await download.data.arrayBuffer());
  }

  async getPublishedShowroomBySlug(slug: string): Promise<ShowroomConfig | null> {
    await this.ensureReady();
    const { data, error } = await this.supabase
      .from("developments")
      .select("showroom_config, publication_status")
      .eq("slug", slug)
      .maybeSingle();
    await throwIfError(error, "Could not read published showroom");
    if (!data || data.publication_status !== "published" || !data.showroom_config) {
      return null;
    }
    return parseShowroomConfig(data.showroom_config);
  }

  async getDevelopmentBySlug(slug: string): Promise<DevelopmentRecord | null> {
    await this.ensureReady();
    const { data, error } = await this.supabase.from("developments").select("*").eq("slug", slug).maybeSingle();
    await throwIfError(error, "Could not read development");
    return data ? mapDevelopment(data as DevelopmentRow) : null;
  }
}
