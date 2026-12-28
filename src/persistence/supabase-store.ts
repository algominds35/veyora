import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { GENERATION_STALE_MS, type GenerationJobRecord } from "@/domain/generation";
import type { EnquiryRecord } from "@/domain/enquiry";
import type { PropertyModel } from "@/generation/model";
import type {
  AssetRecord,
  DevelopmentRecord,
  ProjectDetail,
  ProjectSummary,
  PublicationRecord,
} from "@/domain/project";
import { parseShowroomConfig } from "@/engine/parse";
import type { ShowroomConfig } from "@/engine/schema";
import { isImageMime } from "@/storage/validate-upload";
import { extensionOf } from "@/storage/validate-upload";
import { newGenerationJob, showroomColumns, toSummary } from "./showroom-columns";
import { supabaseServiceRoleKey, supabaseUrl } from "./config";
import {
  GenerationInProgressError,
  type CreateProjectInput,
  type GenerationJobUpdate,
  type ProjectRepository,
  type PublishProjectInput,
  type SaveAssetInput,
  type SaveShowroomInput,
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
  published_config: ShowroomConfig | null;
  published_version: number | null;
  published_at: string | null;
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
  removed_at: string | null;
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
    publishedConfig: row.published_config,
    publishedVersion: row.published_version,
    publishedAt: row.published_at,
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
    removedAt: row.removed_at,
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
      published_config: aurelisShowroom,
      published_version: 1,
      published_at: now,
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
    const { data: enquiries, error: enquiryError } = await this.supabase
      .from("enquiries")
      .select("development_id")
      .eq("organization_id", organizationId);
    await throwIfError(enquiryError, "Could not count enquiries");
    return (data ?? []).map((row) =>
      toSummary(
        mapDevelopment(row as DevelopmentRow),
        assets,
        (enquiries ?? []).filter((enquiry) => enquiry.development_id === row.id).length,
      ),
    );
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
      .eq("development_id", projectId)
      .is("removed_at", null);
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
      publishedConfig: null,
      publishedVersion: null,
      publishedAt: null,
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

  async deleteProject(organizationId: string, projectId: string): Promise<boolean> {
    const { data: files, error: listError } = await this.supabase
      .from("assets")
      .select("storage_path")
      .eq("organization_id", organizationId)
      .eq("development_id", projectId);
    await throwIfError(listError, "Could not read the project files");
    const { data, error } = await this.supabase
      .from("developments")
      .delete()
      .eq("organization_id", organizationId)
      .eq("id", projectId)
      .select("id");
    await throwIfError(error, "Could not delete the project");
    const stored = (files ?? [])
      .map((row) => row.storage_path as string)
      .filter((storagePath) => !storagePath.startsWith("/demo/"));
    if (stored.length > 0) {
      const removal = await this.supabase.storage.from(BUCKET).remove(stored);
      await throwIfError(removal.error, "The project was deleted, but some files could not be removed");
    }
    return (data ?? []).length > 0;
  }

  async publishProject(input: PublishProjectInput): Promise<DevelopmentRecord> {
    const { data, error } = await this.supabase
      .rpc("publish_development", {
        target_organization_id: input.organizationId,
        target_development_id: input.projectId,
        new_config: input.config,
        publisher_id: input.userId,
      })
      .maybeSingle();
    await throwIfError(error, "Could not publish the showroom");
    if (!data) {
      throw new Error("PROJECT_NOT_FOUND");
    }
    return mapDevelopment(data as DevelopmentRow);
  }

  async unpublishProject(organizationId: string, projectId: string): Promise<DevelopmentRecord> {
    const { data, error } = await this.supabase
      .from("developments")
      .update({
        publication_status: "unpublished",
        published_config: null,
        updated_at: new Date().toISOString(),
      })
      .eq("organization_id", organizationId)
      .eq("id", projectId)
      .select("*")
      .maybeSingle();
    await throwIfError(error, "Could not unpublish the showroom");
    if (!data) {
      throw new Error("PROJECT_NOT_FOUND");
    }
    return mapDevelopment(data as DevelopmentRow);
  }

  async listPublications(organizationId: string, projectId: string): Promise<PublicationRecord[]> {
    const { data, error } = await this.supabase
      .from("publications")
      .select("*")
      .eq("organization_id", organizationId)
      .eq("development_id", projectId)
      .order("version", { ascending: false });
    await throwIfError(error, "Could not read published versions");
    return (data ?? []).map((row) => ({
      organizationId: row.organization_id,
      developmentId: row.development_id,
      version: row.version,
      config: row.config as ShowroomConfig,
      createdBy: row.created_by,
      createdAt: row.created_at,
    }));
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
    const { data: others, error: slugError } = await this.supabase
      .from("developments")
      .select("slug")
      .neq("id", projectId);
    await throwIfError(slugError, "Could not check existing addresses");
    const columns = showroomColumns(current, input, (others ?? []).map((row) => row.slug as string));
    const { error } = await this.supabase
      .from("developments")
      .update({
        slug: columns.slug,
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
    const { data: restored, error: duplicateError } = await this.supabase
      .from("assets")
      .update({ removed_at: null, created_at: new Date().toISOString() })
      .eq("development_id", project.id)
      .eq("checksum_sha256", input.checksumSha256)
      .not("removed_at", "is", null)
      .select("*")
      .maybeSingle();
    await throwIfError(duplicateError, "Could not restore the existing copy");
    const duplicate = restored
      ? mapAsset(restored as AssetRow)
      : project.assets.find((asset) => asset.checksumSha256 === input.checksumSha256);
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
      removedAt: null,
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

  async removeAsset(organizationId: string, projectId: string, assetId: string): Promise<boolean> {
    const { data, error } = await this.supabase
      .from("assets")
      .update({ removed_at: new Date().toISOString() })
      .eq("organization_id", organizationId)
      .eq("development_id", projectId)
      .eq("id", assetId)
      .is("source_asset_id", null)
      .is("removed_at", null)
      .select("id");
    await throwIfError(error, "Could not remove the file");
    return (data ?? []).length > 0;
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

  async saveEnquiry(enquiry: EnquiryRecord): Promise<void> {
    const { error } = await this.supabase.from("enquiries").insert({
      id: enquiry.id,
      organization_id: enquiry.organizationId,
      development_id: enquiry.developmentId,
      intent: enquiry.intent,
      residence_name: enquiry.residenceName,
      name: enquiry.name,
      email: enquiry.email,
      phone: enquiry.phone,
      preferred_date: enquiry.preferredDate,
      message: enquiry.message,
      created_at: enquiry.createdAt,
    });
    await throwIfError(error, "Could not save the enquiry");
  }

  async listEnquiries(organizationId: string, projectId: string): Promise<EnquiryRecord[]> {
    const { data, error } = await this.supabase
      .from("enquiries")
      .select("*")
      .eq("organization_id", organizationId)
      .eq("development_id", projectId)
      .order("created_at", { ascending: false });
    await throwIfError(error, "Could not read enquiries");
    return (data ?? []).map((row) => ({
      id: row.id,
      organizationId: row.organization_id,
      developmentId: row.development_id,
      intent: row.intent,
      residenceName: row.residence_name,
      name: row.name,
      email: row.email,
      phone: row.phone,
      preferredDate: row.preferred_date,
      message: row.message,
      createdAt: row.created_at,
    }));
  }

  async getPublishedShowroomBySlug(slug: string): Promise<ShowroomConfig | null> {
    await this.ensureReady();
    const { data, error } = await this.supabase
      .from("developments")
      .select("published_config")
      .eq("slug", slug)
      .eq("publication_status", "published")
      .maybeSingle();
    await throwIfError(error, "Could not read published showroom");
    return data?.published_config ? parseShowroomConfig(data.published_config) : null;
  }
}
