// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The chat while its run waits on a card (OpenAgenticFramework#779): Send stays held, because the
 * assistant reads nothing new until the card is answered, so the chat says how to get out of it.
 */
import { fireEvent, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import type { PendingAction } from "../m09/PendingActions";
import { WaitingForYou } from "./WaitingForYou";

const publish = {
  id: "pa_1",
  kind: "assistant_change",
  status: "open",
  subject: "Publish this workflow: News",
  description: null,
  change_diff: null,
  confirms: { operation_id: "publishWorkflow", target_kind: "workflow", target_id: "wf_1", revision: 3 },
} as unknown as PendingAction;

test("the chat says a message is read only after the card is answered, and that rejecting it is the way to ask something else", async () => {
  await renderSignedIn(new FakeApi(), () => <WaitingForYou actions={[publish]} />);
  const waiting = await screen.findByTestId("waiting-for-you");
  expect(waiting).toHaveTextContent("Waiting for you:");
  expect(waiting).toHaveTextContent("The assistant reads a new message only after you answer. To ask it something else first, reject the request.");
});

test("each request is marked with the solid Needs you look, whose ring stops once seen", async () => {
  await renderSignedIn(new FakeApi(), () => <WaitingForYou actions={[publish]} />);
  const waiting = await screen.findByTestId("waiting-for-you");
  const pill = waiting.querySelector("[data-state='waiting_for_person']")!;
  expect(pill).toHaveTextContent("Needs you");
  expect(pill).toHaveClass("bg-needs-you", "text-fg-on-needs-you", "fb-ring-attention");
  expect(pill.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  expect(pill).not.toHaveAttribute("data-seen");
  fireEvent.pointerEnter(pill);
  expect(pill).toHaveAttribute("data-seen");
});
