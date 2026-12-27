import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import type {
  AssetRecord,
  DevelopmentRecord,
  ProjectDetail,
  ProjectSummary,
  StoreSnapshot,
} from "@/domain/project";
import { isActiveJob, type GenerationJobRecord } from "@/domain/generation";
import { emptySnapshot } from "@/domain/project";
import { parseShowroomConfig } from "@/engine/parse";
import type { ShowroomConfig } from "@/engine/schema";
import { extensionOf } from "@/storage/validate-upload";
import { localAssetPath, readLocalAsset, writeLocalAsset } from "@/storage/local-files";
import { isImageMime } from "@/storage/validate-upload";
import { dataDirectory, storeFilePath } from "./paths";
import { newGenerationJob, showroomColumns } from "./showroom-columns";
import { thumbnailUrl } from "./thumbnail";
import {
  GenerationInProgressError,
  type CreateProjectInput,
  type GenerationJobUpdate,
  type ProjectRepository,
  type SaveAssetInput,
  type SaveShowroomInput,
  type UpdateProjectInput,
} from "./repository";
import { buildSeedSnapshot, DEMO_ORGANIZATIONS, isSeeded } from "./seed";
import { slugifyName, uniqueSlug } from "./slug";

let writeQueue: Promise<void> = Promise.resolve();

function enqueueWrite<T>(work: () => Promise<T>): Promise<T> {
  const run = writeQueue.then(work, work);
  writeQueue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function toSummary(project: DevelopmentRecord, assets: AssetRecord[]): ProjectSummary {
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
}

function toDetail(project: DevelopmentRecord, assets: AssetRecord[]): ProjectDetail {
  return {
    ...project,
    assets: assets.filter((asset) => asset.developmentId === project.id),
  };
}

async function readSnapshot(): Promise<StoreSnapshot> {
  await mkdir(dataDirectory(), { recursive: true });
  try {
    const raw = await readFile(storeFilePath(), "utf8");
    const parsed = JSON.parse(raw) as StoreSnapshot;
    if (parsed.version !== 1) {
      throw new Error("The local project store uses an unsupported version.");
    }
    return parsed;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return emptySnapshot();
    }
    throw error;
  }
}

async function writeSnapshot(snapshot: StoreSnapshot): Promise<void> {
  await mkdir(dataDirectory(), { recursive: true });
  const target = storeFilePath();
  const temporary = `${target}.${process.pid}.tmp`;
  await writeFile(temporary, `${JSON.stringify(snapshot, null, 2)}\n`, "utf8");
  await rename(temporary, target);
}

async function loadReadySnapshot(): Promise<StoreSnapshot> {
  const snapshot = await readSnapshot();
  if (isSeeded(snapshot)) {
    return snapshot;
  }
  const seeded = buildSeedSnapshot();
  await writeSnapshot(seeded);
  return seeded;
}

export class LocalProjectRepository implements ProjectRepository {
  async ensureReady(): Promise<void> {
    await enqueueWrite(async () => {
      await loadReadySnapshot();
    });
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
    const snapshot = await loadReadySnapshot();
    return snapshot.users.find((user) => user.id === userId) ?? null;
  }

  async getOrganization(organizationId: string) {
    const snapshot = await loadReadySnapshot();
    return snapshot.organizations.find((organization) => organization.id === organizationId) ?? null;
  }

  async getMembership(userId: string, organizationId: string) {
    const snapshot = await loadReadySnapshot();
    return (
      snapshot.memberships.find(
        (membership) => membership.userId === userId && membership.organizationId === organizationId,
      ) ?? null
    );
  }

  async listProjects(organizationId: string): Promise<ProjectSummary[]> {
    const snapshot = await loadReadySnapshot();
    return snapshot.developments
      .filter((project) => project.organizationId === organizationId)
      .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
      .map((project) => toSummary(project, snapshot.assets));
  }

  async getProject(organizationId: string, projectId: string): Promise<ProjectDetail | null> {
    const snapshot = await loadReadySnapshot();
    const project = snapshot.developments.find(
      (row) => row.id === projectId && row.organizationId === organizationId,
    );
    return project ? toDetail(project, snapshot.assets) : null;
  }

  async createProject(input: CreateProjectInput): Promise<ProjectDetail> {
    return enqueueWrite(async () => {
      const snapshot = await loadReadySnapshot();
      const now = new Date().toISOString();
      const slug = uniqueSlug(
        slugifyName(input.name),
        snapshot.developments.map((project) => project.slug),
      );
      const project: DevelopmentRecord = {
        id: `dev-${crypto.randomUUID()}`,
        organizationId: input.organizationId,
        slug,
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
      snapshot.developments.push(project);
      await writeSnapshot(snapshot);
      return toDetail(project, snapshot.assets);
    });
  }

  async updateProject(
    organizationId: string,
    projectId: string,
    input: UpdateProjectInput,
  ): Promise<ProjectDetail | null> {
    return enqueueWrite(async () => {
      const snapshot = await loadReadySnapshot();
      const project = snapshot.developments.find(
        (row) => row.id === projectId && row.organizationId === organizationId,
      );
      if (!project) {
        return null;
      }
      if (input.name) {
        project.name = input.name;
        if (project.showroomConfig) {
          project.showroomConfig = {
            ...project.showroomConfig,
            branding: { ...project.showroomConfig.branding, displayName: input.name },
          };
        }
      }
      if (input.locationLabel !== undefined) {
        project.locationLabel = input.locationLabel;
        if (project.showroomConfig) {
          project.showroomConfig = {
            ...project.showroomConfig,
            specs: { ...project.showroomConfig.specs, locationLabel: input.locationLabel || project.showroomConfig.specs.locationLabel },
          };
        }
      }
      project.updatedAt = new Date().toISOString();
      await writeSnapshot(snapshot);
      return toDetail(project, snapshot.assets);
    });
  }

  async publishProject(organizationId: string, projectId: string): Promise<DevelopmentRecord> {
    return enqueueWrite(async () => {
      const snapshot = await loadReadySnapshot();
      const project = snapshot.developments.find(
        (row) => row.id === projectId && row.organizationId === organizationId,
      );
      if (!project) {
        throw new Error("PROJECT_NOT_FOUND");
      }
      if (!project.showroomConfig) {
        throw new Error("SHOWROOM_INCOMPLETE");
      }
      parseShowroomConfig(project.showroomConfig);
      project.publicationStatus = "published";
      project.showroomConfig = { ...project.showroomConfig, publicationStatus: "published" };
      project.updatedAt = new Date().toISOString();
      await writeSnapshot(snapshot);
      return project;
    });
  }

  async saveShowroom(
    organizationId: string,
    projectId: string,
    input: SaveShowroomInput,
  ): Promise<DevelopmentRecord> {
    return enqueueWrite(async () => {
      const snapshot = await loadReadySnapshot();
      const project = snapshot.developments.find(
        (row) => row.id === projectId && row.organizationId === organizationId,
      );
      if (!project) {
        throw new Error("PROJECT_NOT_FOUND");
      }
      Object.assign(project, showroomColumns(project, input), { updatedAt: new Date().toISOString() });
      await writeSnapshot(snapshot);
      return project;
    });
  }

  async startGenerationJob(organizationId: string, projectId: string): Promise<GenerationJobRecord> {
    return enqueueWrite(async () => {
      const snapshot = await loadReadySnapshot();
      const jobs = snapshot.jobs ?? [];
      if (jobs.some((job) => job.developmentId === projectId && isActiveJob(job))) {
        throw new GenerationInProgressError();
      }
      const job = newGenerationJob(organizationId, projectId);
      // Only the latest run matters to the customer, so older ones are not kept.
      snapshot.jobs = [...jobs.filter((row) => row.developmentId !== projectId), job];
      await writeSnapshot(snapshot);
      return job;
    });
  }

  async updateGenerationJob(jobId: string, update: GenerationJobUpdate): Promise<void> {
    await enqueueWrite(async () => {
      const snapshot = await loadReadySnapshot();
      const job = snapshot.jobs?.find((row) => row.id === jobId);
      if (job) {
        Object.assign(job, update, { updatedAt: new Date().toISOString() });
        await writeSnapshot(snapshot);
      }
    });
  }

  async getLatestGenerationJob(organizationId: string, projectId: string) {
    const snapshot = await loadReadySnapshot();
    return (
      snapshot.jobs?.findLast(
        (job) => job.developmentId === projectId && job.organizationId === organizationId,
      ) ?? null
    );
  }

  async saveAsset(input: SaveAssetInput): Promise<AssetRecord> {
    return enqueueWrite(async () => {
      const snapshot = await loadReadySnapshot();
      const project = snapshot.developments.find(
        (row) => row.id === input.developmentId && row.organizationId === input.organizationId,
      );
      if (!project) {
        throw new Error("PROJECT_NOT_FOUND");
      }
      const duplicate = snapshot.assets.find(
        (row) => row.developmentId === project.id && row.checksumSha256 === input.checksumSha256,
      );
      if (duplicate) {
        return duplicate;
      }

      const assetId = `asset-${crypto.randomUUID()}`;
      const extension = extensionOf(input.originalFilename) || "";
      const storagePath = localAssetPath(
        input.organizationId,
        input.developmentId,
        assetId,
        extension,
      );
      await writeLocalAsset(storagePath, input.bytes);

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
      snapshot.assets.push(asset);
      if (!project.thumbnailAssetId && isImageMime(asset.mimeType)) {
        project.thumbnailAssetId = asset.id;
      }
      project.updatedAt = asset.createdAt;
      await writeSnapshot(snapshot);
      return asset;
    });
  }

  async getAsset(organizationId: string, assetId: string): Promise<AssetRecord | null> {
    const snapshot = await loadReadySnapshot();
    return (
      snapshot.assets.find((asset) => asset.id === assetId && asset.organizationId === organizationId) ??
      null
    );
  }

  async getAssetById(assetId: string): Promise<AssetRecord | null> {
    const snapshot = await loadReadySnapshot();
    return snapshot.assets.find((asset) => asset.id === assetId) ?? null;
  }

  async readAssetBytes(asset: AssetRecord): Promise<Uint8Array | null> {
    if (asset.storagePath.startsWith("/demo/")) {
      const publicPath = path.join(process.cwd(), "public", asset.storagePath);
      return readLocalAsset(publicPath);
    }
    return readLocalAsset(asset.storagePath);
  }

  async getPublishedShowroomBySlug(slug: string): Promise<ShowroomConfig | null> {
    const snapshot = await loadReadySnapshot();
    const project = snapshot.developments.find(
      (row) => row.slug === slug && row.publicationStatus === "published" && row.showroomConfig,
    );
    return project?.showroomConfig ? parseShowroomConfig(project.showroomConfig) : null;
  }

  async getDevelopmentBySlug(slug: string): Promise<DevelopmentRecord | null> {
    const snapshot = await loadReadySnapshot();
    return snapshot.developments.find((row) => row.slug === slug) ?? null;
  }
}
