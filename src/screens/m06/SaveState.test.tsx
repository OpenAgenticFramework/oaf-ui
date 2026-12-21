// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * What autosave says (feedback states, saving A): Saving in the activity tone with moving dots, Saved in
 * success with its check drawn in when the save lands, Offline in the offline look, a change to confirm
 * in the solid Needs you look; the conflict and the kept edits as notices.
 */
import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { addCatalogue } from "../../i18n/lazy";
import agentPageWords from "../../i18n/lazy/agentPage.json";
import type { ApiErrorBody } from "../../api/errors";
import { KeptEdits, SaveIndicator } from "./SaveState";
import type { SaveStatus } from "./autosave";

addCatalogue(agentPageWords);

const error = { error: { code: "x", message: "x", message_key: "x", details: {}, request_id: "r" } } as unknown as ApiErrorBody;

function indicator(status: SaveStatus) {
  return <SaveIndicator status={status} idle="Draft, not published" holderName={null} />;
}

test("Saving turns in the activity tone, with the gerund and moving dots", () => {
  render(indicator({ kind: "saving" }));
  const state = screen.getByTestId("save-state");
  expect(state).toHaveAttribute("role", "status");
  expect(state).toHaveClass("text-activity");
  expect(state).toHaveTextContent(/^Saving/);
  expect(state.querySelector("[data-spinner]")).toHaveClass("fb-spin");
  expect(state.querySelector("[data-static-twin]")).toHaveClass("motion-reduce:inline");
  expect(state.querySelector("[data-thinking-dots]")).not.toBeNull();
});

test("Saved arrives in success with its check drawn in; opened already saved it stays still", () => {
  const { rerender } = render(indicator({ kind: "saving" }));
  rerender(indicator({ kind: "saved", at: Date.now() }));
  const state = screen.getByTestId("save-state");
  expect(state).toHaveClass("text-success", "fb-enter");
  expect(state).toHaveTextContent("All changes saved");
  expect(state.querySelector("[data-draw-icon]")).toHaveClass("fb-draw");
  expect(state.querySelector("[data-thinking-dots]")).toBeNull();

  rerender(<div key="again">{indicator({ kind: "saved", at: Date.now() })}</div>);
  expect(screen.getByTestId("save-state").querySelector("[data-draw-icon]")).toBeNull();
});

test("offline is the offline look: amber, the crossed-out cloud, the words", () => {
  render(indicator({ kind: "offline", attempt: 1, error }));
  const state = screen.getByTestId("save-state");
  expect(state).toHaveClass("text-offline");
  expect(state).toHaveTextContent("Offline, will retry");
  expect(state.querySelector("svg")).not.toBeNull();
});

test("a change to confirm is the solid Needs you look with its attention ring", () => {
  render(indicator({ kind: "needs_confirmation", error }));
  const state = screen.getByTestId("save-state");
  expect(state).toHaveClass("bg-needs-you", "text-fg-on-needs-you", "fb-ring-attention");
  expect(state).toHaveTextContent("Needs you");
});

test("kept edits are an urgent error notice with their actions", () => {
  render(<KeptEdits holder={null} change={{ prompt: "x" }} canSave={false} onSave={() => undefined} onDiscard={() => undefined} />);
  const kept = screen.getByTestId("kept-edits");
  expect(kept).toHaveAttribute("role", "alert");
  expect(kept).toHaveAttribute("data-tone", "danger");
  expect(screen.getByRole("button", { name: "Discard my changes" })).toBeVisible();
});
