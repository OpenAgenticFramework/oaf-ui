// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** PushList (agent-detail-4): one grouped list whose rows push a page in place; Back returns to the row. */
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { Brain, Cpu } from "lucide-react";
import { useState } from "react";
import { describe, expect, test } from "vitest";
import { PushedHead, PushList, pushRowId } from "./PushList";

const ITEMS = [
  { id: "ai", label: "AI & Tools", summary: "lfm3:latest · web.fetch", icon: Cpu },
  { id: "memory", label: "Memory", summary: "No memory", icon: Brain },
];

function Sections() {
  const [open, setOpen] = useState<string | null>(null);
  if (open)
    return (
      <section aria-labelledby="title">
        <PushedHead back="Sections" title={ITEMS.find((i) => i.id === open)!.label} titleId="title" onBack={() => setOpen(null)} />
      </section>
    );
  return <PushList id="sections" label="Edit sections" items={ITEMS} onOpen={setOpen} />;
}

describe("PushList", () => {
  test("each_row_is_named_by_its_label_and_described_by_its_summary", async () => {
    render(<Sections />);
    const list = screen.getByRole("list", { name: "Edit sections" });
    const row = within(list).getByRole("button", { name: "AI & Tools" });
    expect(row).toHaveAccessibleDescription("lfm3:latest · web.fetch");
    expect(row.id).toBe(pushRowId("sections", "ai"));
    // The button's ::after covers its row, which is at least 44 px tall (pushList.css).
    expect(row.closest("li")).toHaveClass("oaf-pushlist__item");
    expect((await axe.run(list)).violations).toEqual([]);
  });

  test("a_row_pushes_its_page_with_back_and_a_title", async () => {
    const user = userEvent.setup();
    render(<Sections />);
    await user.click(screen.getByRole("button", { name: "Memory" }));
    expect(screen.queryByRole("list", { name: "Edit sections" })).toBeNull();
    expect(screen.getByRole("region", { name: "Memory" })).toBeVisible();
    expect(screen.getByRole("heading", { level: 2, name: "Memory" })).toHaveAttribute("tabindex", "-1");
    await user.click(screen.getByRole("button", { name: "Sections" }));
    expect(screen.getByRole("list", { name: "Edit sections" })).toBeVisible();
  });
});
