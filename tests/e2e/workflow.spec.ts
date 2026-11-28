import { expect, test, type Page } from "@playwright/test";

import { E2E_PASSWORD } from "./environment";

const SHOTS = "docs/screenshots";
const TITLE = "E2E air conditioner maintenance";
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64"
);

async function signIn(page: Page, account: string) {
  await page.goto("/login");
  await page.getByLabel("Work email").fill(`${account}@fieldops.local`);
  await page.getByLabel("Password", { exact: true }).fill(E2E_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/app\//);
}

let workOrderUrl = "";

test.describe.serial("dispatcher to supervisor journey", () => {
  test("dispatcher creates a job and assigns a technician", async ({ page }) => {
    await signIn(page, "dispatcher");
    await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
    await expect(page.getByText("Upcoming visits")).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/dashboard.png`, fullPage: true });

    await page.goto("/app/work-orders");
    await expect(page.getByRole("table")).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/work-orders.png`, fullPage: true });

    await page.getByRole("link", { name: "New work order" }).click();
    await page.getByLabel("Site").selectOption({ label: "Lakeside Hotels — Lakeside Marine Drive" });
    await page.getByLabel("Title").fill(TITLE);
    await page.getByLabel("Priority").selectOption("HIGH");
    await page.getByRole("button", { name: "Create work order" }).click();
    await expect(page.getByRole("heading", { name: TITLE })).toBeVisible();
    workOrderUrl = new URL(page.url()).pathname;

    // Assign through the dispatch board.
    await page.goto("/app/dispatch");
    await page.getByRole("button", { name: new RegExp(TITLE) }).click();

    const start = new Date(Date.now() + 20 * 86_400_000);
    start.setHours(10, 0, 0, 0);
    const local = (date: Date) =>
      new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
    await page.getByLabel("Scheduled start").fill(local(start));
    await page.getByLabel("Scheduled end").fill(local(new Date(start.getTime() + 3_600_000)));

    const technician = page.locator("#dispatch-technician");
    await expect(technician).toBeEnabled();
    const option = technician.locator("option", { hasText: "FieldOps Technician — Available" });
    await technician.selectOption((await option.getAttribute("value"))!);
    await page.screenshot({ path: `${SHOTS}/dispatch.png`, fullPage: true });

    const assigned = page.waitForResponse((r) => r.url().endsWith("/assignments"));
    await page.getByRole("button", { name: "Assign work order" }).click();
    expect((await assigned).status()).toBe(201);
  });

  test("technician executes the job on a phone-sized screen", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await signIn(page, "technician");
    await page.goto(workOrderUrl);

    await page.getByRole("button", { name: "Accept job" }).click();
    await page.getByRole("button", { name: "Start work" }).click();

    await page.getByLabel("Checklist template").selectOption({ label: "HVAC preventive maintenance" });
    await page.getByRole("button", { name: "Start inspection" }).click();

    await page.getByRole("button", { name: "Yes", exact: true }).click();
    await page.getByRole("button", { name: "Pass", exact: true }).click();
    const temperature = page.getByRole("spinbutton", { name: /Supply air temperature/ });
    await temperature.fill("14");
    await temperature.blur();
    const filter = page.getByRole("textbox", { name: "Filter condition and action taken", exact: true });
    await filter.fill("Replaced the filter.");
    await filter.blur();
    await expect(page.getByText("Synced").first()).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/checklist-mobile.png`, fullPage: true });
    await page.getByRole("button", { name: "Submit inspection" }).click();
    await expect(page.getByText("Inspection submitted")).toBeVisible();

    await page
      .getByLabel("Choose photos or documents")
      .setInputFiles({ name: "unit.png", mimeType: "image/png", buffer: PNG });
    await page.getByRole("button", { name: "Upload Evidence" }).click();
    await expect(page.getByRole("img", { name: "unit.png" }).last()).toBeVisible();

    await page.getByRole("button", { name: "Complete job" }).click();
    await page.getByLabel("Work summary *").fill("Serviced the unit and verified cooling.");
    await page.getByLabel("Diagnosis").fill("Blocked filter.");

    const signature = page.getByLabel("Customer signature area");
    await signature.scrollIntoViewIfNeeded();
    const box = (await signature.boundingBox())!;
    await page.mouse.move(box.x + 20, box.y + 60);
    await page.mouse.down();
    await page.mouse.move(box.x + 180, box.y + 40, { steps: 8 });
    await page.mouse.up();
    await page.getByLabel("Signer name (customer representative)").fill("Meera Thomas");
    await page.getByRole("button", { name: "Submit report" }).click();
    await expect(page.getByRole("heading", { name: /Version 1/ })).toBeVisible();

    // The page must not scroll sideways on a phone.
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(overflow).toBeLessThanOrEqual(1);

    // Failure scenario: a technician cannot reach administration.
    await page.goto("/app/admin/users");
    await expect(page.getByRole("heading", { name: "Access denied" })).toBeVisible();
  });

  test("manager reviews, approves and closes the job", async ({ page }) => {
    await signIn(page, "manager");
    await page.goto("/app/reviews");
    await expect(page.getByRole("link", { name: TITLE })).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/review-queue.png`, fullPage: true });
    await page.getByRole("link", { name: TITLE }).click();

    await page.getByRole("button", { name: "Approve report" }).click();
    await page.getByRole("button", { name: "Close work order" }).click();

    await expect(page.getByText("Work order closed")).toBeVisible();
    // State survives a reload.
    await page.reload();
    await expect(page.getByText("closed", { exact: true }).first()).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/review.png`, fullPage: true });
  });
});

test("every screen loads without errors for an administrator", async ({ page }) => {
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(`${page.url()}: ${error.message}`));
  page.on("response", (response) => {
    if (response.url().includes("/api/v1/") && response.status() >= 400) {
      problems.push(`${response.status()} ${response.url()}`);
    }
  });

  await signIn(page, "admin");

  for (const path of [
    "dashboard", "work-orders", "work-orders/new", "dispatch", "schedule", "reviews",
    "customers", "sites", "assets", "maintenance", "inspections", "inventory",
    "analytics", "admin/users", "admin/settings", "notifications", "profile",
  ]) {
    await page.goto(`/app/${path}`);
    await expect(page.getByRole("heading", { level: 1 }), path).toBeVisible();
    await page.waitForLoadState("domcontentloaded");
    await expect(page.getByText("Loading…"), path).toHaveCount(0);
  }

  await page.goto("/app/analytics");
  await expect(page.getByText("Work orders by status").first()).toBeAttached();
  await page.screenshot({ path: `${SHOTS}/analytics.png`, fullPage: true });

  // Detail pages reached through the lists.
  for (const [list, name] of [
    ["customers", "Lakeside Hotels"],
    ["sites", "Greenfield Main Block"],
    ["assets", "Rooftop AC Unit"],
  ]) {
    await page.goto(`/app/${list}`);
    await page.getByRole("link", { name: name! }).first().click();
    await expect(page.getByRole("heading", { level: 1, name: name! })).toBeVisible();
  }

  expect(problems).toEqual([]);
});

test("customer portal shows only the customer's own service", async ({ page }) => {
  await signIn(page, "customer");
  await expect(page).toHaveURL(/\/app\/portal/);
  await expect(page.getByRole("heading", { name: "Your service" })).toBeVisible();
  await expect(page.getByText("Lakeside Marine Drive").first()).toBeVisible();
  await expect(page.getByText("Greenfield")).toHaveCount(0);
  await page.screenshot({ path: `${SHOTS}/portal.png`, fullPage: true });
});

test("an action taken offline is queued and synced on reconnect", async ({ page, context }) => {
  await signIn(page, "priya.nair");
  await page.goto("/app/work-orders");
  await page.getByRole("link", { name: "Tower B fan coil service" }).click();
  await expect(page.getByRole("button", { name: "Accept job" })).toBeVisible();

  await context.setOffline(true);
  await page.getByRole("button", { name: "Accept job" }).click();
  await expect(page.getByText("1 pending sync")).toBeVisible();

  await context.setOffline(false);
  await expect(page.getByText("1 offline change synced")).toBeVisible();
  await expect(page.getByRole("button", { name: "Start work" })).toBeVisible();
});
