// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Any run of the agent on its diagram** (canvas design note, section 3), over `FakeApi`: `?run=` opens Runs
 * and the diagram marks that run's path as it marks Chat's runs, at once (a past run is not held as working);
 * the picker lists the agent's recent runs and switches between them; "No run" clears the marks.
 */
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import AgentProfile from "./AgentProfile";
import { AUTOSAVE } from "./agentPageTest";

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
  fake.plantTraceRun({ agentId: fake.publishAgent({ name: "Other" }).id, steps: [] });
  return { agent, done, timedOut };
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
  const picker = await screen.findByRole("combobox", { name: "Run on the diagram Run: none" }, SLOW);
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
  expect(lines("run").length).toBeGreaterThanOrEqual(1);
  expect(new URLSearchParams(window.location.search).get("run")).toBe(done);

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
