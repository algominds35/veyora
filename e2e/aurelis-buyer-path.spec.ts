import { expect, test } from "@playwright/test";

test("buyer can walk the Aurelis demonstration path", async ({ page }) => {
  await page.goto("/showroom/aurelis-residences");
  await expect(page.getByRole("heading", { name: "Aurelis Residences" })).toBeVisible();
  await expect(page.getByText("Fictional demonstration. Invented specifications.")).toBeVisible();
  await expect(page.getByText("waterfront residential tower")).toBeVisible();
  if (test.info().project.name === "desktop") {
    await expect(page.getByRole("button", { name: "Explore floors" })).toBeVisible();
  }

  await page.getByRole("button", { name: "Explore residences" }).click();
  await expect(page.getByRole("heading", { name: "Choose a floor" })).toBeVisible();
  await expect(page.getByText("Floor plates on this facade are flagged for review")).toBeVisible();
  await expect(page.getByRole("button", { name: "Level 10 2 residences" })).toBeVisible();
  await expect(page.locator("polygon")).toHaveCount(0);

  await page.getByRole("button", { name: "Level 12 2 residences" }).click();
  await expect(page.getByRole("heading", { name: "Level 12" })).toBeVisible();

  await page.getByRole("button", { name: /12A/ }).click();
  await expect(page.getByRole("heading", { name: "Residence 12A" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Living room" }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Kitchen" }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Primary bedroom" }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Terrace" }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Terrace" }).last()).toBeVisible();
  await expect(page.getByRole("button", { name: "Book viewing" }).last()).toBeVisible();

  await page.getByRole("button", { name: "Living room" }).first().click();
  await expect(page.getByRole("heading", { name: "Living room" })).toBeVisible();

  await page.getByRole("button", { name: "Book viewing" }).last().click();
  await expect(page.getByRole("heading", { name: "Book a viewing" })).toBeVisible();
  await page.getByLabel("Name").fill("Demo Buyer");
  await page.getByLabel("Email").fill("buyer@example.com");
  await page.getByRole("button", { name: "Request viewing" }).click();
  await expect(page.getByText("The viewing request was not saved")).toBeVisible();
});
