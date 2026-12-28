import path from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";

export function brochure(name: string): string {
  return path.join(process.cwd(), "fixtures/brochures", `${name}.pdf`);
}

export async function openWorkspace(page: Page, name: string) {
  await page.goto("/projects");
  await page.getByRole("button", { name: new RegExp(name) }).click();
  await expect(page.getByRole("heading", { name: "Your showrooms" })).toBeVisible();
}

export type UploadFile = string | { name: string; mimeType: string; buffer: Buffer };

/** Uploads files to a new showroom and waits for the review screen. Returns the project id. */
export async function createShowroom(page: Page, files: UploadFile[]): Promise<string> {
  await page.getByRole("link", { name: "Create New Showroom" }).click();
  const paths = files.filter((file) => typeof file === "string");
  const contents = files.filter((file) => typeof file !== "string");
  if (paths.length > 0) await page.getByLabel("Property files").setInputFiles(paths);
  if (contents.length > 0) await page.getByLabel("Property files").setInputFiles(contents);
  for (const file of files) {
    const name = typeof file === "string" ? path.basename(file) : file.name;
    await expect(page.getByRole("button", { name: `Remove ${name}` })).toBeVisible({ timeout: 20_000 });
  }
  await page.getByRole("button", { name: "Generate showroom" }).click();
  // The server builds one showroom at a time, so this one may wait behind those of other tests.
  await expect(page.getByRole("heading", { name: "Review your showroom" })).toBeVisible({ timeout: 180_000 });
  return new URL(page.url()).pathname.split("/")[2]!;
}

/**
 * Points inside a clickable region, in page coordinates, where the region itself is on top.
 * Waits for the camera to settle first. `reachable` is the share of the visible region not
 * covered by anything else. Points nearest the middle come first.
 */
export async function regionPoints(scope: Page | Locator, id: string) {
  const region = scope.locator(`polygon[data-hotspot="${id}"]`);
  await expect(region).toHaveCount(1);
  // Counted in frames, because on a slow machine the camera may not have started to move yet.
  await expect
    .poll(() =>
      region.evaluate(async (node) => {
        const place = () => JSON.stringify(node.getBoundingClientRect());
        const before = place();
        for (let frame = 0; frame < 10; frame += 1) await new Promise(requestAnimationFrame);
        return node.isConnected && place() === before;
      }),
    )
    .toBe(true);
  return region.evaluate((node: SVGPolygonElement) => {
    const matrix = node.getScreenCTM()!;
    const { x, y, width, height } = node.getBBox();
    const points: Array<{ x: number; y: number }> = [];
    let inside = 0;
    for (let row = 1; row < 16; row += 1) {
      for (let column = 1; column < 24; column += 1) {
        const local = new DOMPoint(x + (width * column) / 24, y + (height * row) / 16);
        if (!node.isPointInFill(local)) continue;
        const point = local.matrixTransform(matrix);
        const top = document.elementFromPoint(point.x, point.y);
        if (!top) continue;
        inside += 1;
        if (top === node) points.push({ x: point.x, y: point.y });
      }
    }
    const middle = new DOMPoint(x + width / 2, y + height / 2).matrixTransform(matrix);
    const away = (point: { x: number; y: number }) => Math.hypot(point.x - middle.x, point.y - middle.y);
    points.sort((a, b) => away(a) - away(b));
    return { points, reachable: inside ? points.length / inside : 0 };
  });
}

/** Presses a real point inside a region with a finger where the device has one, or the mouse. */
export async function pressRegion(page: Page, id: string, scope: Page | Locator = page) {
  let points: Array<{ x: number; y: number }> = [];
  await expect
    .poll(async () => (points = (await regionPoints(scope, id)).points).length, { message: `${id} can be pressed` })
    .toBeGreaterThan(0);
  const { x, y } = points[0]!;
  if (test.info().project.use.hasTouch) {
    await page.touchscreen.tap(x, y);
  } else {
    await page.mouse.click(x, y);
  }
}
