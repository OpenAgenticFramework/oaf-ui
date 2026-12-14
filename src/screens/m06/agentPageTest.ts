// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Steps the agent page's tests share since it became a canvas with one right panel (slice C3a): the
 * former profile tabs are sections of the panel's Edit tab, and Unpublish, Copy, Delete and Export are
 * in the panel head's ⋯ menu.
 */
import { screen } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";

/** Opens a section of the Edit tab ("Configuration", "AI & Tools", "Memory", …), choosing Edit first when needed. */
export async function openSection(user: UserEvent, name: string): Promise<void> {
  if (!screen.queryByRole("tab", { name })) await user.click(await screen.findByRole("tab", { name: "Edit" }));
  await user.click(await screen.findByRole("tab", { name }));
}

/** Chooses an action of the ⋯ menu ("Copy", "Unpublish", "Delete", "Export"). */
export async function chooseAction(user: UserEvent, name: string): Promise<void> {
  await user.click(await screen.findByRole("button", { name: "More actions" }));
  await user.click(await screen.findByRole("menuitem", { name }));
}

/** The ⋯ menu's actions, read by opening it and closing it again. */
export async function menuActions(user: UserEvent): Promise<string[]> {
  const more = screen.queryByRole("button", { name: "More actions" });
  if (!more) return [];
  await user.click(more);
  const names = (await screen.findAllByRole("menuitem")).map((item) => item.textContent ?? "");
  await user.keyboard("{Escape}");
  return names;
}
