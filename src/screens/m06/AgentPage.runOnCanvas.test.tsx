// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Any run of the agent on its diagram** (canvas design note, section 3), over `FakeApi`: `?run=` opens Runs
 * and the diagram marks that run's path as it marks Chat's runs, at once (a past run is not held as working);
 * the picker lists the agent's recent runs and switches between them; "No run" clears the marks. Review round
 * 1: another agent's run, or an unknown id, draws nothing and says so; a run Chat starts puts a pick away; "No
 * run" hides the marks without erasing Chat's.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test } from "vitest";
import { errorResponse, FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import AgentProfile from "./AgentProfile";
import { AUTOSAVE, fillIn } from "./agentPageTest";

beforeEach(() => window.localStorage.clear());
afterEach(() => window.history.pushState(null, "", "/"));
const FAST = { pollMs: 5, ...AUTOSAVE };
const SLOW = { timeout: 8_000 };
const lines = (run: string) => document.querySelectorAll(`.oaf-ad__line[data-run="${run}"]`);

function plant(fake: FakeApi) {
  const agent = fake.publishAgent({ name: "Triage bot" });
  const done = fake.plantTraceRun({ agentId: agent.id, steps: [] });
  const timedOut = fake.plantTraceRun({ agentId: agent.id, steps: [], status: "timed_out" });
  // Another agent's run is never listed.
  const other = fake.plantTraceRun({ agentId: fake.publishAgent({ name: "Other" }).id, steps: [] });
  return { agent, done, timedOut, other };
}

test("?run= opens Runs and the diagram marks that run's path at once, never as working", async () => {
  const fake = new FakeApi();
  const { agent, done } = plant(fake);
  window.history.pushState(null, "", `/agents/${agent.id}?run=${done}`);
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await screen.findByRole("heading", { level: 1, name: "Triage bot" }, SLOW);
  await waitFor(() => expect(screen.getByRole("tab", { name: "Runs" })).toHaveAttribute("aria-selected", "true"), SLOW);
  await waitFor(() => expect(lines("run").length).toBeGreaterThanOrEqual(1), SLOW);
  expect(lines("live")).toHaveLength(0);
  expect(screen.getByRole("combobox", { name: /^Run on the diagram Run: Done · / })).toHaveAttribute("data-run", done);
  // The picker's own read: this agent's ten most recent.
  expect(fake.requestsTo("/v1/runs", "GET").some((r) => r.query.get("agent_id") === agent.id && r.query.get("limit") === "10")).toBe(true);
});

test("the picker lists the agent's runs and switches between them; No run clears the marks", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const { agent, done, timedOut } = plant(fake);
  window.history.pushState(null, "", `/agents/${agent.id}?tab=chat`);
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await screen.findByRole("heading", { level: 1, name: "Triage bot" }, SLOW);
  // Chat open and no run named: nothing on the diagram, as before.
  const picker = await screen.findByRole("combobox", { name: "Run on the diagram No run" }, SLOW);
  expect(lines("run")).toHaveLength(0);

  await user.click(picker);
  // Two of this agent's runs, then No run.
  await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(3), SLOW);
  await user.click(screen.getByRole("option", { name: /Timed out/ }));
  await waitFor(() => expect(lines("failed").length).toBeGreaterThanOrEqual(1), SLOW);
  expect(new URLSearchParams(window.location.search).get("run")).toBe(timedOut);
  // Picking keeps the tab: the agent's Edit and the diagram do not exclude each other.
  expect(screen.getByRole("tab", { name: "Chat" })).toHaveAttribute("aria-selected", "true");

  await user.click(screen.getByRole("combobox", { name: /^Run on the diagram/ }));
  await user.click(await screen.findByRole("option", { name: /Done/ }, SLOW));
  await waitFor(() => expect(lines("failed")).toHaveLength(0), SLOW);
  // The old run's marks go before the picked run has been read.
  await waitFor(() => expect(lines("run").length).toBeGreaterThanOrEqual(1), SLOW);
  expect(new URLSearchParams(window.location.search).get("run")).toBe(done);

  // Back to the first run picked: its marks are drawn again (oaf-ui#150 review: a run picked before was left blank).
  await user.click(screen.getByRole("combobox", { name: /^Run on the diagram/ }));
  await user.click(await screen.findByRole("option", { name: /Timed out/ }, SLOW));
  await waitFor(() => expect(lines("failed").length).toBeGreaterThanOrEqual(1), SLOW);
  expect(screen.getByRole("combobox", { name: /^Run on the diagram/ })).toHaveAttribute("data-run", timedOut);

  await user.click(screen.getByRole("combobox", { name: /^Run on the diagram/ }));
  await user.click(await screen.findByRole("option", { name: "No run (design)" }, SLOW));
  await waitFor(() => expect(document.querySelectorAll(".oaf-ad__line[data-run]")).toHaveLength(0), SLOW);
  expect(new URLSearchParams(window.location.search).get("run")).toBeNull();
});

test("All runs opens the Runs tab, where the latest run is drawn by default", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const { agent } = plant(fake);
  window.history.pushState(null, "", `/agents/${agent.id}?tab=chat`);
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await screen.findByRole("heading", { level: 1, name: "Triage bot" }, SLOW);
  await user.click(await screen.findByRole("button", { name: "All runs" }, SLOW));
  await waitFor(() => expect(screen.getByRole("tab", { name: "Runs" })).toHaveAttribute("aria-selected", "true"));
  await waitFor(() => expect(document.querySelectorAll(".oaf-ad__line[data-run]").length).toBeGreaterThanOrEqual(1), SLOW);
});

for (const [what, runOf, words] of [
  ["another agent's run", (p: ReturnType<typeof plant>) => p.other, "This run is of another agent."],
  ["an unknown run", () => "run_nope", "We can't find this run, or you can't open it."],
] as const) {
  test(`?run= naming ${what} draws nothing, says so, and the picker stays on none`, async () => {
    const fake = new FakeApi();
    const planted = plant(fake);
    const runId = runOf(planted);
    window.history.pushState(null, "", `/agents/${planted.agent.id}?run=${runId}`);
    await renderSignedIn(fake, () => <AgentProfile agentId={planted.agent.id} {...FAST} />);
    await screen.findByRole("heading", { level: 1, name: "Triage bot" }, SLOW);
    const notice = await screen.findByTestId("canvas-run-refused", {}, SLOW);
    expect(notice).toHaveTextContent(words);
    if (runId === planted.other) expect(within(notice).getByRole("link", { name: "Open the run page" })).toHaveAttribute("href", `/runs/${runId}`);
    expect(screen.getByRole("combobox", { name: "Run on the diagram No run" })).not.toHaveAttribute("data-run");
    expect(document.querySelectorAll(".oaf-ad__line[data-run]")).toHaveLength(0);
    // Not offered in the list either.
    await userEvent.setup().click(screen.getByRole("combobox", { name: /^Run on the diagram/ }));
    await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(3), SLOW);
    expect(document.querySelector(`[role="option"][data-run="${runId}"]`)).toBeNull();
  });
}

test("?run= naming a run this person may not open says the same as an unknown one, and No run puts it away", async () => {
  const fake = new FakeApi();
  const planted = plant(fake);
  fake.on("GET", "/v1/runs/run_hidden", () => errorResponse(403, "auth.forbidden"), Infinity);
  window.history.pushState(null, "", `/agents/${planted.agent.id}?run=run_hidden`);
  await renderSignedIn(fake, () => <AgentProfile agentId={planted.agent.id} {...FAST} />);
  await screen.findByRole("heading", { level: 1, name: "Triage bot" }, SLOW);
  const notice = await screen.findByTestId("canvas-run-refused", {}, SLOW);
  expect(notice).toHaveAttribute("data-reason", "missing");
  expect(notice).toHaveTextContent("We can't find this run, or you can't open it.");
  expect(notice).not.toHaveTextContent("permission");
  expect(document.title).toContain("Triage bot");

  // The picker says "No run", and choosing it is still heard: the notice goes, and so does ?run=.
  const user = userEvent.setup();
  await user.click(screen.getByRole("combobox", { name: /^Run on the diagram/ }));
  await user.click(await screen.findByRole("option", { name: /^No run/ }, SLOW));
  await waitFor(() => expect(screen.queryByTestId("canvas-run-refused")).toBeNull(), SLOW);
  expect(new URL(window.location.href).searchParams.get("run")).toBeNull();
});

async function sendInChat(user: ReturnType<typeof userEvent.setup>, text: string) {
  const form = await screen.findByRole("form", { name: /^Message Triage bot$/ }, SLOW);
  const box = within(form).getByLabelText("Your message");
  await waitFor(() => expect(box).toBeEnabled(), SLOW);
  await fillIn(user, box, text);
  await user.click(within(form).getByRole("button", { name: "Send" }));
}

test("a run Chat starts puts the pick away, address too, and shows as Chat's runs do", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const { agent, timedOut } = plant(fake);
  window.history.pushState(null, "", `/agents/${agent.id}?tab=chat&run=${timedOut}`);
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await screen.findByRole("heading", { level: 1, name: "Triage bot" }, SLOW);
  await waitFor(() => expect(lines("failed").length).toBeGreaterThanOrEqual(1), SLOW);

  await sendInChat(user, "Sort this one.");
  // Chat's new run: shown working, and the pick is gone.
  await waitFor(() => expect(lines("live")).toHaveLength(1), SLOW);
  expect(lines("failed")).toHaveLength(0);
  expect(new URLSearchParams(window.location.search).get("run")).toBeNull();
  // The picker names Chat's run now.
  await waitFor(() => expect(screen.getByRole("combobox", { name: /^Run on the diagram/ }).getAttribute("data-run")).toMatch(/^run_/));
  expect(screen.getByRole("combobox", { name: /^Run on the diagram/ })).not.toHaveAttribute("data-run", timedOut);
});

test("No run hides Chat's marks without erasing them; Chat's next run shows as usual", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  // A conversation that remembers: the composer opens once its threads are read.
  const agent = fake.publishAgent({ name: "Triage bot", memory: true });
  window.history.pushState(null, "", `/agents/${agent.id}?tab=chat`);
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await screen.findByRole("heading", { level: 1, name: "Triage bot" }, SLOW);
  await sendInChat(user, "First.");
  await waitFor(() => expect(lines("live")).toHaveLength(0), SLOW);
  await waitFor(() => expect(lines("run").length).toBeGreaterThanOrEqual(1), SLOW);

  await user.click(screen.getByRole("combobox", { name: /^Run on the diagram/ }));
  await user.click(await screen.findByRole("option", { name: "No run (design)" }, SLOW));
  await waitFor(() => expect(document.querySelectorAll(".oaf-ad__line[data-run]")).toHaveLength(0), SLOW);

  // Back to the default by Chat's own next run.
  await sendInChat(user, "Second.");
  await waitFor(() => expect(lines("live")).toHaveLength(1), SLOW);
});
