// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Turning a phone keeps the Chat** (oaf-ui#151), on the real agent page over `FakeApi`: a draft turn answered
 * in Chat and the words typed for the next one are still there after the view crosses 600 px, both ways. The
 * panel used to be a different element tree as a sheet and as a docked panel, so the turn crossed the line and
 * everything in the panel was mounted again, empty.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { FakeApi } from "../../api/fake";
import { switchableMedia } from "../../testing/switchableMedia";
import { renderSignedIn } from "../harness";
import AgentProfile from "./AgentProfile";
import { AUTOSAVE, fillIn } from "./agentPageTest";

const FAST = { lockRenewMs: 40, lockPollMs: 25, pollMs: 5, ...AUTOSAVE };
const SLOW = { timeout: 8_000 };

afterEach(() => {
  vi.restoreAllMocks();
  window.history.pushState(null, "", "/");
});

for (const [from, startPhone] of [
  ["landscape to portrait", false],
  ["portrait to landscape", true],
] as const) {
  test(`turning a phone from ${from} keeps Chat's draft turn and the words in the composer`, async () => {
    const user = userEvent.setup();
    const media = switchableMedia(startPhone);
    const fake = new FakeApi();
    const agent = fake.publishAgent({ name: "Triage bot", memory: false });
    window.history.pushState(null, "", `/agents/${agent.id}?tab=chat`);
    await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
    await screen.findByRole("heading", { level: 1, name: "Triage bot" }, SLOW);

    // Chat on the draft: one turn answered, and the next message half written.
    await user.click(within(await screen.findByTestId("chat-target", {}, SLOW)).getByRole("radio", { name: /Draft/ }));
    const draft = screen.getByTestId("chat-draft");
    const box = within(draft).getByLabelText("Your message");
    await waitFor(() => expect(box).toBeEnabled(), SLOW);
    await fillIn(user, box, "Sort this ticket.");
    await user.click(within(draft).getByRole("button", { name: "Send" }));
    const turn = await within(draft).findByTestId("draft-turn", {}, SLOW);
    await waitFor(() => expect(within(turn).getByTestId("live-run")).toHaveAttribute("data-look", "done"), SLOW);
    await user.type(box, "And the next one");

    for (const phone of [!startPhone, startPhone]) {
      media.turn(phone);
      const region = screen.getByRole("region", { name: /panel/i });
      expect(region).toHaveClass(phone ? "oaf-bsheet" : "oaf-rpanel");
      // The same turn and box, not new ones: nothing was mounted again.
      expect(screen.getByTestId("draft-turn")).toBe(turn);
      expect(within(screen.getByTestId("chat-draft")).getByLabelText("Your message")).toBe(box);
      expect(box).toHaveValue("And the next one");
      expect(turn).toHaveTextContent("Sort this ticket.");
      expect(screen.getByTestId("chat-target").closest("[data-chat-target]")).toHaveAttribute("data-chat-target", "draft");
    }
  });
}
