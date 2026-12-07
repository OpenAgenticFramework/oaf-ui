// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The workspace's *Act without asking* (M15 section 3, OpenAgenticFramework#572) in a real browser,
 * against `FakeApi` through the development harness, whose assistants honour it as M9 does.
 *
 * One page load per test: the fake lives in the page, so every step moves by the app's own router
 * (`go`), never by a reload that would start a new fake. An admin turns it on in Settings, sees the
 * banner on Home and in both builders, builds and publishes an agent and a workflow with not one
 * card, turns it off from the banner, and the next build asks again. A builder sees the banner, is
 * told to ask an admin, and has no toggle.
 */
import { expect, test, type Page } from "@playwright/test";
import { axe, settled } from "./helpers";

const HARNESS = "/ds-gallery.html";

const EN = {
  banner: /^The assistant is acting without asking until .+ \(turned on by .+\)\.$/,
  switchNote: "Acting without asking is on for the workspace: the assistant publishes without asking you, whatever this switch says.",
};
const ES = {
  banner: /^El asistente está actuando sin preguntar hasta .+ \(activado por .+\)\.$/,
  switchNote: "Actuar sin preguntar está activado para el espacio de trabajo: el asistente publica sin preguntarte, diga lo que diga este interruptor.",
};

async function visit(page: Page, query: string, at: string) {
  await page.goto(`${HARNESS}?screens&assistant=ready&onboarded&agent_builder&workflow_builder&theme=light&${query}&at=${encodeURIComponent(at)}`);
  await expect(page.locator("#main")).toBeVisible();
}

/** The app's own navigation, so the fake (and the setting it holds) survives the move. */
async function go(page: Page, path: string) {
  await page.evaluate((to) => {
    window.history.pushState(null, "", to);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, path);
}

const main = (page: Page) => page.locator("#main");
const cards = (page: Page) => main(page).getByTestId("approval-card");
const ops = (page: Page, which: "__oafAgentAssistantCalls" | "__oafAssistantCalls") =>
  page.evaluate((name) => ((window as unknown as Record<string, () => { operation: string }[]>)[name]() ?? []).map((c) => c.operation), which);

async function turnOnInSettings(page: Page, confirm: string) {
  const toggle = main(page).getByTestId("yolo-toggle");
  await expect(toggle).not.toBeChecked();
  await toggle.click();
  await page.getByRole("dialog").getByRole("button", { name: confirm }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(toggle).toBeChecked();
}

test("an admin turns it on, builds and publishes an agent and a workflow with no card, turns it off, and cards come back", async ({ page }) => {
  await visit(page, "role=admin", "/settings");
  await turnOnInSettings(page, "Turn on");

  // Home: the banner, naming who, with the admin's Turn off.
  await go(page, "/");
  const banner = main(page).getByTestId("yolo-banner");
  await expect(banner).toBeVisible();
  await expect(banner.locator("p").first()).toHaveText(EN.banner);
  await expect(banner.getByTestId("yolo-turn-off")).toBeVisible();

  // The agent builder: the banner, the switch's own value with the line beside it, and a build
  // that tests and publishes with nobody asked.
  // The banner is the builder's (the split view), not the start form's; the line beside the switch
  // is on both.
  await go(page, "/agents/build");
  await expect(main(page).getByTestId("build-switch-workspace-on")).toHaveText(EN.switchNote);
  await main(page).getByLabel("What should the agent do?").fill("Answer questions about our refund policy.");
  await main(page).getByRole("button", { name: "Start building" }).click();
  await expect(main(page).getByTestId("split-panes")).toBeVisible();
  await expect.poll(async () => (await ops(page, "__oafAgentAssistantCalls")).filter((o) => o === "publishAgent").length).toBe(1);
  await expect(cards(page)).toHaveCount(0);
  await expect(main(page).getByTestId("build-switch")).not.toBeChecked();
  await expect(main(page).getByTestId("build-switch-workspace-on")).toHaveText(EN.switchNote);
  await expect(main(page).getByTestId("yolo-banner")).toBeVisible();

  // The workflow builder: the same.
  await go(page, "/workflows/build");
  await main(page).getByLabel("Describe the workflow in one sentence").fill("Answer open support tickets that arrive on a webhook.");
  await main(page).getByRole("button", { name: "Start building" }).click();
  await expect(main(page).getByTestId("split-panes")).toBeVisible();
  await expect.poll(async () => (await ops(page, "__oafAssistantCalls")).filter((o) => o === "publishWorkflow").length).toBe(1);
  await expect(cards(page)).toHaveCount(0);
  await expect(main(page).getByTestId("yolo-banner")).toBeVisible();
  await settled(page);
  expect(await axe(page, "#main")).toEqual([]);

  // Turn off from the banner: it goes, and the next build asks for its test run with a card.
  await main(page).getByTestId("yolo-turn-off").click();
  await expect(main(page).getByTestId("yolo-banner")).toHaveCount(0);
  await expect(main(page).getByTestId("build-switch-workspace-on")).toHaveCount(0);
  await go(page, "/");
  await expect(main(page).getByTestId("yolo-banner")).toHaveCount(0);
  await go(page, "/workflows/build");
  await main(page).getByLabel("Describe the workflow in one sentence").fill("Sort incoming orders by size.");
  await main(page).getByRole("button", { name: "Start building" }).click();
  await expect(cards(page)).toHaveCount(1);
  await expect(cards(page)).toContainText("Test");
  expect((await ops(page, "__oafAssistantCalls")).filter((o) => o === "publishWorkflow")).toHaveLength(1);
});

test("in Spanish: the confirmation, the banner and the line beside the switch", async ({ page }) => {
  await visit(page, "role=admin&lang=es", "/settings");
  await turnOnInSettings(page, "Activar");
  await go(page, "/");
  const banner = main(page).getByTestId("yolo-banner");
  await expect(banner.locator("p").first()).toHaveText(ES.banner);
  await expect(banner.getByTestId("yolo-turn-off")).toHaveText("Desactivar");
  await go(page, "/agents/build");
  await expect(main(page).getByTestId("build-switch-workspace-on")).toHaveText(ES.switchNote);
});

test("a builder sees the banner, is told to ask an admin, and has no toggle", async ({ page }) => {
  await visit(page, "role=builder&act_without_asking", "/");
  const banner = main(page).getByTestId("yolo-banner");
  await expect(banner).toBeVisible();
  await expect(banner).toContainText("Ask an admin to turn it off.");
  await expect(banner.getByTestId("yolo-turn-off")).toHaveCount(0);
  await go(page, "/settings");
  await expect(page.getByRole("heading", { name: "Workspace settings" })).toBeVisible();
  await expect(main(page).getByTestId("yolo-toggle")).toHaveCount(0);
  // The server is the control, not the hidden toggle: the builder's own PUT is refused.
  const status = await page.evaluate(async () => {
    const w = window as unknown as { __oafTryTurnOn?: () => Promise<number> };
    return w.__oafTryTurnOn ? await w.__oafTryTurnOn() : -1;
  });
  expect(status).toBe(403);
});

// ---- It switches itself off after 24 hours (amended 2026-12-02, OpenAgenticFramework#572) -------

test("the banner says until when, and 24 hours after it was turned on it is gone and cards are back", async ({ page }) => {
  await visit(page, "role=admin", "/settings");
  await expect(main(page).getByText("It switches itself off 24 hours after it is turned on.")).toBeVisible();
  await turnOnInSettings(page, "Turn on");
  await go(page, "/");
  const banner = main(page).getByTestId("yolo-banner");
  await expect(banner.locator("p").first()).toHaveText(/^The assistant is acting without asking until .+ \(turned on by .+\)\.$/);

  // A minute short of the 24 hours: still on.
  await page.evaluate(() => (window as unknown as { __oafAdvanceClock(ms: number): void }).__oafAdvanceClock(24 * 60 * 60 * 1000 - 60_000));
  await go(page, "/settings");
  await go(page, "/");
  await expect(main(page).getByTestId("yolo-banner")).toBeVisible();

  // The 24 hours are over: the banner is gone, the toggle reads off, and a build asks again.
  await page.evaluate(() => (window as unknown as { __oafAdvanceClock(ms: number): void }).__oafAdvanceClock(60_000));
  await go(page, "/settings");
  await expect(main(page).getByTestId("yolo-toggle")).not.toBeChecked();
  await go(page, "/");
  await expect(main(page).getByTestId("yolo-banner")).toHaveCount(0);
  await go(page, "/workflows/build");
  await main(page).getByLabel("Describe the workflow in one sentence").fill("Sort incoming orders by size.");
  await main(page).getByRole("button", { name: "Start building" }).click();
  await expect(cards(page)).toHaveCount(1);
  await expect(cards(page)).toContainText("Test");
});

test("in Spanish the banner says hasta when", async ({ page }) => {
  await visit(page, "role=admin&lang=es", "/settings");
  await expect(main(page).getByText("Se desactiva sola 24 horas después de activarla.")).toBeVisible();
  await turnOnInSettings(page, "Activar");
  await go(page, "/");
  await expect(main(page).getByTestId("yolo-banner").locator("p").first()).toHaveText(/^El asistente está actuando sin preguntar hasta .+ \(activado por .+\)\.$/);
});
