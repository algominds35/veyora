import { expect, test, type Page } from "@playwright/test";
import { pressRegion, regionPoints } from "./helpers";

const SHOWROOM = "/showroom/aurelis-residences";

const heading = (page: Page, name: string) => page.getByRole("heading", { name, exact: true });

async function openBuilding(page: Page) {
  await page.goto(SHOWROOM);
  await pressRegion(page, "hs-bldg-aurelis");
  await expect(heading(page, "Choose a floor")).toBeVisible();
}

async function openResidence(page: Page, level: number, residence: string) {
  await openBuilding(page);
  await pressRegion(page, `hs-floor-${level}`);
  await pressRegion(page, `hs-res-${residence}`);
}

test("every floor opens from the building", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto(SHOWROOM);
  await expect(heading(page, "Aurelis Residences")).toBeVisible();
  await expect(page.getByText("Fictional demonstration, invented details")).toBeVisible();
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
  const terrace = page.locator('button[data-hotspot$="-terrace"]');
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
  await openBuilding(page);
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
  await openBuilding(page);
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
  await openBuilding(page);
  const { points } = await regionPoints(page, "hs-floor-4");
  await page.mouse.move(points[0]!.x, points[0]!.y);
  await page.mouse.down();
  await expect(page.getByRole("button", { name: /^Level 4, / })).toHaveCSS("opacity", "1");
  await page.mouse.up();
  await expect(heading(page, "Level 4")).toBeVisible();
});

test("the building works from the keyboard", async ({ page }) => {
  await openBuilding(page);
  await page.getByRole("button", { name: /^Level 6, / }).focus();
  await page.keyboard.press("Enter");
  await expect(heading(page, "Level 6")).toBeVisible();
  await page.getByRole("button", { name: /6A/ }).first().focus();
  await page.keyboard.press("Enter");
  await expect(heading(page, "Residence 6A")).toBeVisible();
});

test("the overview leads to each building and amenity, and back", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto(SHOWROOM);
  for (const id of ["hs-bldg-aurelis", "hs-bldg-quay"]) {
    expect((await regionPoints(page, id)).reachable, id).toBeGreaterThan(0.4);
  }
  await pressRegion(page, "hs-bldg-quay");
  await expect(page.getByRole("navigation", { name: "Buildings" }).getByRole("button", { name: "Quay House" })).toHaveAttribute("aria-current", "true");
  await expect(page.locator('polygon[data-hotspot^="hs-quay-"]')).toHaveCount(3);
  await pressRegion(page, "hs-quay-1");
  await expect(heading(page, "First floor")).toBeVisible();
  await page.getByRole("button", { name: "All floors" }).click();
  await page.getByRole("navigation", { name: "Buildings" }).getByRole("button", { name: "Aurelis House" }).click();
  await expect(page.locator('polygon[data-hotspot^="hs-floor-"]')).toHaveCount(7);

  await page.getByRole("button", { name: "Overview" }).last().click();
  await page.getByRole("button", { name: "Harbour pool" }).first().click();
  await expect(heading(page, "Harbour pool")).toBeVisible();
  await page.getByRole("button", { name: "Quay gardens" }).last().click();
  await expect(heading(page, "Quay gardens")).toBeVisible();
});

test("the map says where the buyer is and takes them elsewhere", async ({ page }) => {
  await openResidence(page, 3, "3a");
  await pressRegion(page, "res-3a-plan-living");
  await expect(heading(page, "Living room")).toBeVisible();
  await page.getByRole("button", { name: "Map", exact: true }).click();
  const map = page.getByRole("dialog", { name: "Map" });
  await expect(map.getByLabel("You are here")).toContainText("Residence 3A");
  await expect(map.locator('button[aria-current="location"]').first()).toHaveText("Aurelis House");
  await map.getByRole("button", { name: "Second floor" }).click();
  await expect(map).toHaveCount(0);
  await expect(heading(page, "Second floor")).toBeVisible();

  await page.getByRole("button", { name: "Map", exact: true }).click();
  await map.getByRole("button", { name: "Spa" }).click();
  await expect(heading(page, "Spa")).toBeVisible();
  await page.getByRole("button", { name: "Map", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(map).toHaveCount(0);
});

test("rooms can be browsed by thumbnail, and their details explained", async ({ page }) => {
  await openResidence(page, 3, "3a");
  await pressRegion(page, "res-3a-plan-living");
  const rooms = page.getByRole("navigation", { name: "Rooms" });
  await expect(rooms.locator('[aria-current="true"]')).toHaveText("Living room");
  await page.getByRole("button", { name: "Travertine pier" }).click();
  await expect(page.getByRole("status")).toContainText("The stone of the facade carries on indoors");
  await page.getByRole("button", { name: "Close detail" }).click();
  await expect(page.getByRole("status")).toHaveCount(0);

  await rooms.getByRole("button", { name: "Kitchen" }).click();
  await expect(heading(page, "Kitchen")).toBeVisible();
  await expect(rooms.locator('[aria-current="true"]')).toHaveText("Kitchen");
  await page.getByRole("button", { name: "Enquire" }).click();
  await expect(page.getByRole("dialog")).toContainText("there is nobody to contact");
});

test("the penthouse terrace is a real panorama that turns", async ({ page }) => {
  test.setTimeout(120_000);
  await openResidence(page, 7, "ph");
  await pressRegion(page, "res-ph-plan-lower-terrace");
  await expect(heading(page, "Terrace")).toBeVisible();
  await expect(page.locator('[data-visualization-mode="panorama"]')).toBeVisible();
  const seating = page.locator('button[data-hotspot="res-ph-terrace-360-seating"]');
  await expect(seating).toBeVisible({ timeout: 40_000 });
  const across = async () => (await seating.boundingBox())?.x ?? null;
  const before = await across();
  const view = page.viewportSize()!;
  await page.mouse.move(view.width * 0.5, view.height * 0.35);
  await page.mouse.down();
  await page.mouse.move(view.width * 0.4, view.height * 0.35, { steps: 4 });
  await page.mouse.up();
  await expect.poll(across, { timeout: 30_000 }).not.toBe(before);
  await expect(heading(page, "Terrace")).toBeVisible();

  await page.getByRole("button", { name: "Picture" }).click();
  await expect(page.locator('[data-visualization-mode="image_cinematic"]')).toBeVisible();
});

test("the 3D model opens a building, a floor and a home", async ({ page }) => {
  test.setTimeout(180_000);
  let deliver = () => {};
  const held = new Promise<void>((resolve) => (deliver = resolve));
  await page.route("**/development.glb", async (route) => {
    await held;
    await route.continue();
  });
  await page.goto(SHOWROOM);
  await page.getByRole("button", { name: "3D model" }).click();
  // The picture stays while the model is on its way.
  await expect(page.getByText("Loading the view")).toBeVisible();
  await expect(page.getByTestId("while-loading").locator("img")).toBeVisible();
  deliver();
  const part = (name: string) => page.locator(`button[data-hotspot="model:${name}"]`);
  const press = async (name: string) => {
    await expect(part(name)).toBeVisible({ timeout: 60_000 });
    await part(name).dispatchEvent("click");
  };
  await press("Aurelis House");
  await expect(heading(page, "Choose a floor")).toBeVisible();
  await press("Level 4");
  await expect(heading(page, "Level 4")).toBeVisible();
  await expect(part("Residence 4A")).toBeVisible({ timeout: 60_000 });

  // The parts themselves are what a buyer selects, so this presses the model and not its label.
  const canvas = page.locator("canvas");
  await expect
    .poll(async () => {
      const label = await part("Residence 4B").boundingBox();
      if (!label) return false;
      await canvas.dispatchEvent("pointermove", { bubbles: true });
      const point = { clientX: label.x + label.width / 2, clientY: label.y + label.height + 6, pointerId: 1, isPrimary: true, button: 0, bubbles: true };
      await canvas.dispatchEvent("pointerdown", point);
      await canvas.dispatchEvent("pointerup", point);
      return page.getByRole("heading", { name: "Residence 4B", exact: true }).isVisible();
    }, { timeout: 60_000, intervals: [2000] })
    .toBe(true);
});
