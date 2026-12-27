import { expect, test } from "@playwright/test";
import path from "node:path";

test("customer can create a showroom, upload a file, and keep it after refresh", async ({ page }) => {
  await page.goto("/projects");
  await page.getByRole("button", { name: /Harbour Atelier/ }).click();
  await expect(page.getByRole("heading", { name: "Your developments" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Create New Showroom" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Aurelis Residences" })).toBeVisible();

  await page.getByRole("link", { name: "Create New Showroom" }).click();
  await page.getByLabel("Development name").fill("Quay House");
  await page.getByLabel("Location").fill("North harbour");
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(page.getByRole("heading", { name: "Quay House" })).toBeVisible();

  const exterior = path.join(process.cwd(), "public/demo/aurelis/exterior-hero.jpg");
  await page.locator('input[type="file"]').setInputFiles(exterior);
  await expect(page.getByText("saved", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Open original" })).toBeVisible();
  await expect(page.locator("span").filter({ hasText: "exterior-hero.jpg" })).toBeVisible();

  await page.reload();
  await expect(page.getByRole("heading", { name: "Quay House" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Open original" })).toBeVisible();
  await expect(page.locator("span").filter({ hasText: "exterior-hero.jpg" })).toBeVisible();

  await page.getByRole("link", { name: "Preview" }).click();
  await expect(page.getByRole("heading", { name: "Quay House" })).toBeVisible();
  await expect(page.getByText("does not yet have a complete showroom configuration")).toBeVisible();

  await page.goto("/projects");
  const card = page.getByRole("article").filter({ hasText: "Quay House" }).first();
  await expect(card).toBeVisible();
  await expect(card.locator("img")).toHaveAttribute("src", /\/api\/assets\//);
  await card.getByRole("button", { name: "Publish" }).click();
  await expect(page.getByText("cannot be published yet")).toBeVisible();
});

test("another workspace cannot open a private project", async ({ page, request }) => {
  await page.goto("/projects");
  await page.getByRole("button", { name: /Harbour Atelier/ }).click();
  await expect(page.getByRole("heading", { name: "Your developments" })).toBeVisible();

  const created = await page.request.post("/api/projects", {
    data: { name: "Private Harbour Draft", locationLabel: "Hidden quay" },
  });
  expect(created.ok()).toBeTruthy();
  const payload = (await created.json()) as { project: { id: string } };

  await page.getByRole("button", { name: "Switch workspace" }).click();
  await page.getByRole("button", { name: /Northline Studio/ }).click();
  await expect(page.getByRole("heading", { name: "Your developments" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Private Harbour Draft" })).toHaveCount(0);

  const foreign = await page.request.get(`/api/projects/${payload.project.id}`);
  expect(foreign.status()).toBe(404);

  const anonymous = await request.get(`/api/projects/${payload.project.id}`);
  expect(anonymous.status()).toBe(401);
});
