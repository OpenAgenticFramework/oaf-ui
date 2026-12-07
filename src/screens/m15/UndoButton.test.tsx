// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import type { Change } from "./BuilderLog";
import { UndoButton } from "./UndoButton";

const change: Change = {
  id: "chg_1",
  conversation_id: "asc_1",
  created_at: "2026-11-19T00:00:00Z",
  operation_id: "updateAgentDraft",
  request_id: "req_1",
  reversing_call: { operation_id: "updateAgentDraft", target_kind: "agent", target_id: "agt_1", if_match: 2, body: { prompt: "" } },
  revision_after: 2,
  state: "applied",
  target_id: "agt_1",
  target_kind: "agent",
  undoable: true,
};

test("a superseded undo says changed since, offers to ask, and leaves the change applied", async () => {
  const fake = new FakeApi();
  fake.failNext("POST", "/v1/assistant/changes/chg_1/undo", 409, "assistant.change_superseded");
  const onAsk = vi.fn();
  const onUndone = vi.fn();
  await renderSignedIn(fake, () => <UndoButton change={change} what="Changed the agent's settings" onUndone={onUndone} onAsk={onAsk} />);
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: "Undo" }));
  expect(await screen.findByText("Changed since — can't undo")).toBeVisible();
  // The refusal is the answer, not an error to show, and the change was not reported undone.
  expect(screen.queryByRole("alert")).toBeNull();
  expect(onUndone).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "Ask the assistant to change it" }));
  expect(onAsk).toHaveBeenCalledWith(expect.stringContaining('"Changed the agent\'s settings"'));
});

test("a change the log already reports as superseded offers no Undo", async () => {
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <UndoButton change={{ ...change, undoable: false }} what="Changed the agent's settings" onUndone={() => {}} onAsk={() => {}} />);
  expect(await screen.findByText("Changed since — can't undo")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
  expect(fake.requests.filter((r) => r.path.endsWith("/undo"))).toEqual([]);
});

test("any other refusal is shown by its key, and Undo stays offered", async () => {
  const fake = new FakeApi();
  fake.failNext("POST", "/v1/assistant/changes/chg_1/undo", 404, "assistant.change_not_found");
  await renderSignedIn(fake, () => <UndoButton change={change} what="x" onUndone={() => {}} onAsk={() => {}} />);
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: "Undo" }));
  expect(await screen.findByRole("alert")).toBeVisible();
  expect(screen.getByRole("button", { name: "Undo" })).toBeVisible();
});
