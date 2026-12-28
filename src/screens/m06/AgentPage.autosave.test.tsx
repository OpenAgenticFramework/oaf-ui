// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Autosave on the agent page** (slice C3b; proposal v1 section 3.4), over `FakeApi`: the first change
 * takes the lock, a pause writes it, and each way a write can fail keeps what was typed and says so in
 * the head (Offline, will retry · Conflict · Not saved: <name> is editing · Not saved: fix the marked
 * field), with its way out (retry by itself, Keep mine / Use theirs, Copy or Save my changes).
 */
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { FakeApi } from "../../api/fake";
import { OfflineBanner } from "../../ds/patterns/OfflineBanner";
import { renderSignedIn } from "../harness";
import AgentProfile from "./AgentProfile";
import { allSaved, AUTOSAVE, fillIn, savedChange, openSection } from "./agentPageTest";
import { controlledLockIdle, NEVER_IDLE_MS } from "./lockIdleTest";

afterEach(() => {
  window.history.pushState(null, "", "/");
  // A test that took the browser offline (even one that failed on the way) leaves it back online, so
  // the next one does not start with its reads held.
  vi.restoreAllMocks();
  window.dispatchEvent(new Event("online"));
});

const FAST = { pollMs: 5, lockRenewMs: 40, lockPollMs: 25, ...AUTOSAVE };
const state = () => screen.getByTestId("save-state");

async function openDraft(fake: FakeApi, name = "Open draft", props: Record<string, unknown> = {}) {
  const draft = fake.draftAgent(name);
  await renderSignedIn(fake, () => <AgentProfile agentId={draft.id} {...FAST} {...props} />);
  await openSection(userEvent.setup(), "Configuration");
  await screen.findByRole("heading", { level: 1, name });
  return draft;
}

test("typing waits for the pause, says Saving…, then All changes saved, and keeps what was typed meanwhile", async () => {
  const fake = new FakeApi();
  const draft = await openDraft(fake, "Open draft", { autosaveMs: 200 });
  const user = userEvent.setup();
  await fillIn(user, screen.getByLabelText("Instructions"), "First.");
  expect(state()).toHaveAttribute("data-state", "pending");
  // Saving is a gerund with moving dots (feedback states, saving A).
  expect(state()).toHaveTextContent(/^Saving/);
  await allSaved();
  expect(savedChange(fake, draft.id)).toEqual({ prompt: "First." });
  // Each change is written; the field keeps what was typed.
  await fillIn(user, screen.getByLabelText("Instructions"), "Second.");
  await allSaved();
  expect(savedChange(fake, draft.id)).toEqual({ prompt: "Second." });
  expect(screen.getByLabelText("Instructions")).toHaveValue("Second.");
  expect(fake.lockCalls.acquire).toBe(1);
});

test("leaving a field writes at once, without waiting for the pause", async () => {
  const fake = new FakeApi();
  const draft = await openDraft(fake, "Open draft", { autosaveMs: 60_000 });
  const user = userEvent.setup();
  await fillIn(user, screen.getByLabelText("Instructions"), "Left behind.");
  await waitFor(() => expect(fake.lockCalls.acquire).toBe(1));
  expect(fake.requestsTo(`/v1/agents/${draft.id}`, "PATCH")).toHaveLength(0);
  await user.click(screen.getByLabelText("Guidelines"));
  await allSaved();
  expect(savedChange(fake, draft.id)).toEqual({ prompt: "Left behind." });
});

test("a field that fails its own check is not written, and the head says what to do", async () => {
  const fake = new FakeApi();
  const draft = await openDraft(fake);
  const user = userEvent.setup();
  await fillIn(user, screen.getAllByRole("textbox", { name: "Name" })[0], "");
  await waitFor(() => expect(state()).toHaveAttribute("data-state", "invalid"));
  expect(state()).toHaveTextContent("Not saved: fix the marked field");
  // Held, and says why (aria-disabled with its reason).
  expect(screen.getByRole("button", { name: "Publish" })).toHaveAttribute("aria-disabled", "true");
  expect(screen.getByText("Wait until your changes are saved.")).toBeVisible();
  await new Promise((resolve) => setTimeout(resolve, 60));
  expect(fake.requestsTo(`/v1/agents/${draft.id}`, "PATCH")).toHaveLength(0);
  await fillIn(user, screen.getAllByRole("textbox", { name: "Name" })[0], "Renamed");
  await allSaved();
  expect(savedChange(fake, draft.id)).toEqual({ name: "Renamed" });
});

test("offline: the change is kept, the head says it will retry, and it is written once the network is back", async () => {
  const fake = new FakeApi();
  const draft = fake.draftAgent("Open draft");
  await renderSignedIn(fake, () => (
    <>
      <OfflineBanner />
      <AgentProfile agentId={draft.id} {...FAST} />
    </>
  ));
  await openSection(userEvent.setup(), "Configuration");
  await screen.findByRole("heading", { level: 1, name: "Open draft" });
  const user = userEvent.setup();
  await fillIn(user, screen.getByLabelText("Guidelines"), "Be kind.");
  await allSaved();
  fake.setNetworkDown(true);
  await fillIn(user, screen.getByLabelText("Instructions"), "Written offline.");
  await waitFor(() => expect(state()).toHaveAttribute("data-state", "offline"));
  expect(state()).toHaveTextContent("Offline, will retry");
  expect(screen.getByTestId("save-offline")).toHaveTextContent("kept in this tab");
  // The page's offline banner promises only what this editor does: its changes are saved when the connection is back.
  const browserOffline = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  act(() => {
    window.dispatchEvent(new Event("offline"));
  });
  expect(document.querySelector('[data-testid="offline-banner"] [data-tone="offline"]')).toHaveTextContent("Your changes are saved when the connection is back.");
  // The offline look (F-093): its tone and icon, not a plain bordered box.
  expect(screen.getByTestId("save-offline")).toHaveAttribute("data-tone", "offline");
  expect(screen.getByLabelText("Instructions")).toHaveValue("Written offline.");
  // Held, and says why (aria-disabled with its reason).
  expect(screen.getByRole("button", { name: "Publish" })).toHaveAttribute("aria-disabled", "true");
  expect(screen.getByText("Wait until your changes are saved.")).toBeVisible();
  // Leaving now would lose it: the page asks first.
  const leave = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(leave);
  expect(leave.defaultPrevented).toBe(true);

  fake.setNetworkDown(false);
  browserOffline.mockRestore();
  window.dispatchEvent(new Event("online"));
  await allSaved();
  expect(savedChange(fake, draft.id)).toEqual({ guidelines: "Be kind.", prompt: "Written offline." });
  const after = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(after);
  expect(after.defaultPrevented).toBe(false);
});

const offlineBanner = () => document.querySelector('[data-testid="offline-banner"] [data-tone="offline"]');

function goOffline() {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  act(() => {
    window.dispatchEvent(new Event("offline"));
  });
}

test("offline banner: someone who may not edit the agent is promised nothing, since nothing of theirs is sent again", async () => {
  const fake = new FakeApi();
  fake.on(
    "GET",
    "/v1/roles",
    async (req) => {
      const roles = (await (await fake.answerUnheld(req)).json()) as { role: string; actions: string[] }[];
      const kept = roles.map((r) => ({ ...r, actions: r.actions.filter((a) => a !== "agent.edit") }));
      return new Response(JSON.stringify(kept), { status: 200, headers: { "content-type": "application/json" } });
    },
    Infinity,
  );
  const shown = fake.publishAgent({ name: "Triage bot" });
  await renderSignedIn(fake, () => (
    <>
      <OfflineBanner />
      <AgentProfile agentId={shown.id} {...FAST} />
    </>
  ));
  await screen.findByRole("heading", { level: 1, name: "Triage bot" });
  goOffline();
  expect(offlineBanner()).toHaveTextContent("may need to be done again");
  expect(offlineBanner()).not.toHaveTextContent("saved when the connection is back");
});

test("offline banner: the editor's wording while the editor is on screen, the default once the person leaves it", async () => {
  const fake = new FakeApi();
  const draft = fake.draftAgent("Open draft");
  function Page() {
    const [editing, setEditing] = useState(true);
    return (
      <>
        <OfflineBanner />
        <button type="button" onClick={() => setEditing(false)}>
          Leave
        </button>
        {editing && <AgentProfile agentId={draft.id} {...FAST} />}
      </>
    );
  }
  await renderSignedIn(fake, () => <Page />);
  await openSection(userEvent.setup(), "Configuration");
  await screen.findByRole("heading", { level: 1, name: "Open draft" });
  // A first change takes the lock; from then on autosave sends again by itself.
  await fillIn(userEvent.setup(), screen.getByLabelText("Guidelines"), "Be kind.");
  await allSaved();
  goOffline();
  expect(offlineBanner()).toHaveTextContent("Your changes are saved when the connection is back.");
  await userEvent.setup().click(screen.getByRole("button", { name: "Leave" }));
  expect(screen.queryByRole("heading", { level: 1, name: "Open draft" })).toBeNull();
  expect(offlineBanner()).toHaveTextContent("may need to be done again");
  expect(offlineBanner()).not.toHaveTextContent("saved when the connection is back");
});

test("offline banner: before the lock is held, a first change made offline is promised nothing, since nothing takes the lock again", async () => {
  const fake = new FakeApi();
  const draft = fake.draftAgent("Open draft");
  await renderSignedIn(fake, () => (
    <>
      <OfflineBanner />
      <AgentProfile agentId={draft.id} {...FAST} />
    </>
  ));
  await openSection(userEvent.setup(), "Configuration");
  await screen.findByRole("heading", { level: 1, name: "Open draft" });
  fake.setNetworkDown(true);
  goOffline();
  expect(offlineBanner()).toHaveTextContent("may need to be done again");
  await fillIn(userEvent.setup(), screen.getByLabelText("Instructions"), "Written offline.");
  await new Promise((resolve) => setTimeout(resolve, 60));
  expect(offlineBanner()).toHaveTextContent("may need to be done again");
  expect(offlineBanner()).not.toHaveTextContent("saved when the connection is back");
  fake.setNetworkDown(false);
});

test("a 412 pauses autosave; View changes shows both sides, and Keep mine writes mine over theirs", async () => {
  const fake = new FakeApi();
  const draft = await openDraft(fake);
  const user = userEvent.setup();
  await fillIn(user, screen.getByLabelText("Guidelines"), "Mine first.");
  await allSaved();
  // Somebody else's write lands between two of this person's (another tab, the assistant).
  fake.saveAsHolder(draft.id, { prompt: "Theirs." });
  await fillIn(user, screen.getByLabelText("Instructions"), "Mine.");
  await waitFor(() => expect(state()).toHaveAttribute("data-state", "conflict"));
  expect(state()).toHaveTextContent("Saving paused: someone else changed it");
  const notice = screen.getByTestId("save-conflict");
  expect(within(notice).getByRole("alert")).toHaveTextContent("Someone else changed this draft at the same time as you");
  expect(screen.getByLabelText("Instructions")).toHaveValue("Mine.");
  const writes = fake.requestsTo(`/v1/agents/${draft.id}`, "PATCH").length;

  await user.click(within(notice).getByRole("button", { name: "View changes" }));
  const diff = within(notice).getByRole("group", { name: "Differences" });
  expect(diff).toHaveTextContent("prompt");
  expect(diff).toHaveTextContent("Mine.");
  expect(diff).toHaveTextContent("Theirs.");
  // Paused: nothing more is written while the person decides.
  await new Promise((resolve) => setTimeout(resolve, 60));
  expect(fake.requestsTo(`/v1/agents/${draft.id}`, "PATCH")).toHaveLength(writes);

  await user.click(within(notice).getByRole("button", { name: "Keep mine" }));
  await allSaved();
  expect(fake.requestsTo(`/v1/agents/${draft.id}`, "PATCH").at(-1)!.body).toEqual({ prompt: "Mine." });
  expect(screen.queryByTestId("save-conflict")).toBeNull();
});

test("Use theirs after a 412 drops this person's change and shows what was saved", async () => {
  const fake = new FakeApi();
  const draft = await openDraft(fake);
  const user = userEvent.setup();
  await fillIn(user, screen.getByLabelText("Guidelines"), "Mine first.");
  await allSaved();
  fake.saveAsHolder(draft.id, { prompt: "Theirs." });
  await fillIn(user, screen.getByLabelText("Instructions"), "Mine.");
  await waitFor(() => expect(state()).toHaveAttribute("data-state", "conflict"));
  await user.click(screen.getByRole("button", { name: "Use theirs" }));
  await waitFor(() => expect(screen.getByLabelText("Instructions")).toHaveValue("Theirs."));
  expect(state()).toHaveAttribute("data-state", "saved");
  expect(fake.agents.find((a) => a.id === draft.id)!.prompt).toBe("Theirs.");
});

test("a lock taken over keeps the unsaved change: it can be copied, and saved once the lock is free", async () => {
  const fake = new FakeApi();
  fake.members.push({ user_id: "usr_2", membership_id: "mem_9", name: "Bruno Díaz", email: "bruno@example.test", role: "builder", language: "es" });
  const draft = await openDraft(fake, "Open draft", { autosaveMs: 60_000 });
  const user = userEvent.setup();
  await fillIn(user, screen.getByLabelText("Instructions"), "Not lost.");
  await waitFor(() => expect(fake.lockCalls.acquire).toBe(1));
  // Somebody else takes the draft before the pause is over; the next renewal hears it.
  fake.plantLock(draft.id, "usr_2");
  await waitFor(() => expect(state()).toHaveAttribute("data-state", "lock_lost"));
  await waitFor(() => expect(state()).toHaveTextContent("Not saved: Bruno Díaz is editing"));
  const kept = screen.getByTestId("kept-edits");
  expect(kept).toHaveTextContent("Your latest changes were not saved");
  expect(screen.getByLabelText("Instructions")).toHaveAttribute("readonly");
  const copy = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { value: { writeText: copy }, configurable: true });
  await user.click(within(kept).getByRole("button", { name: "Copy my changes" }));
  expect(copy).toHaveBeenCalledWith("prompt:\nNot lost.");
  expect(within(kept).queryByRole("button", { name: "Save my changes" })).toBeNull();

  // Bruno saves and is done: the viewer's poll reads the draft, now free, and the kept change can be saved.
  fake.saveAsHolder(draft.id, { guidelines: "Bruno's." });
  fake.agentLocks.delete(draft.id);
  const save = await within(screen.getByTestId("kept-edits")).findByRole("button", { name: "Save my changes" }, { timeout: 3000 });
  await user.click(save);
  await waitFor(() => expect(screen.queryByTestId("kept-edits")).toBeNull());
  // Written at once, not after the pause.
  await allSaved();
  expect(fake.lockCalls.acquire).toBe(2);
  expect(fake.requestsTo(`/v1/agents/${draft.id}`, "PATCH").at(-1)!.body).toEqual({ prompt: "Not lost." });
});

test("a draft somebody else is editing is read-only with Take over, and nothing is taken by typing", async () => {
  const fake = new FakeApi();
  fake.members.push({ user_id: "usr_2", membership_id: "mem_9", name: "Bruno Díaz", email: "bruno@example.test", role: "builder", language: "es" });
  const draft = fake.draftAgent("Invoice reader");
  fake.plantLock(draft.id, "usr_2");
  await renderSignedIn(fake, () => <AgentProfile agentId={draft.id} {...FAST} />);
  await openSection(userEvent.setup(), "Configuration");
  await screen.findByText(/Bruno Díaz is editing/);
  expect(screen.getByLabelText("Instructions")).toHaveAttribute("readonly");
  expect(screen.getByRole("button", { name: "Take over editing" })).toBeVisible();
  expect(fake.lockCalls.acquire).toBe(0);
});

test("a held lock with nothing left to save is given back after a quiet while", async () => {
  const fake = new FakeApi();
  const draft = fake.draftAgent("Open draft");
  const idle = controlledLockIdle((lockIdleMs) => <AgentProfile agentId={draft.id} {...FAST} lockIdleMs={lockIdleMs} />);
  await renderSignedIn(fake, idle.ui);
  await openSection(userEvent.setup(), "Configuration");
  await screen.findByRole("heading", { level: 1, name: draft.name });
  const user = userEvent.setup();
  await fillIn(user, screen.getByLabelText("Instructions"), "Done typing.");
  await allSaved();
  expect(fake.lockCalls.release).toBe(0);
  // Nothing left to save: from here a quiet while is what the page waits for.
  idle.setIdle(80);
  await waitFor(() => expect(fake.lockCalls.release).toBe(1));
  expect(fake.agentLocks.get(draft.id)).toBeUndefined();
  // The next change takes it again.
  idle.setIdle(NEVER_IDLE_MS);
  await fillIn(user, screen.getByLabelText("Instructions"), "One more.");
  await allSaved();
  expect(fake.lockCalls.acquire).toBe(2);
});

test("a refusal says Couldn't save with its message, and Try again sends it again", async () => {
  const fake = new FakeApi();
  const draft = await openDraft(fake);
  const user = userEvent.setup();
  fake.failNext("PATCH", `/v1/agents/${draft.id}`, 422, "request.validation");
  await fillIn(user, screen.getByLabelText("Instructions"), "Refused once.");
  await waitFor(() => expect(state()).toHaveAttribute("data-state", "error"));
  expect(state()).toHaveTextContent("Couldn't save");
  await user.click(within(screen.getByTestId("save-error")).getByRole("button", { name: "Try again" }));
  await allSaved();
  expect(fake.requestsTo(`/v1/agents/${draft.id}`, "PATCH").at(-1)!.body).toEqual({ prompt: "Refused once." });
});
