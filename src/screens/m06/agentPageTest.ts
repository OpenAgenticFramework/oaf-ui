// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Steps the agent page's tests share since it became a canvas with one right panel (slice C3a): the
 * former profile tabs are sections of the panel's Edit tab, and Unpublish, Copy, Delete and Export are
 * in the panel head's ⋯ menu.
 */
import { screen, waitFor, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
import { expect, vi } from "vitest";
import type { FakeApi } from "../../api/fake";
// The profile loads these behind `lazy()`. Imported here, they are compiled while a test file is
// collected, not inside its first test's 5 s budget (a full suite's load makes that compile several
// times slower than alone); the profile's own `import()` then finds them ready. A test file of the
// agent page imports this module, so it gets them without listing them.
import "./AgentTestsPanel";
import "./DraftActions";
import "./OutputSection";
import "./TriggersAndApi";
import "./VersionsPanel";
import "../m15/ChangeWithAssistant";
import "../portability/ExportOne";

/**
 * **A test of the agent page gets 20 s, not 5.** One of them is dozens of steps over the whole page (a
 * canvas, a panel, every section, StrictMode's second render), 1–2.4 s alone on a quiet machine, and a
 * full suite runs a hundred files at once: the same test took 3–5 s there and, on a busier host, more.
 * Timing out is not a finding about the page; a test that hangs still fails, only later. Importing this
 * module (every test file of the page does, for its steps) sets it for that file.
 */
vi.setConfig({ testTimeout: 20_000 });

/**
 * Types `text` into `field` the way a paste does: one event, one render. `user.type` sends a key at a
 * time and each key re-renders the whole profile (StrictMode doubles it), which is what made the
 * agent page's tests slow under load. Use it for a field whose content, not its typing, is under test.
 */
export async function fillIn(user: UserEvent, field: HTMLElement, text: string): Promise<void> {
  await user.clear(field);
  await user.click(field);
  if (text !== "") await user.paste(text);
}

/**
 * The Edit tab's list of sections (agent-detail-4: one grouped list, each row pushes its section): chooses Edit
 * first when needed, and goes Back from a section already pushed.
 */
export async function sectionList(user: UserEvent): Promise<HTMLElement> {
  const list = () => screen.queryByRole("list", { name: "Edit sections" });
  const back = () => screen.queryByRole("button", { name: "Sections" });
  if (list()) return list()!;
  if (!back()) await user.click(await screen.findByRole("tab", { name: "Edit" }));
  if (list()) return list()!;
  await user.click(await screen.findByRole("button", { name: "Sections" }));
  return screen.findByRole("list", { name: "Edit sections" });
}

/**
 * Opens a tab of the panel ("Chat", "Runs", …) or a section of the Edit tab ("Configuration", "AI & Tools",
 * "Memory", …): Edit first when needed, then the section's row, which pushes it in the panel.
 */
export async function openSection(user: UserEvent, name: string): Promise<void> {
  // The panel's views first: until they are drawn, a view's tab and the Edit list are both missing.
  await screen.findAllByRole("tab");
  const tab = screen.queryByRole("tab", { name });
  if (tab) {
    await user.click(tab);
    return;
  }
  const pushedTitle = () => screen.queryAllByRole("heading", { level: 2, name }).find((h) => h.classList.contains("oaf-pushed-head__title"));
  if (pushedTitle()) return;
  await user.click(within(await sectionList(user)).getByRole("button", { name }));
  await waitFor(() => expect(pushedTitle()).toBeDefined());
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

/**
 * **Autosave in a test** (slice C3b): a short pause rather than 800 ms, and quick lock timers. Spread into
 * the profile's props (`{...AUTOSAVE}`); a file's own `FAST` may add to it.
 */
export const AUTOSAVE = { autosaveMs: 15 };

/** Waits until the agent page's save state says everything this person changed is written. */
export async function allSaved(): Promise<void> {
  await waitFor(() => {
    const now = screen.getByTestId("save-state");
    // Names the state it is in instead, so a test stuck in "conflict" or "offline" says so.
    expect(`${now.getAttribute("data-state")}: ${now.textContent}`).toMatch(/^saved: /);
  });
}

/**
 * What autosave wrote to the agent, every `PATCH` merged in order: one change may take more than one
 * write (a field left, then the pause after the next), and a test cares what reached the draft.
 */
export function savedChange(fake: FakeApi, agentId: string): Record<string, unknown> {
  return Object.assign({}, ...fake.requestsTo(`/v1/agents/${agentId}`, "PATCH").map((r) => r.body as Record<string, unknown>));
}

/**
 * Publishes from the agent page: Publish opens the one step that says what gets published, and its
 * own Publish confirms it (oaf-ui#145, N6). Answers the step, still open if the publish was refused.
 */
export async function publishAndConfirm(user: UserEvent): Promise<HTMLElement> {
  await user.click(screen.getByRole("button", { name: "Publish" }));
  const step = await screen.findByTestId("publish-step");
  await user.click(within(step).getByRole("button", { name: "Publish" }));
  return step;
}
