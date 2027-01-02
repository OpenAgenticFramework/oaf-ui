// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The thin slice in a real browser (oaf-ui#50): run a published agent, and watch its run answer —
 * against `FakeApi` through the development harness. It started from Try an agent (`/agents/new`),
 * which the New agent modal retired (redesign C4a, `new-agent.spec.ts`); the run now starts from the
 * agent's own Run, whose live card shows the same states.
 *
 * **Why the fake and not the stack.** A run against `docker compose up` needs a live provider
 * credential and outbound reach to it, and a suite whose result depends on somebody's paid key
 * reports the key rather than the screen. What is proven here is the screens, the browser's own form
 * and select behaviour, the polling at its real one-second interval, and axe. The end-to-end path
 * against the stack is the slice's own demo (S9).
 *
 * **`at=` and not `path=`**: `path=` pins the harness to one screen, and half of what this file
 * measures is the move from the agent to the run page.
 */
import { expect, test, type Page } from "./fixtures";
import { axe, chatReady, inTheme, settled } from "./helpers";
import { chooseTraceStep, openRunDetails, openSteps, openTimeline } from "./run-page-helpers";

const HARNESS = "/ds-gallery.html";
const ANSWER = "Lima is the capital of Peru.";
const QUESTION = "What is the capital of Peru?";

async function visit(page: Page, at: string, query = "") {
  await page.goto(`${HARNESS}?screens&providers&at=${encodeURIComponent(at)}${query}`);
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
}

/**
 * Starts recording the run badge as it changes, in the page itself.
 *
 * In the page rather than from the test for two reasons. A `toHaveAttribute` for each state in turn
 * is a race the test loses by *passing* whenever a state has already gone by, and this array is also
 * what proves "without a reload": a reload would take `window.__runStates` with it, so an assertion
 * that it holds all three states is an assertion that the document was never replaced.
 */
async function watchRunStates(page: Page): Promise<void> {
  await page.evaluate(() => {
    const seen: string[] = [];
    (window as unknown as { __runStates: string[] }).__runStates = seen;
    const record = () => {
      const holder = document.querySelector("[data-run-status]");
      const badge = holder?.querySelector("[data-state]");
      if (!holder || !badge) return;
      const entry = `${holder.getAttribute("data-run-status")}/${badge.textContent}`;
      if (seen[seen.length - 1] !== entry) seen.push(entry);
    };
    new MutationObserver(record).observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
  });
}

/**
 * The states the card went through. Before the service names the run the card says Starting (feedback
 * states, approved 2026-12-20); whether that frame is drawn depends on how soon the start is answered, so a
 * leading Starting is left out.
 */
const runStates = (page: Page) =>
  page.evaluate(() => {
    const seen = (window as unknown as { __runStates: string[] }).__runStates;
    return seen[0] === "starting/Starting" ? seen.slice(1) : seen;
  });

test("ask_agent_and_see_answer_live", async ({ page }) => {
  // The run advances a state a second, as it will against the stack.
  test.setTimeout(90_000);
  await visit(page, "/agents", "&run&theme=light");
  await page.locator("#main").getByRole("link", { name: "Digest bot", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Digest bot" })).toBeVisible();

  await watchRunStates(page);
  // No input form: the agent is asked from its Chat, one message one run (slice C3b).
  const chat = page.getByTestId("chat-published");
  await chatReady(chat);
  await chat.getByLabel("Your message").fill(QUESTION);
  await chat.getByRole("button", { name: "Send" }).click();
  // The live card says each state as it comes, recorded by a watcher a reload would have erased.
  const turn = chat.getByTestId("chat-turn");
  await expect(turn.getByTestId("live-run").getByText("Done", { exact: true })).toBeVisible({ timeout: 60_000 });
  // The answer arrives one read before the status does: in between the run is finishing (oaf-ui#144, A9).
  expect(await runStates(page)).toEqual(["queued/Queued", "running/Working", "running/Finishing", "succeeded/Done"]);
  await turn.getByRole("link", { name: "Open the run" }).click();

  // The run page, reached without leaving the document.
  // Headed by what ran, as the runs list names it, with what was asked under it; never by the run's id (oaf-ui#116).
  await expect(page.getByRole("heading", { level: 1, name: "Run: Digest bot" })).toBeVisible();
  await expect(page.getByTestId("run-io-input-value")).toHaveText(QUESTION);
  // That the answer appears *before* the run ends is not asserted here: whichever of the two arrives
  // first, this assertion passes, so it would hold with the event-based answer removed entirely. The
  // claim is measured where it can be held still, in `RunPage.test.tsx` against a run that stops at
  // the event carrying the answer.
  const answer = page.getByRole("region", { name: "Answer" });
  await expect(answer).toContainText(ANSWER, { timeout: 60_000 });
  await expect(page.getByTestId("run-status")).toHaveAttribute("data-run-status", "succeeded", { timeout: 60_000 });

  // Reached without a reload: the watcher started on the agent's page is still there.
  expect(await runStates(page)).toEqual(["queued/Queued", "running/Working", "running/Finishing", "succeeded/Done"]);

  // The Steps list tells it in a person's words; the full timeline, folded, kept each event.
  await expect(page.getByTestId("run-step")).toHaveText([/Preparing/, /Answered/]);
  const timeline = await openTimeline(page);
  await expect(timeline.getByRole("listitem")).toHaveCount(7);
  await expect(timeline).toContainText("Queued");
  await expect(timeline).toContainText("Running");
  await expect(timeline).toContainText("Finished");
  await expect(page.locator("#main")).not.toContainText(/sealed box|engine/i);
});

test("run_failure_shows_reason", async ({ page }) => {
  test.setTimeout(90_000);
  await visit(page, "/runs/run_1", "&planted_run&run_fails&theme=light");

  const status = page.getByTestId("run-status");
  await expect(status).toHaveAttribute("data-run-status", "failed", { timeout: 60_000 });
  // By its code through the catalogue, with no answer panel above it. Asserted in two parts rather
  // than as one copy of the sentence: the half that matters to the operator is the allowlist, and a
  // whole-sentence copy here would fail on a wording change instead of on a screen defect.
  await expect(page.getByRole("alert")).toContainText("The provider could not be reached.");
  await expect(page.getByRole("alert")).toContainText("egress allowlist");
  await expect(page.getByRole("region", { name: "Answer" })).toHaveCount(0);
  // The step it stopped at, and the primary action: try again with the same input.
  await expect(page.getByTestId("run-step").last()).toContainText("stopped here");
  await expect(page.getByRole("button", { name: "Try again with the same input" })).toBeVisible();
  await expect(await openTimeline(page)).toContainText("Stopped working");
});

test("run_shows_tool_rows_and_pr_link", async ({ page }) => {
  // Slice 2's run (S15's event shapes): four tool calls, one of them refused, and a pull request.
  test.setTimeout(90_000);
  await visit(page, "/runs/run_1", "&run_tools&planted_run&theme=light");
  await expect(page.getByTestId("run-status")).toHaveAttribute("data-run-status", "succeeded", { timeout: 60_000 });

  const timeline = await openTimeline(page);
  const toolRows = timeline.getByRole("listitem").filter({ has: page.getByTestId("tool-name") });
  await expect(toolRows).toHaveCount(4);
  await expect(toolRows.getByTestId("tool-name")).toHaveText(["files.list", "files.read", "files.write", "git.open_pull_request"]);
  await expect(toolRows.nth(2).getByTestId("tool-path")).toHaveText("HELLO.md");
  await expect(toolRows.nth(3).getByTestId("tool-path")).toHaveCount(0);
  await expect(toolRows.nth(1).locator("[data-state]")).toHaveAttribute("data-state", "failed");
  await expect(toolRows.nth(1)).toContainText("That path is outside the run's workspace.");
  // oaf-ui#52: no row shows a raw event type.
  await expect(timeline).toContainText("The model answered");
  await expect(timeline).not.toContainText("run.llm_call.completed");

  const link = page.getByRole("region", { name: "Answer" }).getByRole("link", { name: "Pull request #7" });
  await expect(link).toHaveAttribute("href", "https://github.com/acme/demo/pull/7");
  await expect(link).toHaveAttribute("rel", "noopener noreferrer");
  // Reachable from the keyboard like any other link on the page.
  await link.focus();
  await expect(link).toBeFocused();
});

test("summary_only_run_says_data_not_kept", async ({ page }) => {
  test.setTimeout(90_000);
  await visit(page, "/runs/run_1", "&planted_run&run_summary_only&theme=light");
  await expect(page.getByTestId("run-status")).toHaveAttribute("data-run-status", "succeeded", { timeout: 60_000 });
  await expect(page.getByTestId("run-data-not-kept")).toContainText("were not stored");
  await expect(page.getByRole("region", { name: "Answer" })).toHaveCount(0);
});

test("past_run_opens_read_only", async ({ page }) => {
  test.setTimeout(90_000);
  await visit(page, "/runs/run_1", "&planted_run&theme=light");
  // While it runs it can be cancelled; once it has ended the same view has nothing to press.
  await expect(page.getByTestId("run-status")).toHaveAttribute("data-run-status", "succeeded", { timeout: 60_000 });
  await expect(page.getByTestId("run-cancel")).toHaveCount(0);
  // The agent by name, linked to its page (OpenAgenticFramework#643), in the header's meta line, its one place.
  const meta = page.getByTestId("run-meta");
  await expect(meta.getByTestId("run-agent-link")).toHaveText("Trial agent");
  await expect(meta.getByTestId("run-agent-link")).toHaveAttribute("href", "/agents/agt_1");
  await expect(meta.getByTestId("run-took")).toBeVisible();
  const details = (await openRunDetails(page)).getByRole("region", { name: "About this run" });
  // A first attempt is not said (oaf-ui#116); the id is, to quote.
  await expect(details.getByTestId("run-attempt")).toHaveCount(0);
  await expect(details.getByTestId("run-id")).toHaveText("run_1");
});

test("cancel_a_run_from_the_keyboard", async ({ page }) => {
  await visit(page, "/runs/run_1", "&planted_run&run_held&theme=light");
  await expect(page.getByTestId("run-status")).toHaveAttribute("data-run-status", "queued");
  await page.getByTestId("run-cancel").focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Cancel this run?" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel run" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("run-status")).toHaveAttribute("data-run-status", "cancelled");
  await expect(page.getByTestId("run-step").last()).toContainText("Cancelled");
  await expect(page.getByTestId("run-cancel")).toHaveCount(0);
});

test("cancel_is_not_offered_while_the_run_finishes", async ({ page }) => {
  // The answer is in and the status still says running: the badge says Finishing, and the run page offers no Cancel (oaf-ui#144, A9).
  await visit(page, "/runs/run_1", "&run_finishing&theme=light");
  await expect(page.getByTestId("run-status")).toHaveAttribute("data-run-status", "running");
  await expect(page.getByTestId("run-status")).toContainText("Finishing");
  await expect(page.getByTestId("run-cancel")).toHaveCount(0);
});

test("download_artifact_from_run_view", async ({ page, browserName }) => {
  // The download link points at the API (the fake's `http://api.test`); answer it the way M18 does,
  // as an attachment, so the browser downloads and the page stays where it is.
  const fetched: string[] = [];
  await page.route("http://api.test/v1/files/**", (route) => {
    fetched.push(route.request().url());
    return route.fulfill({
      status: 200,
      headers: { "content-type": "application/octet-stream", "content-disposition": 'attachment; filename="report.md"', "x-content-type-options": "nosniff" },
      body: "# Report\n",
    });
  });
  await visit(page, "/runs/run_1", "&planted_run&run_files&theme=light");
  await openRunDetails(page);
  const files = page.getByRole("region", { name: "Files" });
  await expect(files.getByText("report.md")).toBeVisible();
  await expect(files.getByText("Still uploading")).toBeVisible();

  // WebKit under Playwright does not raise a download event for a routed attachment, so the claim
  // every browser is held to is the request itself; the saved file name is checked where the
  // browser reports one.
  const requested = page.waitForRequest((r) => r.url().startsWith("http://api.test/v1/files/"));
  const download = browserName === "webkit" ? null : page.waitForEvent("download");
  await files.getByRole("button", { name: "Download report.md" }).click();
  await requested;
  if (download) expect((await download).suggestedFilename()).toBe("report.md");
  await expect.poll(() => fetched.length).toBe(1);
  expect(fetched[0]).toMatch(/^http:\/\/api\.test\/v1\/files\/fil_1\/content\?link=/);
  // Still on the run page.
  await expect(page).toHaveURL(/\/runs\/run_1$/);
  await expect(page.getByTestId("run-heading")).toBeVisible();
});

test("keep and delete a run's file in its row (oaf-ui#62)", async ({ page }) => {
  await visit(page, "/runs/run_1", "&planted_run&run_files&theme=light");
  await openRunDetails(page);
  const files = page.getByRole("region", { name: "Files" });
  await expect(files.getByText("report.md")).toBeVisible();
  await expect(files.getByTestId("artifacts-until")).toContainText("This run's files will be deleted on");

  await files.getByRole("button", { name: "Actions for report.md" }).click();
  await page.getByRole("menuitem", { name: "Keep" }).click();
  await expect(files.getByRole("status")).toContainText("report.md will be kept even when the run is deleted.");
  await expect(files.locator("li", { hasText: "report.md" }).getByTestId("artifact-kept")).toBeVisible();
  // The focus stays on the row's menu button, not dropped to the page (review #464 P1-1).
  await expect(files.getByRole("button", { name: "Actions for report.md" })).toBeFocused();

  // Escape cancels the delete question and gives the focus back.
  await files.getByRole("button", { name: "Actions for report.md" }).click();
  await page.getByRole("menuitem", { name: "Delete…" }).click();
  await expect(files.getByRole("group", { name: "Delete report.md?" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(files.getByRole("group", { name: "Delete report.md?" })).toHaveCount(0);
  await expect(files.getByRole("button", { name: "Actions for report.md" })).toBeFocused();

  await files.getByRole("button", { name: "Actions for report.md" }).click();
  await page.getByRole("menuitem", { name: "Delete…" }).click();
  const question = files.getByRole("group", { name: "Delete report.md?" });
  await expect(question).toBeFocused();
  await settled(page);
  expect(await axe(page), "/runs/run_1 delete question").toEqual([]);
  // Enter on the question does nothing: no button is the default.
  await page.keyboard.press("Enter");
  await expect(question).toBeVisible();
  await question.getByRole("button", { name: "Delete file" }).click();
  await expect(files.getByRole("status")).toHaveText("report.md was deleted.");
  await expect(files.getByTestId("artifact-name").filter({ hasText: "report.md" })).toHaveCount(0);
  await expect(files.getByRole("heading", { name: "Files" })).toBeFocused();
});

test("at 200% text on a phone, a run file's Download and More stay on the screen (oaf-ui#62)", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  // Not `visit`: on a phone the main navigation is behind the menu button.
  await page.goto(`${HARNESS}?screens&providers&planted_run&run_files&theme=light&at=${encodeURIComponent("/runs/run_1")}`);
  await expect(page.getByTestId("run-status")).toBeVisible();
  await page.addStyleTag({ content: "html { font-size: 200% !important; }" });
  await openRunDetails(page);
  const files = page.getByRole("region", { name: "Files" });
  const more = files.getByRole("button", { name: "Actions for report.md" });
  await expect(more).toBeVisible();
  for (const control of [files.getByRole("button", { name: "Download report.md" }), more]) {
    const box = (await control.boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(390);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test("test_every_screen_passes_axe (a run)", async ({ page }) => {
  // Two themes, and in each: three ended runs, an in-flight run with its dialog and a summary-only run. Firefox needs more than two minutes for that on a loaded runner.
  test.setTimeout(240_000);
  for (const theme of ["light", "dark"] as const) {
    // A run that ended well, and one that did not: the answer panel and the error are both scanned.
    // And slice 2's run, with its tool rows (one failed) and the pull request link.
    for (const outcome of ["", "&run_fails", "&run_tools"] as const) {
      await visit(page, "/runs/run_1", `${outcome}&planted_run&theme=${theme}`);
      await expect(page.getByTestId("run-status")).toBeVisible();
      await expect(page.getByTestId("run-status")).toHaveAttribute("data-run-status", outcome === "&run_fails" ? "failed" : "succeeded", { timeout: 60_000 });
      await inTheme(page, theme);
      // Scanned with the run summary and the events shown, then with a step chosen and its box on Input.
      await openTimeline(page);
      await openSteps(page);
      await settled(page);
      expect(await axe(page), `${theme} /runs/run_1${outcome}`).toEqual([]);
      const panel = await chooseTraceStep(page, outcome === "&run_tools" ? "Used" : "Preparing");
      await panel.getByRole("tab", { name: "Input" }).click();
      await settled(page);
      expect(await axe(page), `${theme} /runs/run_1${outcome} a step`).toEqual([]);
    }

    // A run still in flight, with its cancel button, and the confirmation dialog over it.
    await visit(page, "/runs/run_1", `&planted_run&run_held&theme=${theme}`);
    await expect(page.getByTestId("run-cancel")).toBeVisible();
    await inTheme(page, theme);
    await settled(page);
    expect(await axe(page), `${theme} /runs/run_1 in flight`).toEqual([]);
    await page.getByTestId("run-cancel").click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await settled(page);
    expect(await axe(page), `${theme} /runs/run_1 cancel dialog`).toEqual([]);

    // A run with files, one downloadable and one still uploading.
    await visit(page, "/runs/run_1", `&planted_run&run_files&theme=${theme}`);
    await openRunDetails(page);
    await expect(page.getByRole("region", { name: "Files" }).getByText("report.md")).toBeVisible();
    await inTheme(page, theme);
    await settled(page);
    expect(await axe(page), `${theme} /runs/run_1 with files`).toEqual([]);

    // A summary-only run, with its note.
    await visit(page, "/runs/run_1", `&planted_run&run_summary_only&theme=${theme}`);
    await expect(page.getByTestId("run-data-not-kept")).toBeVisible();
    await inTheme(page, theme);
    await settled(page);
    expect(await axe(page), `${theme} /runs/run_1 summary only`).toEqual([]);
  }
});
