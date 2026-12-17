// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test, vi } from "vitest";
import { relativeTime, RunPicker, type RunPickerItem, type RunPickerLabels } from "./RunPicker";

const NOW = Date.parse("2026-12-16T12:00:00Z");
const LABELS: RunPickerLabels = {
  picker: "Run on the canvas",
  recent: "Recent runs",
  none: "No run (design)",
  noneShown: "Run: none",
  shown: (status, when) => `Run: ${status} · ${when}`,
  version: (v) => `v${v}`,
  test: "Test",
  notStarted: "not started",
  allRuns: "All runs",
  loading: "Reading runs…",
};
const RUNS: RunPickerItem[] = [
  { id: "run_3", status: "running", startedAt: "2026-12-16T11:59:30Z", version: 4, test: false },
  { id: "run_2", status: "succeeded", startedAt: "2026-12-16T11:57:00Z", version: 4, test: false },
  { id: "run_1", status: "failed", startedAt: "2026-12-16T09:00:00Z", version: null, test: true },
];

describe("RunPicker", () => {
  test("the trigger is a named combobox that reads the run shown: its status word and when", () => {
    render(<RunPicker runs={RUNS} value="run_2" onChange={() => undefined} labels={LABELS} now={NOW} />);
    const trigger = screen.getByRole("combobox", { name: "Run on the canvas Run: Done · 3 min. ago" });
    expect(trigger).toHaveAttribute("data-run", "run_2");
  });

  test("with no run drawn it says so", () => {
    render(<RunPicker runs={RUNS} value={null} onChange={() => undefined} labels={LABELS} now={NOW} />);
    expect(screen.getByRole("combobox")).toHaveAccessibleName("Run on the canvas Run: none");
  });

  test("the list: each recent run with its badge word, when and what it ran, then No run; a choice is heard", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<RunPicker runs={RUNS} value="run_2" onChange={onChange} labels={LABELS} now={NOW} />);
    await user.click(screen.getByRole("combobox"));
    const list = await screen.findByRole("listbox");
    const options = within(list).getAllByRole("option");
    expect(options.map((o) => o.textContent)).toEqual(["Working30 sec. ago · v4", "Done3 min. ago · v4", "Failed3 hr. ago · Test", "No run (design)"]);
    expect(within(list).getByRole("option", { name: /Done/ })).toHaveAttribute("aria-selected", "true");
    // Each badge carries its state, so the word is never the colour alone.
    expect(options[2].querySelector('[data-state="failed"]')).not.toBeNull();
    await user.click(within(list).getByRole("option", { name: /Working/ }));
    expect(onChange).toHaveBeenLastCalledWith("run_3");
  });

  test("by keyboard alone: open, move, choose No run, and focus is back on the trigger", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<RunPicker runs={RUNS} value="run_3" onChange={onChange} labels={LABELS} now={NOW} />);
    const trigger = screen.getByRole("combobox");
    trigger.focus();
    await user.keyboard("{Enter}");
    await screen.findByRole("listbox");
    await user.keyboard("{End}{Enter}");
    expect(onChange).toHaveBeenLastCalledWith(null);
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(trigger).toHaveFocus();
  });

  test("All runs is a button beside the list, shown only when the page gives it", async () => {
    const user = userEvent.setup();
    const onAllRuns = vi.fn();
    const { rerender } = render(<RunPicker runs={RUNS} value={null} onChange={() => undefined} labels={LABELS} now={NOW} />);
    expect(screen.queryByRole("button", { name: "All runs" })).toBeNull();
    rerender(<RunPicker runs={RUNS} value={null} onChange={() => undefined} onAllRuns={onAllRuns} labels={LABELS} now={NOW} />);
    await user.click(screen.getByRole("button", { name: "All runs" }));
    expect(onAllRuns).toHaveBeenCalledOnce();
  });

  test("relative times take the largest unit that fits, in the language given", () => {
    expect(relativeTime("2026-12-16T11:59:50Z", NOW, "en")).toBe("10 sec. ago");
    expect(relativeTime("2026-12-16T11:00:00Z", NOW, "en")).toBe("1 hr. ago");
    expect(relativeTime("2026-12-14T12:00:00Z", NOW, "en")).toBe("2 days ago");
    expect(relativeTime("2026-12-16T11:55:00Z", NOW, "es")).toBe("hace 5 min");
  });
});
