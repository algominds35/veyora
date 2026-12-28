import { readFile } from "node:fs/promises";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { createShowroom, openWorkspace, pressRegion } from "./helpers";

const INVENTORY = `Building,Unit,Floor,Bedrooms,Status
Aurelis House,1A,1,3,Available
Aurelis House,2A,2,3,Sold
Aurelis House,3A,3,3,Available
Aurelis House,4A,4,3,Reserved
Quay House,Q1,1,2,Available
`;

async function supplied(asset: string, name: string, mimeType = "image/jpeg") {
  return { name, mimeType, buffer: await readFile(path.join(process.cwd(), "public/demo/aurelis", asset)) };
}

/** Clicks the picture in the marks editor at shares of its width and height. */
async function draw(page: Page, corners: Array<[number, number]>) {
  const picture = page.getByTestId("marks-picture");
  await expect.poll(async () => (await picture.boundingBox())?.height ?? 0).toBeGreaterThan(100);
  const box = (await picture.boundingBox())!;
  for (const [x, y] of corners) {
    await picture.click({ position: { x: box.width * x, y: box.height * y } });
  }
}

test("renders, a plan, a panorama and a 3D model become one published showroom", async ({ page, browser }) => {
  test.setTimeout(300_000);
  await openWorkspace(page, "Northline Studio");
  await createShowroom(page, [
    { name: "homes.csv", mimeType: "text/csv", buffer: Buffer.from(INVENTORY) },
    await supplied("development.jpg", "Aerial view.jpg"),
    await supplied("exterior-hero.jpg", "Aurelis House exterior.jpg"),
    await supplied("quay-house.jpg", "Quay House exterior.jpg"),
    await supplied("cutaway-a.jpg", "Residence 3A floor plan.jpg"),
    await supplied("living.jpg", "Residence 3A living room.jpg"),
    await supplied("terrace-360.jpg", "Residence 3A terrace 360.jpg"),
    await supplied("development.glb", "Whole site.glb", "model/gltf-binary"),
  ]);

  const item = (title: string) => page.getByRole("tabpanel").getByRole("listitem").filter({ hasText: title });
  const editor = page.getByRole("dialog");

  // Outlining the front once gives every floor its own region.
  await page.getByRole("tab", { name: "Images" }).click();
  await page.getByRole("button", { name: "Aurelis House exterior" }).click();
  await page.getByRole("button", { name: "Mark this picture" }).click();
  await editor.getByRole("button", { name: "Divide Aurelis House into floors" }).click();
  await draw(page, [[0.25, 0.25], [0.75, 0.25], [0.75, 0.75], [0.25, 0.75]]);
  await editor.getByRole("button", { name: "Divide into 4 floors" }).click();
  await editor.getByRole("button", { name: "Save floors" }).click();
  await expect(editor.getByRole("button", { name: /^Remove Aurelis House, Floor/ })).toHaveCount(4);
  await editor.getByRole("button", { name: "Close" }).click();

  await page.getByRole("tab", { name: "To check" }).click();
  await item("Show buyers where each building is").getByRole("button").first().click();
  await page.getByRole("button", { name: "Mark this picture" }).click();
  await editor.getByLabel("What to mark").selectOption({ label: "Aurelis House" });
  await draw(page, [[0.62, 0.2], [0.95, 0.2], [0.95, 0.6], [0.62, 0.6]]);
  await editor.getByRole("button", { name: "Save", exact: true }).click();
  await expect(editor.getByRole("button", { name: "Remove Aurelis House" })).toBeVisible();
  await editor.getByRole("button", { name: "Close" }).click();
  await expect(item("Show buyers where each building is")).toHaveCount(0);

  await page.getByRole("tab", { name: "Images" }).click();
  await page.getByRole("button", { name: "Residence 3A floor plan" }).click();
  await page.getByRole("button", { name: "Mark rooms" }).click();
  for (const [kind, x] of [["Living room", 0.3], ["Terrace", 0.7]] as const) {
    await editor.getByLabel("What to mark").selectOption({ label: "Another room" });
    await editor.getByLabel("Kind of room").selectOption({ label: kind });
    await draw(page, [[x, 0.4], [x + 0.15, 0.4], [x + 0.15, 0.6], [x, 0.6]]);
    await editor.getByRole("button", { name: "Save", exact: true }).click();
    await expect(editor.getByRole("button", { name: `Remove ${kind}` })).toBeVisible();
  }
  await editor.getByRole("button", { name: "Close" }).click();

  await page.getByRole("button", { name: "Continue to publish" }).click();
  await page.getByRole("button", { name: "Publish showroom" }).click();
  await expect(page.getByRole("heading", { name: /is live$/ })).toBeVisible();
  const href = await page.getByRole("link", { name: "Open", exact: true }).getAttribute("href");

  const { viewport, hasTouch, isMobile, userAgent, deviceScaleFactor } = test.info().project.use;
  const buyer = await browser.newContext({ viewport, hasTouch, isMobile, userAgent, deviceScaleFactor });
  const visit = await buyer.newPage();
  const failures: string[] = [];
  visit.on("pageerror", (error) => failures.push(error.message));
  visit.on("response", (response) => {
    if (response.status() >= 400) failures.push(`${response.status()} ${response.url()}`);
  });
  const heading = (name: string) => visit.getByRole("heading", { name, exact: true });

  await visit.goto(new URL(href!).pathname);
  await pressRegion(visit, "mark-building-building-aurelis-house");
  await expect(visit.locator('polygon[data-hotspot^="mark-floor-"]')).toHaveCount(4);
  await pressRegion(visit, "mark-floor-building-aurelis-house-floor-3");
  await expect(heading("Floor 3")).toBeVisible();
  await visit.getByRole("button", { name: /Residence 3A/ }).last().click();
  await expect(heading("Residence 3A")).toBeVisible();
  const plan = visit.locator("polygon[data-hotspot*='-plan-1-hotspot-']");
  await expect(plan).toHaveCount(2);
  await pressRegion(visit, (await plan.first().getAttribute("data-hotspot"))!);
  await expect(heading("Living room")).toBeVisible();
  await visit.getByRole("button", { name: "Floor plan" }).click();
  await pressRegion(visit, (await plan.last().getAttribute("data-hotspot"))!);
  await expect(heading("Terrace")).toBeVisible();
  await expect(visit.locator('[data-visualization-mode="panorama"] canvas')).toBeVisible({ timeout: 40_000 });

  await visit.goto(new URL(href!).pathname);
  await visit.getByRole("button", { name: "3D model" }).click();
  await expect(visit.locator('button[data-hotspot="model:Quay House"]')).toBeVisible({ timeout: 60_000 });
  await visit.locator('button[data-hotspot="model:Aurelis House"]').dispatchEvent("click");
  await expect(visit.locator('button[data-hotspot="model:Level 4"]')).toBeVisible({ timeout: 60_000 });
  expect(failures).toEqual([]);
  await buyer.close();
});
