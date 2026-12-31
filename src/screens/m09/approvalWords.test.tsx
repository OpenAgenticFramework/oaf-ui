// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * A publish request the assistant made, read where a person decides on it (oaf-ui#169): the request's
 * own page, the card on the run page and the page opened from an email link say its latest test run in
 * words and its change by field, as the builder's card does (oaf-ui#141), never the raw run id, the ISO
 * date or the service's lines cut off sideways. The platform's own text stays behind Details.
 */
import { screen, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderScreen, renderSignedIn } from "../harness";
import ApprovalLinkPage from "../m13/ApprovalLinkPage";
import { PendingActionById } from "./PendingActionInline";
import { PendingActionPage } from "./PendingActions";

const TEST_RUN = "run_01a27bde845973f6a6e72cb17b5081b8";

function plantPublish(fake: FakeApi): string {
  const ended = new Date(Date.now() - 5 * 60_000).toISOString();
  return fake.plantPendingAction({
    kind: "assistant_change",
    subject: "Publish Invoice reader",
    description: `Publish this agent at revision 2.\n\nLatest test run: ${TEST_RUN}, succeeded, ended ${ended}.`,
    change_diff: ['name: null -> "Invoice reader"', 'prompt: "Read invoices." -> "Read invoices and file each one under its supplier, with the total and the due date."'].join("\n"),
  });
}

/** What `place` says in words: its text, leaving out the Details it folds the platform's text into. */
function wordsOf(place: HTMLElement): string {
  const copy = place.cloneNode(true) as HTMLElement;
  for (const details of copy.querySelectorAll('[data-testid="request-details"]')) details.remove();
  return copy.textContent ?? "";
}

function expectInWords(place: HTMLElement) {
  expect(within(place).getByTestId("pending-description")).toHaveTextContent("Publish this agent at revision 2.");
  const line = within(place).getByTestId("approval-latest-test");
  expect(line).toHaveTextContent("Latest test run, ended 5 min. ago:");
  expect(line).toHaveTextContent("Done");
  const testRun = within(line).getByRole("link", { name: "Open the test run" });
  expect(testRun).toHaveAttribute("href", `/runs/${TEST_RUN}`);
  // It stands alone after the badge: the 44 px region of a control (TOKENS.md "Sizes").
  expect(testRun).toHaveClass("hit-target");
  // The id and the ISO date are only in the platform's text, behind Details.
  expect(wordsOf(place)).not.toContain("run_01a27bde");
  expect(wordsOf(place)).not.toMatch(/\d{4}-\d{2}-\d{2}T/);
  expect(within(place).getByTestId("request-details")).toHaveTextContent(TEST_RUN);
  // The change by field, as it was and as it will be: no sideways-scrolling block of the service's lines.
  const change = within(place).getByTestId("pending-diff");
  expect(change.querySelector("pre")).toBeNull();
  expect(change).toHaveTextContent("Instructions");
  expect(change).toHaveTextContent("Before: Read invoices.");
  expect(change).toHaveTextContent("Now: Read invoices and file each one under its supplier, with the total and the due date.");
}

test("the request's page says its latest test run and its change in words", async () => {
  const fake = new FakeApi();
  const actionId = plantPublish(fake);
  await renderSignedIn(fake, () => <PendingActionPage actionId={actionId} />);
  await screen.findByTestId("approval-latest-test");
  expectInWords(document.body);
});

test("the card on the run page says its latest test run and its change in words", async () => {
  const fake = new FakeApi();
  const actionId = plantPublish(fake);
  await renderSignedIn(fake, () => <PendingActionById actionId={actionId} />);
  expectInWords(await screen.findByTestId("pending-inline"));
});

test("the page opened from an email link says its latest test run and its change in words", async () => {
  const fake = new FakeApi();
  const actionId = plantPublish(fake);
  const credential = fake.issueApprovalLink(actionId);
  renderScreen(fake, (session) => <ApprovalLinkPage actionId={actionId} credential={credential} session={session} />);
  await screen.findByTestId("approval-latest-test");
  expectInWords(document.body);
});
