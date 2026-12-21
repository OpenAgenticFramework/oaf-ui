// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The Memory tab's feedback states: an agent with no notes and no conversations shows the empty box
 * for each (the teal tile, a title and what will appear there), never a bare line.
 */
import { screen, within } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import type { Agent } from "./agents";
import { MemoryTab } from "./NotesPanel";

afterEach(() => window.history.pushState(null, "", "/"));

test("no notes and no conversations: each list says so in the empty box, with what will appear there", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Support bot", memory: true });
  const row = fake.agents.find((a) => a.id === agent.id) as Agent;
  await renderSignedIn(fake, () => <MemoryTab agent={row} version={undefined} memberNames={undefined} />);
  const notes = (await screen.findByRole("heading", { level: 2, name: "No notes yet." })).closest("section")!;
  expect(within(notes).getByText("The notes this agent keeps while it works appear here, so its later runs can use them.")).toBeVisible();
  const threads = (await screen.findByRole("heading", { level: 2, name: "No conversations yet." })).closest("section")!;
  expect(within(threads).getByText("Each conversation with this agent appears here once it starts.")).toBeVisible();
  // The box's mark is decoration: the words carry the meaning.
  expect(notes.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
});
