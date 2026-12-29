// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { CircleCheck, FilePen } from "lucide-react";
import { useState } from "react";
import { describe, expect, test } from "vitest";
import { Segmented } from "./segmented";
import { SegmentedTabsList, SegmentedTabsTrigger, Tabs, TabsContent } from "./tabs";

function Target({ onPick }: { onPick?: (v: string) => void }) {
  const [value, setValue] = useState<"published" | "draft">("published");
  return (
    <Segmented
      label="Send to"
      data-testid="target"
      value={value}
      onValueChange={(v) => {
        setValue(v);
        onPick?.(v);
      }}
      options={[
        { value: "published", label: "Published v3", icon: CircleCheck },
        { value: "draft", label: "Draft", icon: FilePen },
      ]}
    />
  );
}

describe("Segmented", () => {
  test("is a named radio group whose checked radio is the value", async () => {
    render(<Target />);
    const group = screen.getByRole("radiogroup", { name: "Send to" });
    expect(group).toHaveAttribute("data-testid", "target");
    expect(screen.getByRole("radio", { name: "Published v3" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Draft" })).not.toBeChecked();
    expect(screen.getByRole("radio", { name: "Published v3" }).closest("label")).toHaveAttribute("data-checked");
    const result = await axe.run(group);
    expect(result.violations).toEqual([]);
  });

  test("a click or the arrow keys pick, and the caller hears the new value", async () => {
    const picked: string[] = [];
    render(<Target onPick={(v) => picked.push(v)} />);
    const user = userEvent.setup();
    await user.click(screen.getByText("Draft"));
    expect(screen.getByRole("radio", { name: "Draft" })).toBeChecked();
    await user.keyboard("{ArrowLeft}");
    expect(screen.getByRole("radio", { name: "Published v3" })).toBeChecked();
    expect(picked).toEqual(["draft", "published"]);
  });

  test("two groups on one page keep their own radios", () => {
    render(
      <>
        <Target />
        <Target />
      </>,
    );
    const [a, b] = screen.getAllByRole("radio", { name: "Published v3" });
    expect(a.getAttribute("name")).not.toBe(b.getAttribute("name"));
  });
});

describe("SegmentedTabsList: tabs drawn as a segmented control", () => {
  function Views() {
    const [tab, setTab] = useState("summary");
    return (
      <Tabs value={tab} onValueChange={setTab}>
        <SegmentedTabsList aria-label="This run">
          <SegmentedTabsTrigger value="summary">Summary</SegmentedTabsTrigger>
          <SegmentedTabsTrigger value="timeline">Timeline</SegmentedTabsTrigger>
          <SegmentedTabsTrigger value="logs">Logs</SegmentedTabsTrigger>
        </SegmentedTabsList>
        <TabsContent value="summary">The summary</TabsContent>
        <TabsContent value="timeline">The timeline</TabsContent>
        <TabsContent value="logs">The log</TabsContent>
      </Tabs>
    );
  }

  test("ARIA tabs with the segmented look: the chosen one is active, arrows move between them", async () => {
    const user = userEvent.setup();
    render(<Views />);
    const list = screen.getByRole("tablist", { name: "This run" });
    expect(list).toHaveClass("oaf-segmented", "oaf-segmented--tabs");
    const [summary, timeline] = screen.getAllByRole("tab");
    expect(summary).toHaveClass("oaf-segmented__item");
    expect(summary).toHaveAttribute("aria-selected", "true");
    expect(summary).toHaveAttribute("data-state", "active");
    expect(screen.getByRole("tabpanel")).toHaveTextContent("The summary");
    summary.focus();
    await user.keyboard("{ArrowRight}");
    expect(timeline).toHaveFocus();
    expect(timeline).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel")).toHaveTextContent("The timeline");
  });

  test("no axe violations", async () => {
    const { container } = render(<Views />);
    const result = await axe.run(container);
    expect(result.violations).toEqual([]);
  });
});
