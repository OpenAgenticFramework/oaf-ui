// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The one look for "the assistant is working" (feedback states, working A): activity tone, a turning
 * spinner, the gerund and moving dots, a polite status; and the builder's line under the diagram, which
 * says the assistant is at work (never "Saving") and draws its check when the draft is saved.
 */
import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { AssistantWorking, AssistantWorkingMark, BuilderStateLine } from "./AssistantWorking";

test("the working line: activity tone, spinner, the gerund with dots, a polite status", () => {
  render(<AssistantWorking />);
  const line = screen.getByRole("status");
  expect(line).toHaveClass("text-activity");
  expect(line).not.toHaveClass("text-accent");
  expect(screen.getByText("The assistant is working")).toBeInTheDocument();
  expect(line.querySelector("[data-spinner]")).toHaveClass("fb-spin", "motion-reduce:hidden");
  // Under reduced motion a still dashed circle stands in its place (a different shape).
  expect(line.querySelector("[data-static-twin]")).toHaveClass("hidden", "motion-reduce:inline");
  expect(line.querySelector("[data-thinking-dots]")).toHaveAttribute("aria-hidden", "true");
});

test("a sentence has no dots, and a line inside a region that speaks is not a second status", () => {
  render(
    <AssistantWorking gerund={false} role={null}>
      The assistant is changing the draft.
    </AssistantWorking>,
  );
  expect(screen.queryByRole("status")).toBeNull();
  const line = screen.getByText("The assistant is changing the draft.").closest("p")!;
  expect(line.querySelector("[data-thinking-dots]")).toBeNull();
  expect(line.querySelector("[data-spinner]")).toHaveClass("fb-spin");
});

test("the empty canvas's mark turns in the activity tone and is decoration", () => {
  const { container } = render(<AssistantWorkingMark />);
  const mark = container.querySelector("[data-spinner]")!;
  expect(mark).toHaveAttribute("aria-hidden", "true");
  expect(mark).toHaveClass("size-8", "fb-spin");
  expect(mark.parentElement).toHaveClass("text-activity");
  expect(container.querySelector("[data-static-twin]")).toHaveAttribute("aria-hidden", "true");
});

test("the builder's line: working and publishing in activity, then saved in success with the check drawn in", () => {
  const { rerender } = render(<BuilderStateLine state="working" />);
  const line = screen.getByTestId("save-state");
  expect(line).toHaveAttribute("role", "status");
  expect(line).toHaveAttribute("data-state", "working");
  expect(line).toHaveTextContent(/^The assistant is working/);
  expect(line).not.toHaveTextContent(/Saving/);
  expect(line).toHaveClass("text-activity");

  rerender(<BuilderStateLine state="publishing" />);
  expect(screen.getByTestId("save-state")).toBe(line);
  expect(line).toHaveTextContent(/^Publishing/);
  expect(line.querySelector("[data-thinking-dots]")).not.toBeNull();

  rerender(<BuilderStateLine state="saved" />);
  // The same live region, now success, its check drawing in once.
  expect(screen.getByTestId("save-state")).toBe(line);
  expect(line).toHaveTextContent("All changes saved");
  expect(line).toHaveClass("text-success", "fb-enter");
  expect(line.querySelector("[data-draw-icon]")).toHaveClass("fb-draw");
  expect(line.querySelector("[data-thinking-dots]")).toBeNull();
});

test("a page opened on a saved draft shows the check still, not drawing", () => {
  render(<BuilderStateLine state="saved" />);
  const line = screen.getByTestId("save-state");
  expect(line).toHaveTextContent("All changes saved");
  expect(line.querySelector("[data-draw-icon]")).toBeNull();
  expect(line).not.toHaveClass("fb-enter");
});
