import { expect, test } from "@playwright/test";

test("a visitor explores the demonstration on the landing page without an account", async ({ page }) => {
  const failures: string[] = [];
  page.on("pageerror", (error) => failures.push(error.message));
  page.on("response", (response) => {
    if (response.status() >= 400) failures.push(`${response.status()} ${response.url()}`);
  });

  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  const demo = page.getByRole("region", { name: "Live showroom demonstration" });

  await demo.getByRole("button", { name: "Explore residences" }).click();
  await demo.getByRole("button", { name: "Level 12 2 residences" }).click();
  await demo.getByRole("button", { name: /12A/ }).click();
  await expect(demo.getByRole("heading", { name: "Residence 12A" })).toBeVisible();

  // The first match is the label on the plan itself.
  await demo.getByRole("button", { name: "Kitchen" }).first().click();
  await expect(demo.getByRole("heading", { name: "Kitchen" })).toBeVisible();
  await expect(demo.getByRole("img")).toHaveCount(1);
  await demo.getByRole("button", { name: "Next room" }).click();
  await expect(demo.getByRole("heading", { name: "Primary bedroom" })).toBeVisible();

  await demo.getByRole("button", { name: "Fullscreen", exact: true }).click();
  await expect(demo.getByRole("button", { name: "Exit fullscreen" })).toBeVisible();
  await expect(demo.getByRole("heading", { name: "Primary bedroom" })).toBeVisible();
  await demo.getByRole("button", { name: "Exit fullscreen" }).click();
  await expect(demo.getByRole("button", { name: "Fullscreen", exact: true })).toBeVisible();

  await expect(page).toHaveURL("/");
  expect(failures).toEqual([]);
});

test("the demonstration covers the page where browsers have no element fullscreen", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Element.prototype, "requestFullscreen", { value: undefined });
  });
  await page.goto("/");
  const demo = page.getByRole("region", { name: "Live showroom demonstration" });
  await demo.getByRole("button", { name: "Fullscreen", exact: true }).click();
  await expect(demo.getByRole("button", { name: "Exit fullscreen" })).toBeVisible();
  const box = await demo.locator("[data-template]").boundingBox();
  expect(box).toMatchObject({ x: 0, y: 0, height: page.viewportSize()!.height });
  await page.keyboard.press("Escape");
  await expect(demo.getByRole("button", { name: "Fullscreen", exact: true })).toBeVisible();
});

test("the landing page fits the screen and loads its images", async ({ page }) => {
  await page.goto("/");
  for (const image of await page.locator("main img").all()) {
    await image.scrollIntoViewIfNeeded();
    await expect.poll(() => image.evaluate((node: HTMLImageElement) => node.naturalWidth)).toBeGreaterThan(0);
  }
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
