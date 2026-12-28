import { mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import type {
  AssetRecord,
  DevelopmentRecord,
  ProjectDetail,
  ProjectSummary,
  PublicationRecord,
  StoreSnapshot,
} from "@/domain/project";
import type { EnquiryRecord } from "@/domain/enquiry";
import { isActiveJob, type GenerationJobRecord } from "@/domain/generation";
import { emptySnapshot } from "@/domain/project";
import { parseShowroomConfig } from "@/engine/parse";
import type { ShowroomConfig } from "@/engine/schema";
import { extensionOf } from "@/storage/validate-upload";
import { localAssetPath, readLocalAsset, writeLocalAsset } from "@/storage/local-files";
import { isImageMime } from "@/storage/validate-upload";
import { assetsDirectory, dataDirectory, storeFilePath } from "./paths";
import { newGenerationJob, showroomColumns, toSummary } from "./showroom-columns";
import {
  GenerationInProgressError,
  type CreateProjectInput,
  type GenerationJobUpdate,
  type ProjectRepository,
  type PublishProjectInput,
  type SaveAssetInput,
  type SaveShowroomInput,
} from "./repository";
import { buildSeedSnapshot, DEMO_ORGANIZATIONS, isSeeded } from "./seed";
import { slugifyName, uniqueSlug } from "./slug";

/**
 * Shared by the whole process. Next.js loads this module once per route, and a
 * queue per copy would let two routes overwrite each other's changes.
 */
const shared = globalThis as typeof globalThis & {
  veyoraWriteQueue?: Promise<void>;
  veyoraSnapshot?: { file: string; stamp: string; snapshot: StoreSnapshot };
};

function enqueueWrite<T>(work: () => Promise<T>): Promise<T> {
  const run = (shared.veyoraWriteQueue ?? Promise.resolve()).then(work);
  shared.veyoraWriteQueue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function toDetail(project: DevelopmentRecord, assets: AssetRecord[]): ProjectDetail {
  return {
    ...project,
    assets: assets.filter((asset) => asset.developmentId === project.id && !asset.removedAt),
  };
}

/** Fills fields added after a store file was written. */
function upgrade(snapshot: StoreSnapshot): StoreSnapshot {
  for (const project of snapshot.developments) {
    const live = project.publicationStatus === "published";
    project.publishedConfig ??= live ? project.showroomConfig : null;
    project.publishedVersion ??= live ? 1 : null;
    project.publishedAt ??= live ? project.updatedAt : null;
  }
  for (const asset of snapshot.assets) {
    asset.sourceAssetId ??= null;
    asset.sourcePage ??= null;
    asset.removedAt ??= null;
  }
  return snapshot;
}

function findProject(snapshot: StoreSnapshot, organizationId: string, projectId: string) {
  return snapshot.developments.find(
    (row) => row.id === projectId && row.organizationId === organizationId,
  );
}

async function readSnapshot(): Promise<StoreSnapshot> {
  await mkdir(dataDirectory(), { recursive: true });
  try {
    const raw = await readFile(storeFilePath(), "utf8");
    const parsed = JSON.parse(raw) as StoreSnapshot;
    if (parsed.version !== 1) {
      throw new Error("The local project store uses an unsupported version.");
    }
    return upgrade(parsed);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return emptySnapshot();
    }
    throw error;
  }
}

async function fileStamp(file: string): Promise<string> {
  const { mtimeMs, size, ino } = await stat(file);
  return `${mtimeMs}:${size}:${ino}`;
}

async function writeSnapshot(snapshot: StoreSnapshot): Promise<void> {
  await mkdir(dataDirectory(), { recursive: true });
  const target = storeFilePath();
  const temporary = `${target}.${crypto.randomUUID()}.tmp`;
  await writeFile(temporary, JSON.stringify(snapshot), "utf8");
  await rename(temporary, target);
  shared.veyoraSnapshot = { file: target, stamp: await fileStamp(target), snapshot };
}

/** A private copy to change and write back. Call only inside enqueueWrite. */
async function loadForUpdate(): Promise<StoreSnapshot> {
  const snapshot = await readSnapshot();
  if (isSeeded(snapshot)) {
    return snapshot;
  }
  await writeSnapshot(buildSeedSnapshot());
  return readSnapshot();
}

/** The current data, parsed only when the file changed. Never modify the result. */
async function loadReadySnapshot(): Promise<StoreSnapshot> {
  const file = storeFilePath();
  const cached = shared.veyoraSnapshot;
  const stamp = await fileStamp(file).catch(() => null);
  if (stamp && cached?.file === file && cached.stamp === stamp) {
    return cached.snapshot;
  }
  return enqueueWrite(async () => {
    const snapshot = await loadForUpdate();
    shared.veyoraSnapshot = { file, stamp: await fileStamp(file), snapshot };
    return snapshot;
  });
}

export class LocalProjectRepository implements ProjectRepository {
  async ensureReady(): Promise<void> {
    await loadReadySnapshot();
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
      .map((project) => {
        const enquiries = snapshot.enquiries?.filter((row) => row.developmentId === project.id) ?? [];
        return toSummary(project, snapshot.assets, enquiries.length);
      });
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
      const snapshot = await loadForUpdate();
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
        publishedConfig: null,
        publishedVersion: null,
        publishedAt: null,
        createdAt: now,
        updatedAt: now,
      };
      snapshot.developments.push(project);
      await writeSnapshot(snapshot);
      return toDetail(project, snapshot.assets);
    });
  }

  async deleteProject(organizationId: string, projectId: string): Promise<boolean> {
    return enqueueWrite(async () => {
      const snapshot = await loadForUpdate();
      if (!findProject(snapshot, organizationId, projectId)) {
        return false;
      }
      snapshot.developments = snapshot.developments.filter((row) => row.id !== projectId);
      snapshot.assets = snapshot.assets.filter((row) => row.developmentId !== projectId);
      snapshot.jobs = snapshot.jobs?.filter((row) => row.developmentId !== projectId);
      snapshot.publications = snapshot.publications?.filter((row) => row.developmentId !== projectId);
      snapshot.enquiries = snapshot.enquiries?.filter((row) => row.developmentId !== projectId);
      await writeSnapshot(snapshot);
      await rm(path.join(assetsDirectory(), organizationId, projectId), { recursive: true, force: true });
      return true;
    });
  }

  async publishProject(input: PublishProjectInput): Promise<DevelopmentRecord> {
    return enqueueWrite(async () => {
      const snapshot = await loadForUpdate();
      const project = findProject(snapshot, input.organizationId, input.projectId);
      if (!project) {
        throw new Error("PROJECT_NOT_FOUND");
      }
      const now = new Date().toISOString();
      const version = (project.publishedVersion ?? 0) + 1;
      Object.assign(project, {
        publicationStatus: "published",
        publishedConfig: input.config,
        publishedVersion: version,
        publishedAt: now,
        updatedAt: now,
      } satisfies Partial<DevelopmentRecord>);
      snapshot.publications = [
        ...(snapshot.publications ?? []),
        {
          organizationId: input.organizationId,
          developmentId: project.id,
          version,
          config: input.config,
          createdBy: input.userId,
          createdAt: now,
        },
      ];
      await writeSnapshot(snapshot);
      return project;
    });
  }

  async unpublishProject(organizationId: string, projectId: string): Promise<DevelopmentRecord> {
    return enqueueWrite(async () => {
      const snapshot = await loadForUpdate();
      const project = findProject(snapshot, organizationId, projectId);
      if (!project) {
        throw new Error("PROJECT_NOT_FOUND");
      }
      project.publicationStatus = "unpublished";
      project.publishedConfig = null;
      project.updatedAt = new Date().toISOString();
      await writeSnapshot(snapshot);
      return project;
    });
  }

  async listPublications(organizationId: string, projectId: string): Promise<PublicationRecord[]> {
    const snapshot = await loadReadySnapshot();
    return (snapshot.publications ?? [])
      .filter((row) => row.developmentId === projectId && row.organizationId === organizationId)
      .sort((a, b) => b.version - a.version);
  }

  async saveShowroom(
    organizationId: string,
    projectId: string,
    input: SaveShowroomInput,
  ): Promise<DevelopmentRecord> {
    return enqueueWrite(async () => {
      const snapshot = await loadForUpdate();
      const project = snapshot.developments.find(
        (row) => row.id === projectId && row.organizationId === organizationId,
      );
      if (!project) {
        throw new Error("PROJECT_NOT_FOUND");
      }
      const takenSlugs = snapshot.developments.filter((row) => row !== project).map((row) => row.slug);
      Object.assign(project, showroomColumns(project, input, takenSlugs), { updatedAt: new Date().toISOString() });
      await writeSnapshot(snapshot);
      return project;
    });
  }

  async startGenerationJob(organizationId: string, projectId: string): Promise<GenerationJobRecord> {
    return enqueueWrite(async () => {
      const snapshot = await loadForUpdate();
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
      const snapshot = await loadForUpdate();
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
      const snapshot = await loadForUpdate();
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
        if (duplicate.removedAt) {
          duplicate.removedAt = null;
          duplicate.createdAt = new Date().toISOString();
          await writeSnapshot(snapshot);
        }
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
        removedAt: null,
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

  async removeAsset(organizationId: string, projectId: string, assetId: string): Promise<boolean> {
    return enqueueWrite(async () => {
      const snapshot = await loadForUpdate();
      const asset = snapshot.assets.find(
        (row) =>
          row.id === assetId &&
          row.developmentId === projectId &&
          row.organizationId === organizationId &&
          row.sourceAssetId === null &&
          !row.removedAt,
      );
      if (!asset) {
        return false;
      }
      asset.removedAt = new Date().toISOString();
      const project = findProject(snapshot, organizationId, projectId);
      if (project?.thumbnailAssetId === assetId && !project.showroomConfig) {
        project.thumbnailAssetId = null;
      }
      await writeSnapshot(snapshot);
      return true;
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

  async saveEnquiry(enquiry: EnquiryRecord): Promise<void> {
    await enqueueWrite(async () => {
      const snapshot = await loadForUpdate();
      snapshot.enquiries = [...(snapshot.enquiries ?? []), enquiry];
      await writeSnapshot(snapshot);
    });
  }

  async listEnquiries(organizationId: string, projectId: string): Promise<EnquiryRecord[]> {
    const snapshot = await loadReadySnapshot();
    return (snapshot.enquiries ?? [])
      .filter((row) => row.developmentId === projectId && row.organizationId === organizationId)
      .toSorted((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async getPublishedShowroomBySlug(slug: string): Promise<ShowroomConfig | null> {
    const snapshot = await loadReadySnapshot();
    const project = snapshot.developments.find(
      (row) => row.slug === slug && row.publicationStatus === "published",
    );
    return project?.publishedConfig ? parseShowroomConfig(project.publishedConfig) : null;
  }
}
