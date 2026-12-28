import { expect, test, type Page } from "@playwright/test";
import { brochure, createShowroom, openWorkspace } from "./helpers";

async function publicAddress(page: Page): Promise<string> {
  const href = await page.getByRole("link", { name: "Open", exact: true }).getAttribute("href");
  return new URL(href!).pathname;
}

async function showPanel(page: Page, name: "Checklist" | "Showroom") {
  const toggle = page.getByRole("button", { name, exact: true });
  if (await toggle.isVisible()) {
    await toggle.click();
  }
}

test("two brochures become two different published showrooms", async ({ page, browser }) => {
  test.setTimeout(150_000);
  await openWorkspace(page, "Northline Studio");

  const published: Record<string, string> = {};
  for (const [file, name] of [["northlight-house", "Northlight House"], ["casa-miralta", "Casa Miralta"]] as const) {
    await page.goto("/projects");
    await createShowroom(page, [brochure(file)]);
    await expect(page.locator("header").getByText(name)).toBeVisible();
    await showPanel(page, "Showroom");
    await expect(page.frameLocator("iframe").getByRole("heading", { name })).toBeVisible();
    await showPanel(page, "Checklist");
    await page.getByRole("button", { name: "Continue to publish" }).click();
    await page.getByRole("button", { name: "Publish showroom" }).click();
    await expect(page.getByRole("heading", { name: `${name} is live` })).toBeVisible();
    published[name] = await publicAddress(page);
  }

  // A buyer has no session, so nothing may depend on the customer's own access.
  const buyer = await browser.newContext();
  const visit = await buyer.newPage();
  const failures: string[] = [];
  visit.on("response", (response) => {
    if (response.status() >= 400) {
      failures.push(`${response.status()} ${response.url()}`);
    }
  });
  const themes = new Set<string | null>();
  for (const [name, address] of Object.entries(published)) {
    await visit.goto(address);
    await expect(visit.getByRole("heading", { name })).toBeVisible();
    themes.add(await visit.locator("[data-template]").getAttribute("data-template"));
    await visit.getByRole("button", { name: "Explore residences" }).click();
    // Nobody has marked the floors on these buildings, so none may be drawn on them.
    await expect(visit.locator("polygon")).toHaveCount(0);
    await visit.waitForLoadState("networkidle");
    const broken = await visit.locator("img").evaluateAll(
      (images) => images.filter((image) => (image as HTMLImageElement).naturalWidth === 0).length,
    );
    expect(broken).toBe(0);
    await expect(visit.locator('meta[property="og:image"]')).toHaveAttribute("content", /^http.*\/api\/public-assets\//);
  }
  expect(themes.size).toBe(2);
  expect(failures).toEqual([]);
  await buyer.close();
});

test("edits show in the preview, stay private until published, and can be rolled back", async ({ page, request }) => {
  test.setTimeout(120_000);
  await openWorkspace(page, "Northline Studio");
  const id = await createShowroom(page, [brochure("northlight-house")]);
  const { workspace } = (await (await page.request.get(`/api/projects/${id}`)).json()) as {
    workspace: { files: Array<{ id: string }>; model: { images: Array<{ assetId: string }> } };
  };
  const original = `/api/public-assets/${workspace.files[0]!.id}`;
  const picture = `/api/public-assets/${workspace.model.images[0]!.assetId}`;
  expect((await request.get(picture)).status()).toBe(404);

  await page.getByRole("button", { name: "Continue to publish" }).click();
  await page.getByRole("button", { name: "Publish showroom" }).click();
  await expect(page.getByRole("heading", { name: "Northlight House is live" })).toBeVisible();
  const address = await publicAddress(page);
  expect((await request.get(picture)).status()).toBe(200);
  expect((await request.get(original)).status(), "the brochure itself is never public").toBe(404);

  await page.getByRole("navigation", { name: "Progress" }).getByRole("button", { name: "Review" }).click();
  await page.getByRole("tab", { name: "Details" }).click();
  await page.getByLabel("Development name").fill("Northlight Gardens");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.locator("header").getByText("Northlight Gardens")).toBeVisible();
  await showPanel(page, "Showroom");
  await expect(page.frameLocator("iframe").getByRole("heading", { name: "Northlight Gardens" })).toBeVisible();
  expect(await (await request.get(address)).text()).not.toContain("Northlight Gardens");

  await page.reload();
  await showPanel(page, "Checklist");
  await page.getByRole("button", { name: "Continue to publish" }).click();
  await page.getByRole("button", { name: "Publish changes" }).click();
  await expect(page.getByRole("heading", { name: "Northlight Gardens is live" })).toBeVisible();
  await expect(page.getByText("Version 2")).toBeVisible();
  await expect(page.getByRole("button", { name: "Publish changes" })).toHaveCount(0);
  expect(await publicAddress(page), "the address survives a rename").toBe(address);
  expect(await (await request.get(address)).text()).toContain("Northlight Gardens");

  await page.getByRole("listitem").filter({ hasText: "Version 1" }).getByRole("button", { name: "Make live" }).click();
  await expect(page.getByText("Version 3")).toBeVisible();
  expect(await (await request.get(address)).text()).not.toContain("Northlight Gardens");

  await page.getByRole("button", { name: "Unpublish" }).click();
  await page.getByRole("button", { name: "Unpublish" }).click();
  await expect(page.getByRole("heading", { name: "Publish your showroom" })).toBeVisible();
  expect(await (await request.get(address)).text()).not.toContain("NORTHLIGHT HOUSE");
  expect((await request.get(picture)).status()).toBe(404);
});

test("the checklist fixes a gap in place", async ({ page }) => {
  test.setTimeout(90_000);
  await openWorkspace(page, "Northline Studio");
  await createShowroom(page, [brochure("casa-miralta")]);
  const items = page.getByRole("tabpanel").getByRole("listitem");
  const before = await items.count();
  expect(before).toBeGreaterThan(0);
  await items.first().getByRole("button").first().click();
  await page.getByRole("button", { name: "Leave as it is" }).click();
  await expect(items).toHaveCount(before - 1);
  await page.reload();
  await expect(items).toHaveCount(before - 1);
});
