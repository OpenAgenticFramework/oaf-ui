// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * A published workflow's webhook, called from outside (oaf-ui#129), in a real browser against
 * `FakeApi` through the development harness (`?mapping`, "Lead routing": webhook `intake` → `notify`).
 *
 * A publish arms the webhook with **no secret**, as oaf-triggers does, so it answers no call until a
 * person makes one. The test publishes, reads the address and the secret off the step's panel, signs a
 * call the way the panel's example says (the `oaf` profile: HMAC-SHA256 of
 * `v1:<timestamp>:<Idempotency-Key>:<body>`), sends it as an outside sender would, and gets 202 with
 * the run it started, which then opens in the UI.
 */
import { createHmac, randomUUID } from "node:crypto";
import { expect, test, type Page } from "./fixtures";
import { axe, settled, showSteps } from "./helpers";

const FIRST_PAINT_MS = 15_000;

async function openWorkflow(page: Page, name: string) {
  await page.goto(`/ds-gallery.html?screens&mapping&theme=light&at=${encodeURIComponent("/workflows")}`);
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible({ timeout: FIRST_PAINT_MS });
  // Exact: the workflow's own name, not another workflow's name that contains it.
  await page.locator("#main").getByRole("link", { name, exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible({ timeout: FIRST_PAINT_MS });
}

/**
 * The gallery's "Lead routing" has a message step without the settings the service requires (tool,
 * to, body), so its draft has a graph problem and Publish is off with the reason (oaf-ui#107). The
 * webhook step is what these tests publish: take the message step out first.
 */
async function makePublishable(page: Page) {
  await showSteps(page);
  await page.getByRole("button", { name: "Remove step notify" }).click();
  await expect(page.getByTestId("publish-blocked")).toHaveCount(0);
  await expect(page.getByTestId("save-status")).toHaveAttribute("data-status", "saved");
}

const send = (page: Page, url: string, init: { method: string; headers: Record<string, string>; body: string }) =>
  page.evaluate(([u, i]) => (window as unknown as { __oafSendFromOutside(url: string, init: RequestInit): Promise<{ status: number; body: unknown }> }).__oafSendFromOutside(u, i), [url, init] as const);

function signed(secret: string, body: string, key = randomUUID(), at = Math.floor(Date.now() / 1000)) {
  const signature = createHmac("sha256", secret).update(`v1:${at}:${key}:${body}`).digest("hex");
  return { "Content-Type": "application/json", "OAF-Webhook-Timestamp": String(at), "OAF-Webhook-Signature": `v1=${signature}`, "Idempotency-Key": key };
}

test("a published webhook step gives its address and a signing secret, and a call signed with them starts the workflow (oaf-ui#129)", async ({ page }) => {
  await openWorkflow(page, "Lead routing");
  await makePublishable(page);
  await page.getByTestId("publish-with-tests").getByRole("button", { name: "Publish" }).click();
  // Publish asks first (oaf-ui#155); the failing tests turn the same step into the reason.
  await page.getByTestId("workflow-publish-step").getByRole("button", { name: "Publish", exact: true }).click();
  await page.getByTestId("workflow-publish-step").getByLabel("Why publish with failing tests?").fill("Calling it from outside");
  await page.getByTestId("workflow-publish-step").getByRole("button", { name: "Publish anyway" }).click();
  await expect(page.getByTestId("workflow-status")).toHaveText("Published v1");

  await showSteps(page);
  await page.getByRole("button", { name: "Open step intake" }).first().click();
  const hook = page.getByTestId("workflow-webhook");
  await expect(hook.getByRole("heading", { name: "Call this workflow from outside" })).toBeVisible();
  const url = (await hook.getByTestId("webhook-url").textContent())!.trim();
  expect(url).toMatch(/^http.*\/v1\/hooks\/[A-Za-z0-9_-]{43,}$/);
  // A publish made it with no secret, and the panel says so; a call is refused until there is one.
  await expect(hook.getByTestId("webhook-credential")).toHaveText("No signing secret yet: calls are refused until you create one.");
  const body = JSON.stringify({ message: "hello from outside" });
  expect((await send(page, url, { method: "POST", headers: signed("anything", body), body })).status).toBe(404);

  await hook.getByRole("button", { name: "Create signing secret" }).click();
  const secret = await hook.getByTestId("webhook-secret").inputValue();
  expect(secret.length).toBeGreaterThan(8);
  await expect(hook.getByTestId("webhook-credential")).toHaveText(/^A signing secret exists/);
  // The example is the call to make: this address, these headers, this secret while it is shown.
  const example = await hook.getByTestId("webhook-curl").textContent();
  for (const part of [url, secret, "OAF-Webhook-Timestamp", "OAF-Webhook-Signature: v1=", "Idempotency-Key", "openssl dgst -sha256 -hmac"]) expect(example).toContain(part);

  // From outside: a wrong signature is refused, the right one starts the workflow.
  expect((await send(page, url, { method: "POST", headers: signed(`${secret}x`, body), body })).status).toBe(401);
  const accepted = await send(page, url, { method: "POST", headers: signed(secret, body), body });
  expect(accepted.status).toBe(202);
  const runId = (accepted.body as { run_id: string; status_url: string }).run_id;
  expect(accepted.body).toEqual({ run_id: runId, status_url: `/v1/runs/${runId}` });

  // Once closed, the secret is gone from the page and from the example.
  await hook.getByRole("button", { name: "I've saved it" }).click();
  await expect(hook.getByTestId("webhook-secret")).toHaveCount(0);
  expect(await hook.getByTestId("webhook-curl").textContent()).not.toContain(secret);

  // The run it started is the published workflow's, fired by this webhook with the body sent.
  const run = (await page.evaluate((id) => (window as unknown as { __oafRunOf(id: string): unknown }).__oafRunOf(id), runId)) as {
    definition: { kind: string; version: number };
    trigger: { kind: string };
    input: { payload: unknown };
  };
  expect(run.definition.kind).toBe("workflow");
  expect(run.trigger.kind).toBe("webhook");
  expect(run.input.payload).toEqual({ message: "hello from outside" });
});

/** Publishes "Lead routing" (its webhook step only) and opens Edit › Triggers. */
async function publishAndOpenTriggers(page: Page) {
  await openWorkflow(page, "Lead routing");
  await makePublishable(page);
  await page.getByTestId("publish-with-tests").getByRole("button", { name: "Publish" }).click();
  // Publish asks first (oaf-ui#155); the failing tests turn the same step into the reason.
  await page.getByTestId("workflow-publish-step").getByRole("button", { name: "Publish", exact: true }).click();
  await page.getByTestId("workflow-publish-step").getByLabel("Why publish with failing tests?").fill("Triggers in one place");
  await page.getByTestId("workflow-publish-step").getByRole("button", { name: "Publish anyway" }).click();
  await expect(page.getByTestId("workflow-status")).toHaveText("Published v1");
  // Leaving Edit and coming back opens its root, which lists the workflow's parts.
  await page.getByRole("tab", { name: "Run", exact: true }).click();
  await page.getByRole("tab", { name: "Edit", exact: true }).click();
  await page.getByTestId("edit-root").getByRole("button", { name: /^Triggers/ }).click();
  return page.getByTestId("workflow-triggers");
}

test("Edit › Triggers is the one place to switch triggers: the webhook row links to its how-to, ⋯ pauses them all, and the step says so on the canvas (oaf-ui#125)", async ({ page }) => {
  const triggers = await publishAndOpenTriggers(page);
  const row = triggers.getByTestId("workflow-trigger-intake");
  await expect(row).toContainText("Running");
  // No second Stop all here: one line points to ⋯, and the address is not repeated.
  await expect(triggers.getByRole("button", { name: /Stop all|Start all/ })).toHaveCount(0);
  await expect(triggers.getByTestId("triggers-pause-hint")).toContainText("Pause triggers");
  await expect(triggers.getByTestId("webhook-url")).toHaveCount(0);

  await row.getByRole("button", { name: /^How to call it from outside\s*: step intake$/ }).click();
  const hook = page.getByTestId("workflow-webhook");
  await expect(hook.getByRole("heading", { name: "Call this workflow from outside" })).toBeFocused();
  await expect(hook.getByTestId("webhook-url")).toBeVisible();

  // Every trigger at once: Pause triggers in ⋯, which keeps it published.
  await page.getByTestId("workflow-menu").click();
  await expect(page.getByRole("menuitem", { name: /Pause triggers/ })).toContainText("Stays published");
  // A two-line menu item keeps its height: 20 + 16 px of text and 6 px above and below.
  expect((await page.getByRole("menuitem", { name: /Pause triggers/ }).boundingBox())?.height).toBe(48);
  await page.getByRole("menuitem", { name: /Pause triggers/ }).click();
  await expect(page.getByTestId("paused-badge")).toHaveText("Paused");
  await expect(page.getByTestId("workflow-status")).toHaveText("Published v1");
  // The step on the canvas carries the flag (the list view is off on the canvas).
  await page.getByRole("radio", { name: "Diagram" }).check({ force: true });
  const flag = page.locator('.react-flow__node[data-id="intake"] [data-testid="trigger-flag"]');
  await expect(flag).toHaveAttribute("data-state", "paused");
  await expect(flag).toContainText("Paused");

  await page.getByTestId("workflow-menu").click();
  await page.getByRole("menuitem", { name: /Start triggers/ }).click();
  await expect(page.getByTestId("paused-badge")).toHaveCount(0);
  await expect(flag).toHaveCount(0);
});

test("test_every_screen_passes_axe (Edit › Triggers)", async ({ page }) => {
  const triggers = await publishAndOpenTriggers(page);
  await expect(triggers.getByTestId("workflow-trigger-intake")).toContainText("Running");
  await settled(page);
  expect(await axe(page)).toEqual([]);
});

test("test_every_screen_passes_axe (the published webhook step)", async ({ page }) => {
  await openWorkflow(page, "Lead routing");
  await makePublishable(page);
  await page.getByTestId("publish-with-tests").getByRole("button", { name: "Publish" }).click();
  // Publish asks first (oaf-ui#155); the failing tests turn the same step into the reason.
  await page.getByTestId("workflow-publish-step").getByRole("button", { name: "Publish", exact: true }).click();
  await page.getByTestId("workflow-publish-step").getByLabel("Why publish with failing tests?").fill("axe");
  await page.getByTestId("workflow-publish-step").getByRole("button", { name: "Publish anyway" }).click();
  await showSteps(page);
  await page.getByRole("button", { name: "Open step intake" }).first().click();
  await page.getByTestId("workflow-webhook").getByRole("button", { name: "Create signing secret" }).click();
  await expect(page.getByTestId("webhook-secret")).toBeVisible();
  await settled(page);
  expect(await axe(page)).toEqual([]);
});
