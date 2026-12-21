// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The builder's panes as tabs below 1280px (OpenAgenticFramework#654). jsdom draws no layout, so
 * this checks what decides it: which pane carries the class that hides it below `xl`, the tab row's
 * state and keys, and the badge for a waiting card. The widths are measured in `e2e/layout.spec.ts`.
 */
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { showPane, SplitPanes } from "./SplitPanes";

const labels = { chat: "Conversation", log: "What the assistant did", main: "The agent" };
const hidden = (name: string) => document.querySelector(`[data-pane="${name}"]`)!.classList.contains("max-xl:hidden");

function draw(waiting?: { count: number; label: string }) {
  return render(<SplitPanes labels={labels} waiting={waiting} chat={<p>chat</p>} log={<p>log</p>} main={<p>main</p>} />);
}

test("one pane at a time below xl, the chat first, and every pane stays mounted", async () => {
  draw();
  expect(screen.getByRole("tab", { name: "Conversation" })).toHaveAttribute("aria-selected", "true");
  expect([hidden("chat"), hidden("log"), hidden("main")]).toEqual([false, true, true]);
  await userEvent.click(screen.getByRole("tab", { name: "The agent" }));
  expect([hidden("chat"), hidden("log"), hidden("main")]).toEqual([true, true, false]);
  for (const text of ["chat", "log", "main"]) expect(screen.getByText(text)).toBeInTheDocument();
  // Each tab names the region it shows.
  expect(screen.getByRole("tab", { name: "The agent" })).toHaveAttribute("aria-controls", document.querySelector('[data-pane="main"]')!.id);
});

test("the arrow keys move between tabs and take the focus with them", async () => {
  draw();
  screen.getByRole("tab", { name: "Conversation" }).focus();
  await userEvent.keyboard("{ArrowLeft}");
  expect(screen.getByRole("tab", { name: "The agent" })).toHaveFocus();
  expect(hidden("main")).toBe(false);
  await userEvent.keyboard("{ArrowRight}");
  expect(screen.getByRole("tab", { name: "Conversation" })).toHaveFocus();
});

test("a waiting card badges the third tab, and none shows without one", () => {
  const { rerender } = draw({ count: 0, label: "0 requests waiting for you" });
  expect(screen.queryByTestId("split-tab-badge")).toBeNull();
  rerender(<SplitPanes labels={labels} waiting={{ count: 2, label: "2 requests waiting for you" }} chat={null} log={null} main={null} />);
  expect(screen.getByTestId("split-tab-badge")).toHaveTextContent("2");
  expect(screen.getByRole("tab", { name: /The agent.*2 requests waiting for you/ })).toBeInTheDocument();
});

test("showPane brings a pane on screen before its caller focuses inside it", () => {
  draw();
  act(() => showPane("log"));
  expect(hidden("log")).toBe(false);
  expect(screen.getByRole("tab", { name: "What the assistant did" })).toHaveAttribute("aria-selected", "true");
});

test("a tab is 32 px on one line and keeps its 6 px of vertical padding when its label wraps", () => {
  // jsdom draws no layout; the heights are measured in Chromium (see the pull request). Padding is a
  // 4 px step plus a 2 px transparent border, so a wrapped label grows by its own height, not less.
  draw();
  const tab = screen.getByRole("tab", { name: "Conversation" });
  expect(tab).toHaveClass("py-1", "border-y-2", "border-transparent");
  expect(tab.className).not.toMatch(/min-h-8|py-1\.5/);
});
