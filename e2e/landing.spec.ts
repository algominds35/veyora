import { expect, test } from "@playwright/test";
import { pressRegion } from "./helpers";

test("a visitor explores the demonstration on the landing page without an account", async ({ page }) => {
  test.setTimeout(90_000);
  const failures: string[] = [];
  page.on("pageerror", (error) => failures.push(error.message));
  page.on("response", (response) => {
    if (response.status() >= 400) failures.push(`${response.status()} ${response.url()}`);
  });

  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  const demo = page.getByRole("region", { name: "Live showroom demonstration" });

  await demo.scrollIntoViewIfNeeded();
  await pressRegion(page, "hs-bldg-aurelis", demo);
  await pressRegion(page, "hs-floor-4", demo);
  await expect(demo.getByRole("heading", { name: "Level 4" })).toBeVisible();
  await pressRegion(page, "hs-res-4b", demo);
  await expect(demo.getByRole("heading", { name: "Residence 4B" })).toBeVisible();
  await pressRegion(page, "res-4b-plan-kitchen", demo);
  await expect(demo.getByRole("heading", { name: "Kitchen" })).toBeVisible();
  await expect(demo.getByRole("img")).toHaveCount(1);
  // Phones have no room for the arrows, so the pictures of the rooms are swiped and pressed instead.
  const next = demo.getByRole("button", { name: "Next room" });
  await ((await next.isVisible()) ? next : demo.getByRole("navigation", { name: "Rooms" }).getByRole("button", { name: "Dining room" })).click();
  await expect(demo.getByRole("heading", { name: "Dining room" })).toBeVisible();

  await demo.getByRole("button", { name: "Fullscreen", exact: true }).click();
  await expect(demo.getByRole("button", { name: "Exit fullscreen" })).toBeVisible();
  await expect(demo.getByRole("heading", { name: "Dining room" })).toBeVisible();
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
  for (const image of await page.locator("main img").filter({ visible: true }).all()) {
    await image.scrollIntoViewIfNeeded();
    await expect.poll(() => image.evaluate((node: HTMLImageElement) => node.naturalWidth)).toBeGreaterThan(0);
  }
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
