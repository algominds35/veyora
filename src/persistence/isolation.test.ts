import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import type { DevelopmentRecord } from "@/domain/project";
import { assembleShowroom } from "@/generation/assemble";
import { propertyModelSchema } from "@/generation/model";
import { hasUnpublishedChanges, toPublicConfig } from "@/publishing/public-config";
import { LocalProjectRepository } from "./local-store";

const jpegBytes = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);

describe("tenant isolation and persistence", () => {
  let directory = "";
  let repository: LocalProjectRepository;

  before(async () => {
    directory = await mkdtemp(path.join(os.tmpdir(), "veyora-store-"));
    process.env.VEYORA_DATA_DIR = directory;
    repository = new LocalProjectRepository();
    await repository.ensureReady();
  });

  after(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  it("keeps each workspace's projects private", async () => {
    const harbour = await repository.createProject({
      organizationId: "org-veyora-demo",
      name: "Harbour House",
      locationLabel: "Quay",
    });
    const northline = await repository.createProject({
      organizationId: "org-northline-studio",
      name: "Northline Court",
      locationLabel: "Ridge",
    });

    const harbourList = await repository.listProjects("org-veyora-demo");
    const northlineList = await repository.listProjects("org-northline-studio");

    assert.equal(harbourList.some((project) => project.id === harbour.id), true);
    assert.equal(harbourList.some((project) => project.id === northline.id), false);
    assert.equal(northlineList.some((project) => project.id === northline.id), true);
    assert.equal(await repository.getProject("org-veyora-demo", northline.id), null);
    assert.equal(await repository.getProject("org-northline-studio", harbour.id), null);
  });

  it("stores original uploads and hides them from the other workspace", async () => {
    const project = await repository.createProject({
      organizationId: "org-veyora-demo",
      name: "Upload House",
      locationLabel: "Harbour",
    });
    const asset = await repository.saveAsset({
      organizationId: "org-veyora-demo",
      developmentId: project.id,
      originalFilename: "exterior.jpg",
      mimeType: "image/jpeg",
      byteSize: jpegBytes.byteLength,
      checksumSha256: "demo",
      kind: "image",
      bytes: jpegBytes,
    });

    const owned = await repository.getAsset("org-veyora-demo", asset.id);
    const foreign = await repository.getAsset("org-northline-studio", asset.id);
    const bytes = owned ? await repository.readAssetBytes(owned) : null;

    assert.ok(owned);
    assert.equal(foreign, null);
    assert.deepEqual(bytes, jpegBytes);

    const reloaded = new LocalProjectRepository();
    const persisted = await reloaded.getProject("org-veyora-demo", project.id);
    assert.equal(persisted?.assets.length, 1);
    assert.equal(persisted?.name, "Upload House");
  });

  it("keeps edits private until the next publish, and keeps every version", async () => {
    const organizationId = "org-veyora-demo";
    const { id: projectId } = await repository.createProject({ organizationId, name: "Quay", locationLabel: "" });
    const model = propertyModelSchema.parse({
      version: 1, method: "rules", facts: {}, residences: [], amenities: [], images: [], plans: [], notices: [],
    });
    const save = (name: string) =>
      repository.saveShowroom(organizationId, projectId, {
        model,
        config: assembleShowroom(model, { organizationId, developmentId: projectId, slug: "quay", fallbackName: name }),
      });
    const publish = async (project: DevelopmentRecord) =>
      repository.publishProject({
        organizationId, projectId, userId: "user", config: toPublicConfig(project.showroomConfig!),
      });

    const draft = await save("First Name");
    assert.equal(draft.slug, "first-name");
    assert.equal(await repository.getPublishedShowroomBySlug("first-name"), null);

    await publish(draft);
    const edited = await save("Second Name");
    assert.equal(edited.slug, "first-name", "a published address never changes");
    assert.equal(hasUnpublishedChanges(edited), true);
    const live = await repository.getPublishedShowroomBySlug("first-name");
    assert.equal(live?.branding.displayName, "First Name");

    const second = await publish(edited);
    assert.equal(second.publishedVersion, 2);
    assert.equal(hasUnpublishedChanges(second), false);
    const versions = await repository.listPublications(organizationId, projectId);
    assert.deepEqual(versions.map((entry) => entry.config.branding.displayName), ["Second Name", "First Name"]);
    assert.deepEqual(await repository.listPublications("org-northline-studio", projectId), []);

    await repository.unpublishProject(organizationId, projectId);
    assert.equal(await repository.getPublishedShowroomBySlug("first-name"), null);
  });

  it("keeps enquiries with the project they were sent to", async () => {
    const organizationId = "org-veyora-demo";
    const { id: developmentId } = await repository.createProject({ organizationId, name: "Asked About", locationLabel: "" });
    const enquiry = (id: string, createdAt: string) => ({
      id, organizationId, developmentId, intent: "viewing" as const, residenceName: "Residence 1", name: "Buyer",
      email: "buyer@example.com", phone: null, preferredDate: null, message: null, createdAt,
    });
    await repository.saveEnquiry(enquiry("first", "2026-01-01T00:00:00.000Z"));
    await repository.saveEnquiry(enquiry("second", "2026-01-02T00:00:00.000Z"));
    const read = async (organization: string) =>
      (await repository.listEnquiries(organization, developmentId)).map((entry) => entry.id);
    assert.deepEqual(await read(organizationId), ["second", "first"]);
    assert.deepEqual(await read("org-northline-studio"), []);
    const listed = (await repository.listProjects(organizationId)).find((project) => project.id === developmentId);
    assert.equal(listed?.enquiryCount, 2);
    await repository.deleteProject(organizationId, developmentId);
    assert.deepEqual(await read(organizationId), []);
  });

  it("keeps every change when separately loaded copies of the store write at once", async () => {
    const load = createRequire(import.meta.url);
    delete load.cache[load.resolve("./local-store.ts")];
    const copy = load("./local-store.ts") as typeof import("./local-store");
    assert.notEqual(copy.LocalProjectRepository, LocalProjectRepository);
    const stores = [repository, new copy.LocalProjectRepository()];
    const created = await Promise.all(
      Array.from({ length: 12 }, (_, index) =>
        stores[index % 2]!.createProject({
          organizationId: "org-veyora-demo", name: `Parallel ${index}`, locationLabel: "",
        }),
      ),
    );
    const stored = new Set((await repository.listProjects("org-veyora-demo")).map((project) => project.id));
    assert.ok(created.every((project) => stored.has(project.id)));
  });

  it("deletes a project with its files only for its own workspace", async () => {
    const organizationId = "org-veyora-demo";
    const project = await repository.createProject({ organizationId, name: "Short Stay", locationLabel: "" });
    const asset = await repository.saveAsset({
      organizationId, developmentId: project.id, originalFilename: "a.jpg", mimeType: "image/jpeg",
      byteSize: jpegBytes.byteLength, checksumSha256: "x", kind: "image", bytes: jpegBytes,
    });
    assert.equal(await repository.deleteProject("org-northline-studio", project.id), false);
    assert.equal(await repository.deleteProject(organizationId, project.id), true);
    assert.equal(await repository.getAssetById(asset.id), null);
    assert.equal(await repository.readAssetBytes(asset), null);
  });
});
