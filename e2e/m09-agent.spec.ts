// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The agent run view in a real browser (oaf-ui#16, phase 3 Task 5f), against `FakeApi` through the
 * development harness: the answered model, child runs inside their parent, the limit that ended a
 * run, approvals named by their tool, and axe in both themes.
 *
 * `?agent_trace` plants the runs; their ids are read from `window.__oafTraceRuns` and each is opened
 * by address (the harness rebuilds the same fake, with the same ids, on every load).
 */
import { expect, test, type Page } from "@playwright/test";
import { chooseTraceStep, openRunDetails, openSteps } from "./run-page-helpers";
import { axe, AXE_SWEEP_BUDGET_MS, inTheme, settled } from "./helpers";

const HARNESS = "/ds-gallery.html";
type Ids = { parent: string; child: string; limited: string; waiting: string };

async function ids(page: Page): Promise<Ids> {
  await page.goto(`${HARNESS}?screens&providers&agent_trace&at=${encodeURIComponent("/runs")}`);
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  return page.evaluate(() => (window as unknown as { __oafTraceRuns: Ids }).__oafTraceRuns);
}

async function openRun(page: Page, runId: string, query = "&theme=light") {
  await page.goto(`${HARNESS}?screens&providers&agent_trace${query}&at=${encodeURIComponent(`/runs/${runId}`)}`);
  await expect(page.getByRole("heading", { name: "Steps", exact: true })).toBeVisible();
  await expect(page.getByTestId("run-step").first()).toBeVisible();
  await openSteps(page);
}

test("trace_shows_answered_model_when_it_differs", async ({ page }) => {
  const { parent } = await ids(page);
  await openRun(page, parent);
  // A step's model calls are in its panel, once (runs step 2): the thinking step whose call fell back.
  const thinking = await page.locator("[data-trace-step]").filter({ hasText: /^Thinking/ }).count();
  let call = page.getByTestId("trace-llm-fallback");
  for (let n = 0; n < thinking; n++) {
    const panel = await chooseTraceStep(page, "Thinking", n);
    if ((await panel.getByTestId("trace-llm-fallback").count()) > 0) {
      call = panel.getByTestId("trace-llm").filter({ has: page.getByTestId("trace-llm-fallback") });
      break;
    }
  }
  await expect(call).toContainText("answered by model-2");
  await expect(call.getByTestId("trace-llm-fallback")).toHaveText("Asked for model-1; model-2 answered instead.");
});

test("engine_without_tool_events_says_so", async ({ page }) => {
  // No engine descriptor is served yet, so the run page cannot know: it shows the steps it has and no
  // claim either way. The note itself is covered by AgentTrace.test.tsx with a descriptor's list.
  const { parent } = await ids(page);
  await openRun(page, parent);
  await expect(page.locator("[data-trace-step]").filter({ hasText: /^Used / })).toHaveCount(2);
  await expect(page.getByTestId("trace-engine-note")).toHaveCount(0);
});

test("child_run_visible_inside_parent", async ({ page }) => {
  const { parent, child } = await ids(page);
  await openRun(page, parent);
  const row = page.getByTestId("trace-child");
  await expect(row).toContainText("Child run (waited for)");
  await expect(row.getByTestId("run-agent")).toHaveText("Lookup helper");
  await row.getByRole("link", { name: `Open ${child}` }).click();
  await expect(page).toHaveURL(new RegExp(`/runs/${child}`));
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});

test("limit_named_on_timed_out_run", async ({ page }) => {
  const { limited } = await ids(page);
  await openRun(page, limited);
  await expect(page.getByTestId("trace-limit")).toHaveText("This run was stopped by a limit: most steps.");
});

test("tool_calls_usage_and_the_approval_by_tool", async ({ page }) => {
  const { parent, waiting } = await ids(page);
  await openRun(page, parent);
  // The chosen step's call in its panel; its data in the one Input | Output box.
  const fetch = await chooseTraceStep(page, "Used web.fetch");
  const fetchRow = fetch.getByTestId("trace-tool");
  await expect(fetchRow).toContainText("Fetch a web page");
  await expect(fetchRow.getByText("Outside content")).toBeVisible();
  await expect(fetch.getByTestId("io-output")).toContainText("Refunds within 30 days.");
  const search = await chooseTraceStep(page, "Used knowledge.search");
  await expect(search.getByTestId("trace-text-only")).toBeVisible();
  await openRunDetails(page);
  await expect(page.getByTestId("run-usage-own")).toHaveText("120 tokens in, 30 out");
  await expect(page.getByTestId("run-usage-tree")).toContainText("160 tokens in, 38 out");

  await openRun(page, waiting);
  const approval = page.getByTestId("trace-approval");
  await expect(approval).toContainText("Allow the agent to use Send an email");
  await approval.getByRole("link", { name: "Review it" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Allow the agent to use Send an email" })).toBeVisible();
});

for (const theme of ["light", "dark"] as const) {
  test(`test_agent_run_view_passes_axe (${theme})`, async ({ page }) => {
    test.setTimeout(AXE_SWEEP_BUDGET_MS);
    const run = await ids(page);
    for (const id of [run.parent, run.limited, run.waiting]) {
      await openRun(page, id, `&theme=${theme}`);
      await inTheme(page, theme);
      await settled(page);
      expect(await axe(page), `${theme} ${id}`).toEqual([]);
    }
    // The trace by keyboard: Enter on a step opens it in the right panel, its heading focused, and the
    // Input | Output box's tabs move with the arrows.
    await openRun(page, run.parent, `&theme=${theme}`);
    const step = page.locator("[data-trace-step]").filter({ hasText: /^Used web.fetch/ });
    await step.focus();
    await page.keyboard.press("Enter");
    const panel = page.getByTestId("agent-step-panel");
    await expect(panel.getByRole("heading", { level: 2 })).toBeFocused();
    await panel.getByRole("tab", { name: "Output" }).focus();
    await page.keyboard.press("ArrowLeft");
    await expect(panel.getByRole("tab", { name: "Input" })).toHaveAttribute("aria-selected", "true");
    await settled(page);
    expect(await axe(page), `${theme} step open`).toEqual([]);
  });
}
