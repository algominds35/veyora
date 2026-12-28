import { expect, test } from "@playwright/test";
import { brochure, createShowroom, openWorkspace, pressRegion } from "./helpers";

test("a brochure becomes a showroom whose buyers can explore and write to the developer", async ({ page, browser }) => {
  test.setTimeout(300_000);
  await openWorkspace(page, "Northline Studio");
  const id = await createShowroom(page, [brochure("solenne-alpine")]);

  await page.getByRole("button", { name: "Continue to publish" }).click();
  await page.getByRole("button", { name: "Publish showroom" }).click();
  await expect(page.getByRole("heading", { name: "Solenne Alpine Residences is live" })).toBeVisible();
  const href = await page.getByRole("link", { name: "Open", exact: true }).getAttribute("href");

  const { viewport, hasTouch, isMobile, userAgent, deviceScaleFactor } = test.info().project.use;
  const buyer = await browser.newContext({ viewport, hasTouch, isMobile, userAgent, deviceScaleFactor });
  const visit = await buyer.newPage();
  visit.setDefaultTimeout(30_000);
  const failures: string[] = [];
  visit.on("pageerror", (error) => failures.push(error.message));
  visit.on("response", (response) => {
    if (response.status() >= 400) failures.push(`${response.status()} ${response.url()}`);
  });
  const heading = (name: string) => visit.getByRole("heading", { name, exact: true });

  await visit.goto(new URL(href!).pathname);
  await expect(visit.getByText(/Fictional development for software testing/).first()).toBeVisible();
  await visit.getByRole("button", { name: "Explore residences" }).click();
  await visit.getByRole("button", { name: /^Floor 4/ }).last().click();
  await visit.getByRole("button", { name: /Residence L41/ }).last().click();
  await expect(heading("Residence L41")).toBeVisible();

  // Nobody marked these rooms: the outlines were found on the drawing in the brochure.
  const rooms = visit.locator("polygon[data-hotspot*='-plan-1-hotspot-']");
  await expect(rooms).toHaveCount(9);
  await pressRegion(visit, (await rooms.first().getAttribute("data-hotspot"))!);
  await expect(visit.getByRole("button", { name: "Floor plan" })).toBeVisible();

  await visit.getByRole("button", { name: "Book viewing" }).last().click();
  const form = visit.getByRole("dialog", { name: "Book a viewing" });
  await form.getByLabel("Name").fill("Test Buyer");
  await form.getByLabel("Email").fill("buyer@example.com");
  await form.getByLabel("Preferred date").fill("2030-05-14");
  await form.getByRole("button", { name: "Request a viewing" }).click();
  await expect(form.getByText("Your request has been sent.")).toBeVisible();
  expect(failures).toEqual([]);
  await buyer.close();

  await page.goto("/projects");
  await page.locator(`a[href="/projects/${id}/enquiries"]`).click();
  await expect(page.getByRole("heading", { name: "Test Buyer" })).toBeVisible();
  await expect(page.getByText("Viewing request, Residence L41")).toBeVisible();
  await expect(page.getByText("Would like to visit on 14 May 2030")).toBeVisible();
});

test("only a published showroom of a real development takes enquiries", async ({ request }) => {
  const send = (slug: string, data: object) => request.post(`/api/showrooms/${slug}/enquiries`, { data });
  const enquiry = { intent: "enquiry", name: "Test Buyer", email: "buyer@example.com" };
  expect((await send("no-such-showroom", enquiry)).status()).toBe(404);
  expect((await send("aurelis-residences", enquiry)).status()).toBe(404);
  expect((await send("aurelis-residences", { ...enquiry, email: "nobody" })).status()).toBe(400);
});
