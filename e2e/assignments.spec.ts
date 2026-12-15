// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Secret assignments in a real browser (OpenAgenticFramework#671 slice 1c), against `FakeApi` through
 * the development harness (`?assignments`): who may use a secret on its page, Add and Remove, what a
 * workflow and an agent may use on theirs, a secret added with an API key, and axe on each in both
 * themes.
 *
 * **Why the fake.** A real install is not a test target, and a stack would only add a vault and a
 * broker this screen never reaches: the screens read assignments and send two writes, and no secret
 * value is in either. `FakeApi` holds oaf-api's rules for them (`src/api/fake.assignments.test.ts`);
 * oaf-api#710 holds the service to the kernel's suite.
 */
import { expect, test, type Page } from "@playwright/test";
import { axe, inTheme, openSection, settled } from "./helpers";

const HARNESS = "/ds-gallery.html";

async function visit(page: Page, at: string, query = "", theme: "light" | "dark" = "light") {
  await page.goto(`${HARNESS}?screens&assignments&theme=${theme}&at=${encodeURIComponent(at)}${query}`);
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
}

async function ids(page: Page): Promise<Record<string, string>> {
  return page.evaluate(() => (window as unknown as { __oafAssignmentIds(): Record<string, string> }).__oafAssignmentIds());
}

async function assignments(page: Page): Promise<Record<string, string[]>> {
  return page.evaluate(() => (window as unknown as { __oafAssignments(): Record<string, string[]> }).__oafAssignments());
}

/** Moves inside the page, as a link does: the fake and what it holds stay. */
async function go(page: Page, path: string) {
  await page.evaluate((to) => {
    window.history.pushState(null, "", to);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, path);
}

/** A connection's own page (oaf-ui#103), once its heading is on screen. */
async function connectionPage(page: Page, name: string) {
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  return page.locator("[data-page]");
}

async function openWeather(page: Page) {
  await page.getByRole("link", { name: "Settings for Weather API" }).click();
  return connectionPage(page, "Weather API");
}

test("the creator lets an agent use a key and stops a workflow using it", async ({ page }) => {
  await visit(page, "/connections/services");
  const known = await ids(page);
  const dialog = await openWeather(page);
  const block = dialog.getByRole("region", { name: "Who may use this" });
  await expect(block.getByRole("list", { name: "Agents and workflows that may use it" }).getByRole("listitem")).toHaveText([/Workflow · Morning report/]);

  await block.getByRole("combobox", { name: "Agent or workflow" }).click();
  await page.getByRole("option", { name: "Agent: Forecaster" }).click();
  await block.getByRole("button", { name: "Let it use this secret" }).click();
  await expect(block.getByRole("status")).toHaveText("Forecaster may now use Weather API.");
  await expect(block.getByRole("listitem")).toHaveCount(2);

  await block.getByRole("button", { name: "Remove Morning report" }).click();
  await expect(block.getByRole("status")).toHaveText("Morning report can no longer use Weather API, from its next call.");
  await expect(block.getByRole("listitem")).toHaveText([/Agent · Forecaster/]);
  expect((await assignments(page))["Weather API"]).toEqual([`agent:${known.Forecaster}`]);
});

test("a person who may read and not edit the agent is told so and nothing changes", async ({ page }) => {
  await visit(page, "/connections/services", "&readonly_agent");
  const dialog = await openWeather(page);
  const block = dialog.getByRole("region", { name: "Who may use this" });
  await block.getByRole("combobox", { name: "Agent or workflow" }).click();
  await page.getByRole("option", { name: "Agent: Forecaster" }).click();
  await block.getByRole("button", { name: "Let it use this secret" }).click();
  await expect(block.getByRole("alert")).toContainText("Only the secret's creator or a workspace admin, who may also edit that agent or workflow, can choose who may use it.");
  expect((await assignments(page))["Weather API"]).toHaveLength(1);
});

/** A workflow's connections are in Edit › Settings on its page (oaf-ui#114). */
async function workflowConnections(page: Page) {
  await page.getByRole("tab", { name: "Edit" }).click();
  await page.getByTestId("edit-root").getByRole("button", { name: /^Settings/ }).click();
  return page.getByRole("region", { name: "Secrets and connections it may use" });
}

test("a workflow's page says which secret it may use and links to it", async ({ page }) => {
  await visit(page, "/workflows");
  const known = await ids(page);
  await go(page, `/workflows/${known["Weekly digest"]}`);
  const section = await workflowConnections(page);
  await expect(section.getByRole("listitem")).toHaveText([/Weather API.*Not allowed/]);
  await section.getByRole("link", { name: "Open Weather API" }).click();
  await expect.poll(() => new URL(page.url()).pathname).toBe(`/connections/services/${known["Weather API"]}`);
  const secret = await connectionPage(page, "Weather API");
  await expect(secret.getByRole("region", { name: "Who may use this" })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // The secret's page leads back to the list's own address.
  await secret.getByRole("link", { name: "All connections" }).click();
  await expect.poll(() => new URL(page.url()).pathname).toBe("/connections/services");

  await go(page, `/workflows/${known["Morning report"]}`);
  await expect((await workflowConnections(page)).getByRole("listitem")).toHaveText([/Weather API.*Allowed/]);
});

test("an agent's page lists the secret once it may use it", async ({ page }) => {
  await visit(page, "/connections/services");
  const known = await ids(page);
  await go(page, `/agents/${known.Forecaster}`);
  await openSection(page, "AI & Tools");
  const section = page.getByRole("region", { name: "Secrets and connections it may use" });
  await expect(section.getByText("This agent uses no secret or connection that you can see.")).toBeVisible();
  await go(page, "/connections/services");
  const block = (await openWeather(page)).getByRole("region", { name: "Who may use this" });
  await block.getByRole("combobox", { name: "Agent or workflow" }).click();
  await page.getByRole("option", { name: "Agent: Forecaster" }).click();
  await block.getByRole("button", { name: "Let it use this secret" }).click();
  await expect(block.getByRole("status")).toHaveText("Forecaster may now use Weather API.");
  await go(page, `/agents/${known.Forecaster}`);
  await openSection(page, "AI & Tools");
  await expect(page.getByRole("region", { name: "Secrets and connections it may use" }).getByRole("listitem")).toHaveText([/Weather API.*Allowed/]);
});

test("a secret added with an API key says only an admin may change who uses it", async ({ page }) => {
  await visit(page, "/connections/services", "&role=builder");
  const known = await ids(page);
  await go(page, `/connections/services/${known["Partner key"]}`);
  const block = (await connectionPage(page, "Partner key")).getByRole("region", { name: "Who may use this" });
  await expect(block.getByText("This secret was added with an API key, so only a workspace admin can choose who may use it.")).toBeVisible();
  await expect(block.getByRole("combobox")).toHaveCount(0);

  await visit(page, "/connections/services", "&role=admin");
  await go(page, `/connections/services/${known["Partner key"]}`);
  const asAdmin = (await connectionPage(page, "Partner key")).getByRole("region", { name: "Who may use this" });
  await asAdmin.getByRole("combobox", { name: "Agent or workflow" }).click();
  await page.getByRole("option", { name: "Agent: Forecaster" }).click();
  await asAdmin.getByRole("button", { name: "Let it use this secret" }).click();
  await expect(asAdmin.getByRole("listitem")).toHaveText([/Agent · Forecaster/]);
});

test("an old key says any agent or workflow may use it", async ({ page }) => {
  await visit(page, "/connections/services");
  await page.getByRole("link", { name: "Settings for Old key" }).click();
  const block = (await connectionPage(page, "Old key")).getByRole("region", { name: "Who may use this" });
  await expect(block).toContainText("Any agent or workflow that you let use this connection may use it.");
  const requests = await page.evaluate(() => (window as unknown as { __oafRequests(): string[] }).__oafRequests());
  // The recorder saw the page read the connection, so its silence about assignments is a reading.
  expect(requests.filter((r) => /^GET \/v1\/connections\/conn_/.test(r)).length).toBeGreaterThan(0);
  expect(requests.filter((r) => r.includes("/assignments"))).toEqual([]);
});

for (const theme of ["light", "dark"] as const) {
  test(`axe: the secret's page and the workflow's list (${theme})`, async ({ page }) => {
    await visit(page, "/connections/services", "", theme);
    await inTheme(page, theme);
    const known = await ids(page);
    await openWeather(page);
    await settled(page);
    expect(await axe(page)).toEqual([]);
    await go(page, `/workflows/${known["Weekly digest"]}`);
    await expect((await workflowConnections(page)).getByRole("listitem")).toHaveCount(1);
    await settled(page);
    expect(await axe(page)).toEqual([]);
  });
}
