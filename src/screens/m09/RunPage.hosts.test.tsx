// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The sites a run could not open (oaf-ui#222, OpenAgenticFramework#55): one plain line near the answer
 * for the refused ones and one for the denied ones, the run still Done; nothing when there are none.
 */
import { screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import RunPage from "./RunPage";

const POLL = 5;

function endedRun(fake: FakeApi, hosts: { refused?: string[]; denied?: string[] }) {
  const runId = fake.plantRun({ outcome: "succeeded", ended: true });
  const run = fake.runs.get(runId)!.run;
  run.refused_hosts = hosts.refused ?? [];
  run.denied_hosts = hosts.denied ?? [];
  return runId;
}

test("a run that could not open sites says which, and stays succeeded", async () => {
  const fake = new FakeApi();
  const runId = endedRun(fake, { refused: ["a.com", "b.org", "c.io"], denied: ["mistral.ai"] });
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);

  expect(await screen.findByTestId("run-hosts-refused")).toHaveTextContent("Could not open 3 sites: a.com, b.org, c.io");
  expect(screen.getByTestId("run-hosts-denied")).toHaveTextContent("Denied when asked, 1 site: mistral.ai");
  // Near the answer, and not a failure: the run is Done and nothing is said as an alert.
  const answer = await screen.findByTestId("run-answer");
  expect(answer.compareDocumentPosition(screen.getByTestId("run-hosts-not-opened")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(document.querySelector("[data-run-status]")).toHaveAttribute("data-run-status", "succeeded");
  expect(screen.queryByTestId("run-failure")).toBeNull();
  expect(screen.queryByRole("alert")).toBeNull();
});

test("one refused site reads in the singular, and no denied line is drawn", async () => {
  const fake = new FakeApi();
  const runId = endedRun(fake, { refused: ["a.com"] });
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);

  expect(await screen.findByTestId("run-hosts-refused")).toHaveTextContent("Could not open 1 site: a.com");
  expect(screen.queryByTestId("run-hosts-denied")).toBeNull();
});

test("a run that opened every site it tried has no such line, even when the lists are omitted", async () => {
  const fake = new FakeApi();
  const runId = endedRun(fake, {});
  // The service omits both when empty.
  const run: { refused_hosts?: string[]; denied_hosts?: string[] } = fake.runs.get(runId)!.run;
  delete run.refused_hosts;
  delete run.denied_hosts;
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);

  await screen.findByTestId("run-answer");
  expect(screen.queryByTestId("run-hosts-not-opened")).toBeNull();
});
