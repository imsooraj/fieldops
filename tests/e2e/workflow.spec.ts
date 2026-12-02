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

    await page.getByLabel("Search technicians by name, email or skill").fill("SimpliField Tech");
    await page.getByRole("button", { name: "Select SimpliField Technician" }).click();
    await expect(page.getByRole("button", { name: "Assign work order" })).toBeEnabled();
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

    await page.getByRole("button", { name: "View PDF" }).click();
    const preview = page.getByRole("dialog", { name: "Service report preview" });
    await expect(preview.getByRole("button", { name: "Download PDF" })).toBeVisible();
    // Headless browsers may have no PDF viewer; either way the page does not change.
    await expect(preview.locator("iframe, .ui-state")).toBeVisible();
    await preview.getByRole("button", { name: "Close", exact: true }).last().click();
    await expect(preview).toBeHidden();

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

test("dispatcher assigns from the job without selecting it again", async ({ page }) => {
  await signIn(page, "dispatcher");
  await page.goto("/app/work-orders");
  await page.getByRole("link", { name: "Fire panel quarterly test" }).click();
  await expect(page.getByRole("heading", { name: "Fire panel quarterly test" })).toBeVisible();
  const jobUrl = page.url();

  await page.getByRole("button", { name: "Assign technician" }).click();
  const dialog = page.getByRole("dialog", { name: "Assign technician" });
  await expect(dialog.getByText("Fire panel quarterly test")).toBeVisible();
  // The booked time is carried over.
  await expect(dialog.getByLabel("Visit starts")).not.toHaveValue("");
  await expect(dialog.getByLabel("Visit ends")).not.toHaveValue("");

  await dialog.getByRole("radio", { disabled: false }).first().check();
  await dialog.getByRole("button", { name: /^Assign / }).click();

  await expect(dialog).toBeHidden();
  await expect(page.getByText("assigned", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Assign technician" })).toBeHidden();
  expect(page.url()).toBe(jobUrl);
});

test("dispatcher corrects a wrong assignment from the job", async ({ page }) => {
  await signIn(page, "dispatcher");
  await page.goto("/app/work-orders");
  // Assigned by the previous test and not yet accepted.
  await page.getByRole("link", { name: "Fire panel quarterly test" }).click();

  await page.getByRole("button", { name: "Reassign / reschedule" }).click();
  const dialog = page.getByRole("dialog", { name: "Reassign / reschedule" });
  await expect(dialog.getByText("Currently assigned")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Save changes" }).or(dialog.getByRole("button", { name: "Save new time" }))).toBeDisabled();

  await dialog.getByRole("radio", { checked: false, disabled: false }).first().check();
  await dialog.getByRole("button", { name: /^Reassign to / }).click();
  await expect(dialog).toBeHidden();

  await page.getByRole("button", { name: "Remove technician" }).click();
  const confirm = page.getByRole("dialog", { name: "Remove technician" });
  await confirm.getByRole("button", { name: "Remove technician" }).click();
  await expect(confirm).toBeHidden();

  await expect(page.getByText("created", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Assign technician" })).toBeVisible();
});

test("an administrator is not offered the technician's steps", async ({ page }) => {
  await signIn(page, "admin");
  await page.goto("/app/work-orders");
  await page.getByRole("link", { name: "Marine Drive AC annual service" }).click();
  await expect(page.getByRole("button", { name: "Reassign / reschedule" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Accept job" })).toHaveCount(0);
});

test("route plan shows Google Maps beside the ordered stops", async ({ page }) => {
  // Nothing is sent to Google from tests.
  await page.route(/google\.com|googleapis\.com/, (route) => route.fulfill({ body: "map" }));
  await signIn(page, "priya.nair");
  await page.goto("/app/schedule");
  const route = page.getByRole("region", { name: "Route plan" });

  // Priya has a visit today in the seeded data.
  await expect(route.getByText("Straight-line estimate", { exact: true })).toBeVisible();
  await expect(route.getByText("do not follow roads or account for traffic")).toBeVisible();
  const map = route.locator("iframe.route-map");
  await expect(map).toHaveAttribute("src", /maps\.google\.com\/maps\?saddr=/);
  await expect(route.getByText("not the length of this path")).toBeVisible();

  // Choosing a stop shows it on the map; choosing it again restores the route.
  const stop = route.getByRole("button", { name: /Stop 1:/ });
  await stop.click();
  await expect(map).toHaveAttribute("src", /maps\?q=/);
  await stop.click();
  await expect(map).toHaveAttribute("src", /saddr=/);
});

test("an expired warranty is marked on the asset page too", async ({ page }) => {
  await signIn(page, "admin");
  await page.goto("/app/assets");
  await page.getByLabel("Warranty").selectOption("expired");
  await page.getByRole("link", { name: "Rooftop AC Unit" }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Rooftop AC Unit" })).toBeVisible();
  await expect(page.getByText("expired", { exact: true })).toBeVisible();
});
