// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * A workflow agent step run over several items links each item to its own agent run (runs step 2f; the user's choice
 * b on review #283 P2-A, 2026-12-24). The link is on the item's row inside the step's Output box; there is no separate
 * list of runs. One place per component (the PO's decision): the step-level "Open its agent run" shows only when
 * exactly one item links to a run; with two or more, the item rows are the one place. An item without a usable run id
 * (none, not a run id, kept by reference) gets no link, never a wrong one.
 */
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { plantMultiItemRun, plantOneRowItemsRun } from "../../api/fake.workflowRuns";
import words from "../../i18n/lazy/runPage.json";
import { renderSignedIn } from "../harness";
import RunPage from "./RunPage";
import { chooseStep } from "./runPage.testing";

const POLL = 5;
const WAIT = { timeout: 8000 };

async function openRun(fake: FakeApi, runId: string) {
  window.history.replaceState(null, "", `/runs/${runId}`);
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  await waitFor(() => expect(screen.getByTestId("run-status")).toHaveTextContent("Done"), WAIT);
}

/** Picks the step's attempt of item `n` (1-based) and shows its Output. */
async function showItem(panel: HTMLElement, n: number) {
  const radio = within(panel).getByRole("radio", { name: new RegExp(`^Item ${n}(?!\\d)`) });
  fireEvent.click(radio);
  fireEvent.mouseDown(within(panel).getByRole("tab", { name: "Output" }), { button: 0 });
  return within(panel).getByTestId("io-output");
}

test("a step whose items started two agent runs links each item's row in its Output to that item's run, and only there", { timeout: 40_000 }, async () => {
  const fake = new FakeApi();
  const { runId, children } = plantMultiItemRun(fake, 2);
  await openRun(fake, runId);
  const panel = await chooseStep("triage");
  // Two linked items: the item rows are the one place, so no step-level link and no "also the answer" line.
  expect(within(panel).queryByTestId("node-agent-run")).toBeNull();
  expect(within(panel).queryByTestId("step-output-agent-answer")).toBeNull();
  for (const [n, child] of [[1, children[0]], [2, children[1]]] as const) {
    const output = await showItem(panel, n);
    const row = within(output).getByTestId("io-item");
    expect(row).toHaveTextContent(`Item ${n}`);
    const link = within(row).getByRole("link", { name: `Open the agent run of item ${n}` });
    expect(link).toHaveAttribute("href", `/runs/${child}`);
  }
  // The third item names no agent run of its own: shown, with no link at all.
  const third = await showItem(panel, 3);
  expect(within(third).queryByRole("link")).toBeNull();
});

test("a step with one item that started an agent run keeps the step-level link, and its Output adds none", { timeout: 40_000 }, async () => {
  const fake = new FakeApi();
  const { runId, children } = plantMultiItemRun(fake, 1);
  await openRun(fake, runId);
  const panel = await chooseStep("triage");
  expect(await within(panel).findByTestId("node-agent-run", {}, WAIT)).toHaveAttribute("href", `/runs/${children[0]}`);
  for (const n of [1, 2, 3]) {
    const output = await showItem(panel, n);
    expect(within(output).queryByRole("link")).toBeNull();
    expect(within(output).queryByTestId("io-item")).toBeNull();
  }
});

test("a step whose items name no agent run has no link anywhere", { timeout: 40_000 }, async () => {
  const fake = new FakeApi();
  const { runId } = plantMultiItemRun(fake, 0);
  await openRun(fake, runId);
  const panel = await chooseStep("triage");
  await showItem(panel, 1);
  expect(within(panel).queryByTestId("node-agent-run")).toBeNull();
  expect(within(panel).queryByTestId("step-output-agent-answer")).toBeNull();
  for (const n of [1, 2, 3]) expect(within(await showItem(panel, n)).queryByRole("link")).toBeNull();
});

test("the agent run of item 2 goes back to its step, and says its answer is that step's Output", { timeout: 40_000 }, async () => {
  const fake = new FakeApi();
  const { runId, children } = plantMultiItemRun(fake, 2);
  await openRun(fake, children[1]);
  expect(await screen.findByRole("link", { name: "Back to step triage in Support intake" }, WAIT)).toHaveAttribute("href", `/runs/${runId}?step=triage`);
  const also = await screen.findByTestId("run-answer-step-output", {}, WAIT);
  expect(within(also).getByRole("link")).toHaveAttribute("href", `/runs/${runId}?step=triage&io=output`);
});

test("a step recorded as one row numbers each item as the run did, its failed item listed last, so no link names the wrong item", { timeout: 40_000 }, async () => {
  const fake = new FakeApi();
  const { runId, children } = plantOneRowItemsRun(fake);
  await openRun(fake, runId);
  const panel = await chooseStep("triage");
  expect(within(panel).queryByTestId("node-agent-run")).toBeNull();
  fireEvent.mouseDown(within(panel).getByRole("tab", { name: "Output" }), { button: 0 });
  const rows = await within(within(panel).getByTestId("io-output")).findAllByTestId("io-item", {}, WAIT);
  expect(rows.map((row) => row.textContent?.match(/^Item \d+/)?.[0])).toEqual(["Item 2", "Item 3", "Item 1"]);
  expect(within(rows[0]).getByRole("link", { name: "Open the agent run of item 2" })).toHaveAttribute("href", `/runs/${children[0]}`);
  expect(within(rows[1]).getByRole("link", { name: "Open the agent run of item 3" })).toHaveAttribute("href", `/runs/${children[1]}`);
  expect(within(rows[2]).queryByRole("link")).toBeNull();
});

test("the item link's words name the item, in English and Spanish", () => {
  const all = words as unknown as { en: { run_page: { step: Record<string, string> } }; es: { run_page: { step: Record<string, string> } } };
  expect(all.en.run_page.step.open_item_run).toBe("Open the agent run of item {n}");
  expect(all.es.run_page.step.open_item_run).toBe("Abrir la ejecución de agente del elemento {n}");
});
