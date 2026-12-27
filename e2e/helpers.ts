import path from "node:path";
import { expect, type Page } from "@playwright/test";

export function brochure(name: string): string {
  return path.join(process.cwd(), "fixtures/brochures", `${name}.pdf`);
}

export async function openWorkspace(page: Page, name: string) {
  await page.goto("/projects");
  await page.getByRole("button", { name: new RegExp(name) }).click();
  await expect(page.getByRole("heading", { name: "Your showrooms" })).toBeVisible();
}

/** Uploads files to a new showroom and waits for the review screen. Returns the project id. */
export async function createShowroom(page: Page, files: string[]): Promise<string> {
  await page.getByRole("link", { name: "Create New Showroom" }).click();
  await page.getByLabel("Property files").setInputFiles(files);
  for (const file of files) {
    await expect(page.getByRole("button", { name: `Remove ${path.basename(file)}` })).toBeVisible({ timeout: 20_000 });
  }
  await page.getByRole("button", { name: "Generate showroom" }).click();
  await expect(page.getByRole("heading", { name: "Review your showroom" })).toBeVisible({ timeout: 60_000 });
  return new URL(page.url()).pathname.split("/")[2]!;
}
