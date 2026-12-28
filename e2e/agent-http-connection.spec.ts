// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * An agent's HTTP connection, chosen on its AI & Tools tab (OpenAgenticFramework#754), in a real
 * browser against `FakeApi` through the development harness (`?assignments`).
 *
 * Measured on a real install, 3 Dec 2026: a restricted secret assigned to an agent showed
 * "Allowed" on the agent's page, but nothing could name it as the connection the agent's `http.get`
 * goes through, so the agent's draft kept `connections: []` and its test failed
 * `broker.destination_not_bound`. This drives the control the way a person does: the restricted
 * secret is not offered until it is assigned, then it is chosen, saved, and the stored draft binds it.
 *
 * The harness plants "Old key" (an HTTP key of an earlier release, unrestricted), "Weather API"
 * (restricted, this person's own, not assigned to the agent) and "Partner key" (restricted, assigned
 * to nothing), and "Credits reporter", a draft agent with no connection.
 */
import { expect, test, type Page } from "./fixtures";
import { axe, inTheme, settled } from "./helpers";

const HARNESS = "/ds-gallery.html";

async function visit(page: Page, at: string, query = "", theme: "light" | "dark" = "light") {
  await page.goto(`${HARNESS}?screens&assignments&theme=${theme}&at=${encodeURIComponent(at)}${query}`);
  await expect(page.getByRole("navigation", { name: /^(Main|Principal)$/ })).toBeVisible();
}

async function ids(page: Page): Promise<Record<string, string>> {
  return page.evaluate(() => (window as unknown as { __oafAssignmentIds(): Record<string, string> }).__oafAssignmentIds());
}

async function bound(page: Page): Promise<string[]> {
  return page.evaluate(() => (window as unknown as { __oafAgentConnections(name: string): string[] }).__oafAgentConnections("Credits reporter"));
}

async function go(page: Page, path: string) {
  await page.evaluate((to) => {
    window.history.pushState(null, "", to);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, path);
}

async function editAiAndTools(page: Page, agentId: string, edit = "Edit") {
  await go(page, `/agents/${agentId}`);
  await expect(page.getByRole("heading", { level: 1, name: "Credits reporter" })).toBeVisible();
  // No Edit button (slice C3b): the Edit tab, whose first change takes the lock and is saved as typed.
  // Edit's sections are one list whose rows push the section in the panel (agent-detail-4).
  await page.getByRole("tab", { name: edit, exact: true }).click();
  await page.getByRole("button", { name: /^(AI & Tools|IA y herramientas)$/ }).click();
  await expect(page.locator('[data-section="ai_tools"]')).toBeVisible();
}

async function assignWeatherToCredits(page: Page) {
  await go(page, "/connections/services");
  await page.getByRole("link", { name: "Settings for Weather API" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Weather API" })).toBeVisible();
  const block = page.getByRole("region", { name: "Who may use this" });
  await block.getByRole("combobox", { name: "Agent or workflow" }).click();
  await page.getByRole("option", { name: "Agent: Credits reporter" }).click();
  await block.getByRole("button", { name: "Let it use this secret" }).click();
  await expect(block.getByRole("status")).toHaveText("Credits reporter may now use Weather API.");
}

test("a restricted secret is offered once assigned, chosen and saved as the agent's HTTP connection", async ({ page }) => {
  await visit(page, "/agents");
  const known = await ids(page);
  await editAiAndTools(page, known["Credits reporter"]);
  const section = page.getByRole("region", { name: "HTTP connection" });
  await expect(section.getByText("The connection this agent's HTTP tools (http.get and http.request) call a path through. The service's address and key stay in the connection; the agent never sees the key.")).toBeVisible();
  await expect(section.getByText("A restricted secret is offered here once it is assigned to this agent. Its creator or a workspace admin assigns it on its page: Connections → Services → its Settings → Who may use this.")).toBeVisible();

  // Before the assignment: the unrestricted key only.
  await section.getByRole("combobox", { name: "Connection" }).click();
  await expect(page.getByRole("option")).toHaveText(["No HTTP connection", "Old key"]);
  await page.keyboard.press("Escape");

  await assignWeatherToCredits(page);

  await editAiAndTools(page, known["Credits reporter"]);
  const again = page.getByRole("region", { name: "HTTP connection" });
  await again.getByRole("combobox", { name: "Connection" }).click();
  await expect(page.getByRole("option")).toHaveText(["No HTTP connection", "Weather API", "Old key"]);
  await page.getByRole("option", { name: "Weather API" }).click();
  await expect.poll(() => bound(page), { timeout: 10_000 }).toEqual(["Weather API"]);
  await expect(page.getByRole("region", { name: "Secrets and connections it may use" }).getByRole("listitem")).toHaveText([/Weather API.*Allowed/]);

  // "No HTTP connection" unbinds it.
  await again.getByRole("combobox", { name: "Connection" }).click();
  await page.getByRole("option", { name: "No HTTP connection" }).click();
  await expect.poll(() => bound(page), { timeout: 10_000 }).toEqual([]);
});

test("a secret assigned only elsewhere is never offered", async ({ page }) => {
  await visit(page, "/agents");
  const known = await ids(page);
  await editAiAndTools(page, known["Credits reporter"]);
  await page.getByRole("region", { name: "HTTP connection" }).getByRole("combobox", { name: "Connection" }).click();
  // "Weather API" is assigned to the workflow "Morning report", not to this agent; "Partner key" to nothing.
  // The list is read first, so the two absences are about a list that answered.
  await expect(page.getByRole("option")).toHaveText(["No HTTP connection", "Old key"]);
  await expect(page.getByRole("option", { name: "Weather API" })).toHaveCount(0);
  await expect(page.getByRole("option", { name: "Partner key" })).toHaveCount(0);
});

test("a bound connection this person cannot see blocks the choice rather than binding a second", async ({ page }) => {
  await visit(page, "/agents", "&hidden_bound&role=builder");
  const known = await ids(page);
  await editAiAndTools(page, known["Credits reporter"]);
  const section = page.getByRole("region", { name: "HTTP connection" });
  await expect(section.getByText("This agent also uses a connection you cannot see, so its HTTP connection can be changed only by someone who can see every connection it uses.")).toBeVisible();
  // No choice, and never "none": the draft binds something this person cannot see.
  await expect(section.getByRole("combobox")).toHaveCount(0);
  await expect(section.getByText("No HTTP connection")).toHaveCount(0);
  expect(await bound(page)).toEqual(["Their key"]);
});

test("a failed read says so and offers a retry, never that there is no connection", async ({ page }) => {
  await visit(page, "/agents");
  const known = await ids(page);
  await page.evaluate(() => (window as unknown as { __oafConnectionsDown(down: boolean): void }).__oafConnectionsDown(true));
  await editAiAndTools(page, known["Credits reporter"]);
  const section = page.getByRole("region", { name: "HTTP connection" });
  await expect(section.getByRole("alert")).toContainText("The connections, or the secrets this agent may use, could not be read.");
  await expect(section.getByRole("combobox")).toHaveCount(0);
  await expect(section.getByText("No HTTP connection")).toHaveCount(0);
  await page.evaluate(() => (window as unknown as { __oafConnectionsDown(down: boolean): void }).__oafConnectionsDown(false));
  await section.getByRole("button", { name: "Try again" }).click();
  await section.getByRole("combobox", { name: "Connection" }).click();
  await expect(page.getByRole("option")).toHaveText(["No HTTP connection", "Old key"]);
});

test("the control in Spanish", async ({ page }) => {
  await visit(page, "/agents", "&lang=es");
  const known = await ids(page);
  await editAiAndTools(page, known["Credits reporter"], "Editar");
  const section = page.getByRole("region", { name: "Conexión HTTP" });
  await expect(section.getByText("Un secreto restringido aparece aquí cuando está asignado a este agente. Quien lo creó o un administrador del espacio de trabajo lo asigna en su página: Conexiones → Servicios → sus Ajustes → Quién puede usarlo.")).toBeVisible();
  await section.getByRole("combobox", { name: "Conexión" }).click();
  await expect(page.getByRole("option")).toHaveText(["Sin conexión HTTP", "Old key"]);
});

for (const theme of ["light", "dark"] as const) {
  test(`the HTTP connection control is axe clean (${theme})`, async ({ page }) => {
    await visit(page, "/agents", "", theme);
    await inTheme(page, theme);
    const known = await ids(page);
    await editAiAndTools(page, known["Credits reporter"]);
    await expect(page.getByRole("region", { name: "HTTP connection" })).toBeVisible();
    await settled(page);
    expect(await axe(page)).toEqual([]);
  });
}
