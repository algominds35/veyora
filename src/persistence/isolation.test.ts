import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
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

  it("does not publish a draft without a complete showroom configuration", async () => {
    const project = await repository.createProject({
      organizationId: "org-veyora-demo",
      name: "Incomplete House",
      locationLabel: "",
    });
    await assert.rejects(() => repository.publishProject("org-veyora-demo", project.id), /SHOWROOM_INCOMPLETE/);
    assert.equal(await repository.getPublishedShowroomBySlug(project.slug), null);
  });
});
