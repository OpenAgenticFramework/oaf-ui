// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The chat while its run waits on a card (OpenAgenticFramework#779): Send stays held, because the
 * assistant reads nothing new until the card is answered, so the chat says how to get out of it.
 */
import { screen } from "@testing-library/react";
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
