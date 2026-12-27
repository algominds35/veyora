import path from "node:path";
import { expect, test } from "@playwright/test";
import { openWorkspace } from "./helpers";

test("uploads survive a refresh and unusable files are explained", async ({ page }) => {
  await openWorkspace(page, "Harbour Atelier");
  await page.getByRole("link", { name: "Create New Showroom" }).click();
  const generate = page.getByRole("button", { name: "Generate showroom" });
  await expect(generate).toBeDisabled();

  const input = page.getByLabel("Property files");
  await input.setInputFiles(path.join(process.cwd(), "public/demo/aurelis/exterior-hero.jpg"));
  await input.setInputFiles([
    { name: "notes.docx", mimeType: "application/octet-stream", buffer: Buffer.from("notes") },
    { name: "renamed.pdf", mimeType: "application/pdf", buffer: Buffer.from("not a pdf") },
  ]);
  await expect(page.getByRole("button", { name: "Remove exterior-hero.jpg" })).toBeVisible();
  await expect(page.getByText("This file type cannot be used")).toBeVisible();
  await expect(page.getByText("The file is not a valid PDF.")).toBeVisible();
  await expect(generate).toBeEnabled();

  await expect(page).toHaveURL(/\/projects\/dev-/);
  await page.reload();
  await expect(page.getByRole("button", { name: "Remove exterior-hero.jpg" })).toBeVisible();

  await page.getByRole("button", { name: "Remove exterior-hero.jpg" }).click();
  await expect(page.getByRole("button", { name: "Remove exterior-hero.jpg" })).toHaveCount(0);
  await expect(generate).toBeDisabled();
});

test("another workspace cannot open, edit, publish or delete a private project", async ({ page, request }) => {
  await openWorkspace(page, "Harbour Atelier");
  const created = await page.request.post("/api/projects", { data: { name: "Private Harbour Draft" } });
  expect(created.status()).toBe(201);
  const { workspace } = (await created.json()) as { workspace: { project: { id: string } } };
  const url = `/api/projects/${workspace.project.id}`;

  await page.goto("/projects");
  await page.getByRole("button", { name: "Switch workspace" }).click();
  await expect(page.getByRole("heading", { name: "Choose a workspace" })).toBeVisible();
  await openWorkspace(page, "Northline Studio");
  await expect(page.getByRole("heading", { name: "Private Harbour Draft" })).toHaveCount(0);

  const attempts = [
    page.request.get(url),
    page.request.delete(url),
    page.request.post(`${url}/generate`),
    page.request.post(`${url}/publish`, { data: {} }),
    page.request.delete(`${url}/publish`),
    page.request.post(`${url}/corrections`, { data: { type: "set_template", templateId: "modern" } }),
  ];
  for (const attempt of attempts) {
    expect((await attempt).status()).toBe(404);
  }
  expect((await request.get(url)).status()).toBe(401);
});
