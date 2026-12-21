// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** A menu item that cannot be chosen now says why (the DisabledReason rule), and stays in the keyboard path. */
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "./menu";

function Actions({ onDelete, onCopy, reason }: { onDelete(): void; onCopy(): void; reason?: string }) {
  return (
    <Menu>
      <MenuTrigger>Actions</MenuTrigger>
      <MenuContent>
        <MenuItem onSelect={onCopy}>Copy</MenuItem>
        <MenuItem onSelect={onDelete} disabledReason={reason}>
          Delete
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}

test("a blocked item is aria-disabled, described by its reason with a lock, and choosing it does nothing", async () => {
  const user = userEvent.setup();
  const onDelete = vi.fn();
  render(<Actions onDelete={onDelete} onCopy={vi.fn()} reason="A run is using it." />);
  await user.click(screen.getByRole("button", { name: "Actions" }));
  const item = await screen.findByRole("menuitem", { name: "Delete" });
  expect(item).toHaveAttribute("aria-disabled", "true");
  expect(item).toHaveAccessibleDescription("A run is using it.");
  expect(item).not.toHaveAttribute("data-disabled");
  expect(item.querySelector("[data-lock]")).toHaveClass("text-blocked");
  await user.click(item);
  expect(onDelete).not.toHaveBeenCalled();
  // The menu stays open, and the lock shakes once.
  expect(screen.getByRole("menuitem", { name: "Delete" })).toBeVisible();
  expect(item.querySelector("[data-lock]")).toHaveClass("fb-shake-once");
});

test("the keyboard reaches a blocked item (a native disabled one it skips)", async () => {
  const user = userEvent.setup();
  render(<Actions onDelete={vi.fn()} onCopy={vi.fn()} reason="A run is using it." />);
  await user.click(screen.getByRole("button", { name: "Actions" }));
  await screen.findByRole("menuitem", { name: "Copy" });
  await user.keyboard("{ArrowDown}");
  await user.keyboard("{ArrowDown}");
  expect(screen.getByRole("menuitem", { name: "Delete" })).toHaveFocus();
});

test("without a reason the item acts as before", async () => {
  const user = userEvent.setup();
  const onDelete = vi.fn();
  render(<Actions onDelete={onDelete} onCopy={vi.fn()} />);
  await user.click(screen.getByRole("button", { name: "Actions" }));
  const item = await screen.findByRole("menuitem", { name: "Delete" });
  expect(item).not.toHaveAttribute("aria-disabled");
  expect(item).not.toHaveAttribute("aria-describedby");
  await user.click(item);
  expect(onDelete).toHaveBeenCalledOnce();
});
