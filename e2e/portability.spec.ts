// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Export and import in a real browser** (oaf-ui#73): a workflow with its agent is exported in one
 * workspace and imported in another from the screens alone.
 *
 * The one thing only a browser can settle is in the middle of it: **the file goes to disk and comes
 * back from disk.** The screen hands the bytes to the browser through an object URL, Playwright
 * catches the download, and the import's file control is given that same file — so nothing here is
 * the page handing itself a value it made up. jsdom implements neither half, which is why
 * `ExportScreen.test.tsx` holds the blob instead and this spec exists.
 *
 * "Another workspace" is `window.__oafEmptyWorkspace()`: every agent and workflow deleted, the key,
 * the provider and the tool left. The file carries no id of the install it came from, so an import
 * into an install that holds none of its items is the half of "another workspace" that can fail.
 */
import { expect, test, type Page } from "./fixtures";
import { readFile } from "node:fs/promises";
import { axe, chooseAction, inTheme, settled } from "./helpers";

const HARNESS = "/ds-gallery.html";

async function visit(page: Page, at: string, query = "") {
  await page.goto(`${HARNESS}?screens&portability&at=${encodeURIComponent(at)}${query}`);
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
}

interface Workspace {
  agents: { name: string; state: string; model: { provider_id: string; model_name: string } | null; allowed_hosts: string[]; connections: string[] }[];
  workflows: { name: string; state: string; vars: Record<string, string>; nodes: { id: string; settings: Record<string, unknown> }[] }[];
  connectionId: string;
  providerId: string;
}

const workspace = (page: Page) => page.evaluate(() => (window as unknown as { __oafDefinitions(): Workspace }).__oafDefinitions()) as Promise<Workspace>;

/** Picks the workflow, reads the review, downloads the file, and answers its bytes. */
async function exportDigest(page: Page): Promise<string> {
  await page.getByRole("link", { name: "Export" }).click();
  await expect(page.getByRole("heading", { name: "Export agents and workflows" })).toBeVisible();

  await page.getByRole("checkbox", { name: /^Digest/ }).check();
  await page.getByRole("button", { name: "See what goes in the file" }).click();

  // What goes in: the workflow asked for, and the agent it uses, marked as having come along.
  const inFile = page.locator("section", { has: page.getByRole("heading", { name: "What goes in the file" }) });
  await expect(inFile.getByRole("listitem")).toHaveText(["Reader — with it, because it is used", "Digest"]);
  // What is left out, in words rather than in the service's slugs.
  await expect(page.getByText("Reader: its knowledge files, its notes, conversation memory, its run history, its tests, its published versions")).toBeVisible();
  // And the warning about typed values, above the download.
  const warning = page.getByRole("alert").filter({ hasText: "Look at these before you share the file" });
  await expect(warning).toBeVisible();
  await expect(warning).toContainText("Digest: settings.vars.api_key, fetch.args.token");

  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download the file" }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(/^oaf-definitions-\d{4}-\d{2}-\d{2}\.json$/);
  const path = await download.path();
  const bytes = await readFile(path, "utf8");
  await expect(page.getByRole("status")).toContainText("Open it in the other workspace with Import");
  return bytes;
}

test("a workflow and its agent are exported to a file and imported into a workspace that has neither", async ({ page }) => {
  test.setTimeout(90_000);
  await visit(page, "/agents", "&theme=light");

  const file = await exportDigest(page);
  const written = JSON.parse(file) as { format_version: number; agents: { name: string }[]; workflows: { name: string }[]; connections: unknown[]; models: unknown[] };
  expect(written.format_version).toBe(1);
  expect(written.agents.map((a) => a.name)).toEqual(["Reader"]);
  expect(written.workflows.map((w) => w.name)).toEqual(["Digest"]);
  // The bytes on disk carry no id of the install that wrote them.
  expect(JSON.stringify({ ...written, removed_ids: [] })).not.toMatch(/\b(agt|wf|conn|prv|usr)_/);

  // Another workspace: the same server, with none of these items in it.
  await page.evaluate(() => (window as unknown as { __oafEmptyWorkspace(): void }).__oafEmptyWorkspace());
  expect((await workspace(page)).agents).toEqual([]);

  await page.getByRole("link", { name: "Agents" }).first().click();
  await page.getByRole("link", { name: "Import" }).click();
  await expect(page.getByRole("heading", { name: "Import agents and workflows" })).toBeVisible();

  await page.getByLabel("The file").setInputFiles({ name: "oaf-definitions.json", mimeType: "application/json", buffer: Buffer.from(file) });
  await page.getByRole("button", { name: "Read the file" }).click();

  // What it would make, and what each imported agent may reach.
  const willMake = page.locator("section", { has: page.getByRole("heading", { name: "What this will make" }) });
  await expect(willMake).toContainText("Reader");
  await expect(willMake).toContainText("May reach: billing.example.test, docs.example.test");
  await expect(willMake).toContainText("Digest");

  // One blank of each kind, filled from this workspace.
  await expect(page.getByRole("button", { name: "Create the drafts" })).toBeDisabled();
  await page.getByRole("combobox", { name: "account-billing-api" }).click();
  await page.getByRole("option", { name: "Billing API" }).click();
  await page.getByRole("combobox", { name: "model-model-1" }).click();
  await page.getByRole("option", { name: "model-1 on Anthropic here" }).click();
  await page.getByRole("button", { name: "Create the drafts" }).click();

  // The last screen links to each new draft and says they still have to be published.
  const done = page.getByRole("status");
  await expect(done.getByRole("heading", { name: "The drafts are ready to check" })).toBeVisible();
  await expect(done).toContainText("still has to be published");
  await expect(done.getByRole("link", { name: "Open the agent Reader" })).toBeVisible();
  await expect(done.getByRole("link", { name: "Open the workflow Digest" })).toBeVisible();

  // And the drafts point at this workspace's own key, provider and agent.
  const after = await workspace(page);
  expect(after.agents.map((a) => a.name)).toEqual(["Reader"]);
  expect(after.agents[0].state).toBe("draft");
  expect(after.agents[0].model).toEqual({ provider_id: after.providerId, model_name: "model-1" });
  expect(after.agents[0].allowed_hosts).toEqual(["billing.example.test", "docs.example.test"]);
  expect(after.workflows.map((w) => w.name)).toEqual(["Digest"]);
  expect(after.workflows[0].state).toBe("draft");
  expect(after.workflows[0].vars).toEqual({ api_key: "typed-by-hand" });
  const nodes = new Map(after.workflows[0].nodes.map((n) => [n.id, n.settings]));
  expect(nodes.get("fetch")).toMatchObject({ connection_id: after.connectionId });
  // The link on the page is the agent this import made, so the node points at an id that exists.
  const href = await done.getByRole("link", { name: "Open the agent Reader" }).getAttribute("href");
  expect(nodes.get("ask")).toMatchObject({ agent_id: href!.replace("/agents/", "") });
});

test("a file this server cannot use is refused in plain words, not as a broken file", async ({ page }) => {
  await visit(page, "/workflows/import", "&theme=light");
  await expect(page.getByRole("heading", { name: "Import agents and workflows" })).toBeVisible();

  // Not JSON at all: said in the page, with no request sent.
  await page.getByLabel("The file").setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("just some notes") });
  await page.getByRole("button", { name: "Read the file" }).click();
  await expect(page.getByRole("alert")).toContainText("That file is not something we can read.");

  // An export from a newer release: the service's refusal, and the two things to do about it.
  const newer = JSON.stringify({ format_version: 99, agents: [{ name: "From the future" }] });
  await page.getByLabel("The file").setInputFiles({ name: "newer.json", mimeType: "application/json", buffer: Buffer.from(newer) });
  await page.getByRole("button", { name: "Read the file" }).click();
  await expect(page.getByRole("alert")).toContainText("newer release");
  await expect(page.getByRole("alert")).toContainText("upgraded");
});

test("Export on one agent's page, and on one workflow's, opens the screen with it already ticked", async ({ page }) => {
  await visit(page, "/agents", "&theme=light");
  await page.locator("#main").getByRole("link", { name: "Reader", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Reader" })).toBeVisible();
  await chooseAction(page, "Export");

  await expect(page.getByRole("heading", { name: "Export agents and workflows" })).toBeVisible();
  await expect(page).toHaveURL(/\/agents\/export\/agt_/);
  await expect(page.getByRole("checkbox", { name: /^Reader/ })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: /^Lonely bot/ })).not.toBeChecked();
  await expect(page.getByText("Picked: 1 agents, 0 workflows.")).toBeVisible();

  // The same action on a workflow, from its page's ⋯ menu (oaf-ui#114).
  await visit(page, "/workflows", "&theme=light");
  await page.locator("#main").getByRole("link", { name: "Digest", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Digest" })).toBeVisible();
  await chooseAction(page, "Export");
  await expect(page).toHaveURL(/\/workflows\/export\/wf_/);
  await expect(page.getByRole("checkbox", { name: /^Digest/ })).toBeChecked();
  await expect(page.getByText("Picked: 0 agents, 1 workflows.")).toBeVisible();
});

test("neither screen is offered to somebody who cannot create agents and workflows", async ({ page }) => {
  await visit(page, "/agents", "&role=viewer&theme=light");
  await expect(page.getByRole("heading", { name: "Agents" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Export" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Import" })).toHaveCount(0);
});

for (const theme of ["light", "dark"] as const) {
  test(`test_every_screen_passes_axe (export, review, import, blanks) in ${theme}`, async ({ page }) => {
    test.setTimeout(90_000);
    await visit(page, "/agents/export", `&theme=${theme}`);
    await expect(page.getByRole("heading", { name: "Export agents and workflows" })).toBeVisible();
    await expect(page.getByRole("checkbox", { name: /^Digest/ })).toBeVisible();
    await inTheme(page, theme);
    await settled(page);
    expect(await axe(page), `${theme} /agents/export`).toEqual([]);

    await page.getByRole("checkbox", { name: /^Digest/ }).check();
    await page.getByRole("button", { name: "See what goes in the file" }).click();
    await expect(page.getByRole("heading", { name: "What goes in the file" })).toBeVisible();
    await settled(page);
    expect(await axe(page), `${theme} the review, with the password warning`).toEqual([]);

    await visit(page, "/workflows/import", `&theme=${theme}`);
    await expect(page.getByRole("heading", { name: "Import agents and workflows" })).toBeVisible();
    await inTheme(page, theme);
    await settled(page);
    expect(await axe(page), `${theme} /workflows/import`).toEqual([]);
  });
}
