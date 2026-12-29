// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The run header's Input and Result rows (runs step 2b, ph3b; the user's answers of 2026-12-24): each row says the
 * value in a line and links to the one place that holds it; the run summary no longer points at them; a moving
 * workflow run's progress sits under the header's actions.
 */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { plantE1Run } from "../../api/fake.workflowRuns";
import { renderSignedIn } from "../harness";
import RunPage from "./RunPage";
import { isEmptyValue, oneLine, RunIoRows, TITLE_CHARS } from "./RunIoRows";
import { I18nextProvider } from "react-i18next";
import { createI18n } from "../../i18n";
import words from "../../i18n/lazy/runPage.json";

const POLL = 5;
const WAIT = { timeout: 8000 };
const params = () => new URLSearchParams(window.location.search);

async function openWorkflowRun(opts: Parameters<typeof plantE1Run>[1] = { advance: true }) {
  const fake = new FakeApi();
  const { runId } = plantE1Run(fake, opts);
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  await waitFor(() => expect(document.querySelector('[data-node="notify"][data-state]')).not.toBeNull(), WAIT);
  return { fake, runId };
}

test("a workflow run's header: Input links to its first step, Result to its last once it ended; the summary points at neither", { timeout: 30_000 }, async () => {
  await openWorkflowRun();
  await waitFor(() => expect(screen.getByTestId("run-status")).toHaveTextContent("Done"), WAIT);
  const rows = screen.getByLabelText("Run input and result");
  const header = screen.getByTestId("run-heading").closest("[data-page-header]")!;
  expect(header).toContainElement(rows);
  expect(within(rows).getByTestId("run-io-input")).toHaveTextContent(/^InputRefund now/);
  const input = within(rows).getByRole("link", { name: "Input: open the step intake" });
  expect(input).toHaveTextContent(/^intake$/);
  expect(input).toHaveAttribute("href", "?step=intake&io=output");
  const result = await within(rows).findByRole("link", { name: "Result: open the step notify" }, WAIT);
  expect(within(rows).getByTestId("run-io-result-value")).toHaveTextContent("sent true");
  expect(result).toHaveTextContent(/^notify$/);
  // One place: the summary no longer says where the input and result are.
  expect(screen.queryByTestId("run-io-pointers")).toBeNull();
  expect(within(screen.getByTestId("run-side")).queryByText(/The run's input is/)).toBeNull();
});

test("a header link chooses its step in place on the Output tab, marks itself current; a new-tab click keeps the address", { timeout: 30_000 }, async () => {
  await openWorkflowRun();
  const link = screen.getByTestId("run-io-input-link");
  window.history.replaceState(null, "", `${window.location.pathname}?io=input`);
  fireEvent.click(link, { button: 0 });
  await waitFor(() => expect(params().get("step")).toBe("intake"));
  expect(params().get("io")).toBe("output");
  const panel = await screen.findByTestId("node-run-panel");
  expect(within(panel).getByRole("heading", { level: 2, name: "intake" })).toHaveFocus();
  expect(within(panel).getByRole("tab", { name: "Output" })).toHaveAttribute("aria-selected", "true");
  expect(screen.getByTestId("run-io-input-link")).toHaveAttribute("aria-current", "true");
  // The current one is never the tint alone: a 2 px edge in the ink.
  expect(screen.getByTestId("run-io-input-link")).toHaveClass("aria-[current=true]:border-fg", "aria-[current=true]:shadow-[inset_0_0_0_1px_var(--oaf-color-fg)]");
  // A click asking for a new tab keeps the address for the browser to open.
  const before = window.location.search;
  fireEvent.click(screen.getByTestId("run-io-input-link"), { button: 0, ctrlKey: true });
  expect(window.location.search).toBe(before);
});

test("while the last step has not ended the Result row says when it will appear, with no link", { timeout: 30_000 }, async () => {
  await openWorkflowRun({ advance: true, until: "waiting" });
  await waitFor(() => expect(screen.getByTestId("run-status")).toHaveTextContent("Needs you"), WAIT);
  const rows = screen.getByTestId("run-io-rows");
  expect(within(rows).getByTestId("run-io-result-wait")).toHaveTextContent("Appears when notify ends");
  expect(screen.queryByTestId("run-io-result-link")).toBeNull();
  // The progress of a moving run is under the header's actions, not above the workbench.
  const slot = screen.getByTestId("run-progress-slot");
  expect(within(slot).getByRole("progressbar")).toBeInTheDocument();
  expect(screen.getByTestId("run-heading").closest("[data-page-header]")).toContainElement(slot);
});

test("an agent run's header: Input links to the step that received it, Result to the answer heading, never its words", { timeout: 30_000 }, async () => {
  const fake = new FakeApi();
  const runId = fake.plantRun({ outcome: "tools" });
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  await waitFor(() => expect(screen.getByTestId("run-status")).toHaveTextContent("Done"), WAIT);
  const rows = screen.getByTestId("run-io-rows");
  const input = within(rows).getByTestId("run-io-input-link");
  expect(input.getAttribute("aria-label")).toMatch(/^Input: open the step /);
  expect(input.getAttribute("href")).toMatch(/^\?step=[^&]+&io=input$/);
  expect(screen.queryByTestId("run-excerpt")).toBeNull();
  const answer = within(rows).getByRole("link", { name: "Answer: go to the answer at the top of the page" });
  expect(answer).toHaveTextContent(/^Answer$/);
  expect(answer).toHaveAttribute("href", "#run-answer-heading");
  expect(within(rows).getByTestId("run-io-result-value")).toHaveTextContent(/^Answered$/);
  // The answer's text is shown once, at the top of the main pane.
  const said = within(screen.getByTestId("run-answer")).getByRole("heading", { name: "Answer" }).parentElement!.textContent ?? "";
  expect(said.length).toBeGreaterThan(0);
  fireEvent.click(answer, { button: 0 });
  expect(screen.getByRole("heading", { name: "Answer" })).toHaveFocus();
  fireEvent.click(input, { button: 0 });
  const panel = await screen.findByTestId("agent-step-panel");
  expect(within(panel).getByRole("tab", { name: "Input" })).toHaveAttribute("aria-selected", "true");
});

test("a run that answered and then ran out of time says Answered and links to the answer the page shows", { timeout: 30_000 }, async () => {
  const fake = new FakeApi();
  const runId = fake.plantTraceRun({ status: "timed_out", limitHit: "max_run_time", steps: [{ type: "run.output.produced", payload: { answer: "Here is what I found." } }] });
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  await waitFor(() => expect(screen.getByTestId("run-status")).toHaveAttribute("data-run-status", "timed_out"), WAIT);
  await waitFor(() => expect(screen.getByTestId("run-answer")).toHaveTextContent("Here is what I found."), WAIT);
  const rows = screen.getByTestId("run-io-rows");
  expect(within(rows).getByTestId("run-io-result-value")).toHaveTextContent(/^Answered$/);
  expect(within(rows).queryByText(/No answer/)).toBeNull();
  expect(within(rows).getByTestId("run-io-result-link")).toHaveAttribute("href", "#run-answer-heading");
});

test("the Answer link from a chosen step that hides the main pane goes back to the run, then to the answer", { timeout: 30_000 }, async () => {
  const fake = new FakeApi();
  const runId = fake.plantRun({ outcome: "tools" });
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  await waitFor(() => expect(screen.getByTestId("run-status")).toHaveTextContent("Done"), WAIT);
  fireEvent.click(screen.getByTestId("run-io-input-link"), { button: 0 });
  await screen.findByTestId("agent-step-panel");
  expect(params().get("step")).not.toBeNull();
  // jsdom lays nothing out: the answer's heading has no box, as under 960 px with a step chosen.
  fireEvent.click(screen.getByTestId("run-io-result-link"), { button: 0 });
  await waitFor(() => expect(params().get("step")).toBeNull());
  await waitFor(() => expect(screen.getByRole("heading", { name: "Answer" })).toHaveFocus());
});

test("one line of a value: a message, a lone string, plain fields joined, secrets masked, long text cut", () => {
  expect(oneLine({ message: "  Hello\n  there " })).toBe("Hello there");
  expect(oneLine([{ subject: "Refund now" }])).toBe("Refund now");
  expect(oneLine({ body: { subject: "Refund now" } })).toBe("Refund now");
  expect(oneLine({ week: "2026-W51", currency: "EUR", rows: 3 })).toBe("week 2026-W51 · currency EUR · rows 3");
  expect(oneLine({ api_key: "abc", user: "x" })).not.toContain("abc");
  expect(oneLine("x".repeat(400))!.length).toBe(160);
  // The tooltip holds the whole line.
  expect(oneLine("x".repeat(400), TITLE_CHARS)).toBe("x".repeat(400));
  expect(oneLine(null)).toBeNull();
  expect(oneLine({})).toBeNull();
});

test("an empty value is said as such, not as something to open", () => {
  for (const empty of [null, undefined, "", " ", {}, [], [{}], { body: {} }]) expect(isEmptyValue(empty), JSON.stringify(empty)).toBe(true);
  for (const full of [0, false, "a", [1], { a: "b" }, [{ a: null, b: 2 }]]) expect(isEmptyValue(full), JSON.stringify(full)).toBe(false);
});

test("the rows in Spanish", async () => {
  const i18n = createI18n("es");
  i18n.addResourceBundle("es", "translation", words.es, true, true);
  render(
    <I18nextProvider i18n={i18n}>
      <RunIoRows input={{ value: "hola", link: { name: "intake", label: "Entrada: abrir el paso intake", href: "/x", onFollow: () => {}, testId: "l" } }} result={{ wait: "Aparece cuando termine notify" }} />
    </I18nextProvider>,
  );
  expect(screen.getByLabelText("Entrada y resultado de la ejecución")).toBeInTheDocument();
  expect(screen.getByText("Entrada")).toBeInTheDocument();
  expect(screen.getByText("Resultado")).toBeInTheDocument();
});
