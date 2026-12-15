// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { CircleCheck, FilePen } from "lucide-react";
import { useState } from "react";
import { describe, expect, test } from "vitest";
import { Segmented } from "./segmented";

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
