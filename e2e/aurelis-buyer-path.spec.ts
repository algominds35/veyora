import { expect, test, type Page } from "@playwright/test";
import { pressRegion, regionPoints } from "./helpers";

const SHOWROOM = "/showroom/aurelis-residences";

const heading = (page: Page, name: string) => page.getByRole("heading", { name, exact: true });

async function openResidence(page: Page, level: number, residence: string) {
  await page.goto(SHOWROOM);
  await pressRegion(page, `hs-floor-${level}`);
  await pressRegion(page, `hs-res-${residence}`);
}

test("every floor opens from the building", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto(SHOWROOM);
  await expect(heading(page, "Aurelis Residences")).toBeVisible();
  await expect(page.getByText("Fictional demonstration. Invented specifications.")).toBeVisible();
  await page.getByRole("button", { name: "Explore residences" }).click();

  for (const level of [1, 2, 3, 4, 5, 6, 7]) {
    await expect(heading(page, "Choose a floor")).toBeVisible();
    await pressRegion(page, `hs-floor-${level}`);
    await expect(heading(page, level === 7 ? "Penthouse" : `Level ${level}`)).toBeVisible();
    await expect(page.locator('polygon[data-hotspot^="hs-res-"]')).toHaveCount(level === 7 ? 1 : 2);
    await page.getByRole("button", { name: "All floors" }).click();
  }
});

test("a buyer goes from the building to a room and back", async ({ page }) => {
  test.setTimeout(120_000);
  const failures: string[] = [];
  page.on("pageerror", (error) => failures.push(error.message));
  page.on("response", (response) => {
    if (response.status() >= 400) failures.push(`${response.status()} ${response.url()}`);
  });

  await openResidence(page, 3, "3a");
  await expect(heading(page, "Residence 3A")).toBeVisible();

  const rooms = [
    ["living", "Living room"], ["kitchen", "Kitchen"], ["dining", "Dining room"],
    ["primary", "Primary bedroom"], ["bedroom-two", "Second bedroom"], ["bedroom-three", "Third bedroom"],
    ["bathroom", "Primary bathroom"], ["dressing", "Dressing room"], ["terrace", "Terrace"],
  ] as const;
  const pictures = new Set<string | null>();
  for (const [key, name] of rooms) {
    await pressRegion(page, `res-3a-plan-${key}`);
    await expect(heading(page, name)).toBeVisible();
    await expect(page.getByRole("img")).toHaveCount(1);
    pictures.add(await page.getByRole("img").getAttribute("src"));
    await page.getByRole("button", { name: "Floor plan" }).click();
    await expect(heading(page, "Residence 3A")).toBeVisible();
  }
  expect(pictures.size, "each room has its own interior").toBe(rooms.length);

  await page.getByRole("button", { name: "Residences", exact: true }).last().click();
  await expect(heading(page, "Level 3")).toBeVisible();
  await pressRegion(page, "hs-res-3b");
  await expect(heading(page, "Residence 3B")).toBeVisible();
  await pressRegion(page, "res-3b-plan-kitchen");
  await expect(heading(page, "Kitchen")).toBeVisible();

  await page.getByRole("button", { name: "Book viewing" }).last().click();
  await expect(page.getByRole("heading", { name: "Book a viewing" })).toBeVisible();
  await expect(page.getByText("there is nobody to contact")).toBeVisible();
  expect(failures).toEqual([]);
});

test("the penthouse opens on both levels", async ({ page }) => {
  await openResidence(page, 7, "ph");
  await expect(heading(page, "Duplex Penthouse")).toBeVisible();
  await pressRegion(page, "res-ph-plan-lower-dining");
  await expect(heading(page, "Dining room")).toBeVisible();
  await page.getByRole("button", { name: "Floor plan" }).click();

  await page.getByRole("button", { name: "Upper level" }).click();
  await pressRegion(page, "res-ph-plan-upper-bedroom-three");
  await expect(heading(page, "Third bedroom")).toBeVisible();
  await page.getByRole("button", { name: "Floor plan" }).click();
  await expect(page.getByRole("button", { name: "Upper level" })).toHaveAttribute("aria-pressed", "true");
});

test("doorways in a picture lead to the next room", async ({ page }) => {
  await openResidence(page, 2, "2b");
  await pressRegion(page, "res-2b-plan-living");
  await expect(heading(page, "Living room")).toBeVisible();
  const image = page.getByRole("img");
  await expect(image).toHaveCount(1);
  const terrace = page.getByRole("button", { name: "Terrace" });
  const view = page.viewportSize()!;

  // Looking around brings a doorway into the frame, and must not open anything by itself.
  const left = async () => (await image.boundingBox())!.x;
  const before = await left();
  await page.mouse.move(view.width * 0.6, view.height * 0.4);
  await page.mouse.down();
  await page.mouse.move(view.width * 0.1, view.height * 0.4, { steps: 8 });
  await page.mouse.up();
  await expect.poll(left).toBeLessThan(before - 20);
  await expect(heading(page, "Living room")).toBeVisible();

  await terrace.click();
  await expect(heading(page, "Terrace")).toBeVisible();
});

test("nothing covers the floors, apartments or rooms", async ({ page }) => {
  await page.goto(SHOWROOM);
  for (const level of [2, 3, 4, 5, 6, 7]) {
    const { reachable } = await regionPoints(page, `hs-floor-${level}`);
    expect(reachable, `level ${level}`).toBeGreaterThan(0.7);
  }
  await pressRegion(page, "hs-floor-4");
  for (const id of ["hs-res-4a", "hs-res-4b"]) {
    expect((await regionPoints(page, id)).reachable, id).toBeGreaterThan(0.6);
  }
});

test("pointing at a floor highlights it and says what is there", async ({ page }) => {
  test.skip(Boolean(test.info().project.use.hasTouch), "A finger cannot hover.");
  await page.goto(SHOWROOM);
  const region = page.locator('polygon[data-hotspot="hs-floor-5"]');
  const label = page.getByRole("button", { name: "Level 5, 2 residences, 2 available" });
  await expect(region).toHaveAttribute("fill-opacity", "0");
  await expect(label).toHaveCSS("opacity", "0");

  const { points } = await regionPoints(page, "hs-floor-5");
  await page.mouse.move(points[3]!.x, points[3]!.y);
  await expect(region).not.toHaveAttribute("fill-opacity", "0");
  await expect(label).toHaveCSS("opacity", "1");
});

test("a click that starts before the label appears still opens the floor", async ({ page }) => {
  test.skip(Boolean(test.info().project.use.hasTouch), "A finger cannot hover.");
  await page.goto(SHOWROOM);
  const { points } = await regionPoints(page, "hs-floor-4");
  await page.mouse.move(points[0]!.x, points[0]!.y);
  await page.mouse.down();
  await expect(page.getByRole("button", { name: /^Level 4, / })).toHaveCSS("opacity", "1");
  await page.mouse.up();
  await expect(heading(page, "Level 4")).toBeVisible();
});

test("the building works from the keyboard", async ({ page }) => {
  await page.goto(SHOWROOM);
  await page.getByRole("button", { name: /^Level 6, / }).focus();
  await page.keyboard.press("Enter");
  await expect(heading(page, "Level 6")).toBeVisible();
  await page.getByRole("button", { name: /6A/ }).first().focus();
  await page.keyboard.press("Enter");
  await expect(heading(page, "Residence 6A")).toBeVisible();
});
