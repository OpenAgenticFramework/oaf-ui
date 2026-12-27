// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * A menu item that cannot be chosen now says why (the DisabledReason rule), and stays in the keyboard path.
 * DS-3: the chosen option of a menu shows a mark the eye can find (HIG `menus.md › Toggled items`), and its
 * state is in the accessibility tree (`aria-checked`), not in the mark.
 */
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { expect, test, vi } from "vitest";
import { Menu, MenuCheckboxItem, MenuContent, MenuItem, MenuRadioGroup, MenuRadioItem, MenuTrigger } from "./menu";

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

function Radios() {
  const [value, setValue] = useState("dark");
  return (
    <Menu>
      <MenuTrigger>Open</MenuTrigger>
      <MenuContent>
        <MenuRadioGroup value={value} onValueChange={setValue}>
          <MenuRadioItem value="light">Light</MenuRadioItem>
          <MenuRadioItem value="dark">Dark</MenuRadioItem>
        </MenuRadioGroup>
      </MenuContent>
    </Menu>
  );
}

const markOf = (item: HTMLElement) => item.querySelector("svg[data-selected-mark]");

test("the chosen radio item carries the check at the small icon size, and aria-checked says so", async () => {
  const user = userEvent.setup();
  render(<Radios />);
  await user.click(screen.getByRole("button", { name: "Open" }));
  const dark = screen.getByRole("menuitemradio", { name: "Dark" });
  const light = screen.getByRole("menuitemradio", { name: "Light" });
  expect(dark).toHaveAttribute("aria-checked", "true");
  expect(light).toHaveAttribute("aria-checked", "false");
  const mark = markOf(dark);
  expect(mark).not.toBeNull();
  expect(mark).toHaveAttribute("aria-hidden", "true");
  expect(mark).toHaveClass("size-icon-sm");
  expect(markOf(light)).toBeNull();

  await user.click(light);
  await user.click(screen.getByRole("button", { name: "Open" }));
  expect(screen.getByRole("menuitemradio", { name: "Light" })).toHaveAttribute("aria-checked", "true");
  expect(markOf(screen.getByRole("menuitemradio", { name: "Light" }))).not.toBeNull();
  expect(markOf(screen.getByRole("menuitemradio", { name: "Dark" }))).toBeNull();
});

test("a checkbox item carries the check only while on", async () => {
  function Check() {
    const [on, setOn] = useState(false);
    return (
      <Menu>
        <MenuTrigger>Open</MenuTrigger>
        <MenuContent>
          <MenuCheckboxItem checked={on} onCheckedChange={setOn}>
            Wrap lines
          </MenuCheckboxItem>
        </MenuContent>
      </Menu>
    );
  }
  const user = userEvent.setup();
  render(<Check />);
  await user.click(screen.getByRole("button", { name: "Open" }));
  const item = screen.getByRole("menuitemcheckbox", { name: "Wrap lines" });
  expect(item).toHaveAttribute("aria-checked", "false");
  expect(markOf(item)).toBeNull();
  await user.click(item);
  await user.click(screen.getByRole("button", { name: "Open" }));
  const on = screen.getByRole("menuitemcheckbox", { name: "Wrap lines" });
  expect(on).toHaveAttribute("aria-checked", "true");
  expect(markOf(on)).not.toBeNull();
});
