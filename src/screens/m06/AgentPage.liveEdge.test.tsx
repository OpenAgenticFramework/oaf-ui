// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **A chat run marks the diagram live** (oaf-ui#141, real-login pass A9), over `FakeApi`: a message to the
 * published version (not only to the draft) moves along the diagram, and a run that ends within one read
 * is still shown working for a moment (`MIN_LIVE_MS`) before its path settles.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import AgentProfile from "./AgentProfile";
import { AUTOSAVE, fillIn } from "./agentPageTest";

beforeEach(() => window.localStorage.clear());
const FAST = { pollMs: 5, ...AUTOSAVE };
const liveLines = () => document.querySelectorAll('.oaf-ad__line[data-run="live"]');

for (const memory of [false, true]) {
  test(`a message to the published version (memory ${memory ? "on" : "off"}) marks the edge in live, then the path it took`, async () => {
    const fake = new FakeApi();
    const agent = fake.publishAgent({ name: "Triage bot", memory });
    await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
    await screen.findByRole("heading", { level: 1, name: "Triage bot" });
    // The version is read: the conversation it gets is drawn (one with or without a thread).
    if (!memory) await screen.findByTestId("chat-memory");
    const user = userEvent.setup();
    const form = await screen.findByRole("form", { name: /^Message Triage bot$/ });
    expect(liveLines()).toHaveLength(0);
    const box = within(form).getByLabelText("Your message");
    await waitFor(() => expect(box).toBeEnabled(), { timeout: 5000 });
    await fillIn(user, box, "Sort this one.");
    await user.click(within(form).getByRole("button", { name: "Send" }));
    // The fake answers at once; the diagram still shows it working, the flow along the edge in.
    await waitFor(() => expect(liveLines()).toHaveLength(1));
    expect(document.querySelector('[data-testid="edge-flow"]')).not.toBeNull();
    // Then as it ended: nothing live, the path taken.
    await waitFor(() => expect(liveLines()).toHaveLength(0), { timeout: 5000 });
    expect(document.querySelector('[data-testid="edge-flow"]')).toBeNull();
    expect(document.querySelectorAll('.oaf-ad__line[data-run="run"]').length).toBeGreaterThanOrEqual(2);
  });
}
