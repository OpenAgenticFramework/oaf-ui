// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Turning a phone keeps what is in the panel** (oaf-ui#151).
 *
 * Below 600 px the right panel is a bottom sheet; from 600 px it is docked. The two were different element trees,
 * so a view crossing 600 px (a phone turned from landscape to portrait) mounted everything inside again: the
 * draft being written, the words in the composer, a dialog open from the head. Here the width changes under a
 * mounted panel with state in its head and in a tab, both ways, and that state is still there.
 */
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MessageSquare, Pencil } from "lucide-react";
import { useState } from "react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { PanelHeader, RightPanel, type PanelTab } from ".";
import { switchableMedia } from "../../testing/switchableMedia";

afterEach(() => vi.restoreAllMocks());

const LABELS = { close: "Close panel", wide: "Wide panel", tabList: "Agent views", expand: "Open Chat" };

/** Chat's own state: a draft conversation started in it, and the words typed in its composer. */
function Chat() {
  const [turns, setTurns] = useState<string[]>([]);
  const [text, setText] = useState("");
  return (
    <div>
      <ol aria-label="Conversation">
        {turns.map((t, i) => (
          <li key={i}>{t}</li>
        ))}
      </ol>
      <textarea aria-label="Your message" value={text} onChange={(e) => setText(e.target.value)} />
      <button
        type="button"
        onClick={() => {
          setTurns((all) => [...all, text]);
          setText("");
        }}
      >
        Send
      </button>
    </div>
  );
}

/** The head's own state: a confirmation opened from it (as Publish is), held by the head. */
function HeadActions() {
  const [confirming, setConfirming] = useState(false);
  return confirming ? (
    <p role="status">Publish v4?</p>
  ) : (
    <button type="button" onClick={() => setConfirming(true)}>
      Publish
    </button>
  );
}

/** Counts its mounts: a mount after the first is the panel's content made again. */
const mounts = vi.fn();
function MountProbe() {
  const [id] = useState(() => {
    mounts();
    return mounts.mock.calls.length;
  });
  return <span data-testid="probe">{id}</span>;
}

const TABS: PanelTab[] = [
  {
    value: "chat",
    label: "Chat",
    icon: MessageSquare,
    content: (
      <>
        <Chat />
        <MountProbe />
      </>
    ),
  },
  { value: "edit", label: "Edit", icon: Pencil, content: <input aria-label="Agent name" defaultValue="Triage bot" /> },
];

function Panel() {
  return (
    <RightPanel id="panel" label="Agent panel" labels={LABELS} tabs={TABS} defaultOpen header={<PanelHeader title="Triage bot" actions={<HeadActions />} />} peekOnEntry={false} />
  );
}

describe("RightPanel across 600 px (oaf-ui#151)", () => {
  for (const [from, to, startPhone] of [
    ["landscape (844 x 390, docked)", "portrait (390 x 844, sheet)", false],
    ["portrait (390 x 844, sheet)", "landscape (844 x 390, docked)", true],
  ] as const) {
    test(`turning from ${from} to ${to} keeps the draft, the composer's words and the head's open confirmation`, async () => {
      const user = userEvent.setup();
      const media = switchableMedia(startPhone);
      mounts.mockClear();
      render(<Panel />);
      const region = screen.getByRole("region", { name: "Agent panel" });
      expect(region).toHaveClass(startPhone ? "oaf-bsheet" : "oaf-rpanel");

      // A draft conversation, words in the composer, and a confirmation open in the head.
      await user.type(screen.getByLabelText("Your message"), "First question");
      await user.click(screen.getByRole("button", { name: "Send" }));
      await user.type(screen.getByLabelText("Your message"), "Half a second ques");
      await user.click(screen.getByRole("button", { name: "Publish" }));
      await user.click(screen.getByRole("tab", { name: "Edit" }));
      await user.clear(screen.getByLabelText("Agent name"));
      await user.type(screen.getByLabelText("Agent name"), "Renamed");
      await user.click(screen.getByRole("tab", { name: "Chat" }));

      media.turn(!startPhone);
      // The same element, now the other presentation.
      expect(screen.getByRole("region", { name: "Agent panel" })).toBe(region);
      expect(region).toHaveClass(startPhone ? "oaf-rpanel" : "oaf-bsheet");
      expect(within(screen.getByRole("list", { name: "Conversation" })).getByText("First question")).toBeInTheDocument();
      expect(screen.getByLabelText("Your message")).toHaveValue("Half a second ques");
      expect(screen.getByRole("status")).toHaveTextContent("Publish v4?");
      expect((screen.getByLabelText("Agent name", { selector: "input" }) as HTMLInputElement).value).toBe("Renamed");
      expect(screen.getByRole("tab", { name: "Chat" })).toHaveAttribute("aria-selected", "true");
      expect(mounts).toHaveBeenCalledTimes(1);

      // And back again.
      media.turn(startPhone);
      expect(region).toHaveClass(startPhone ? "oaf-bsheet" : "oaf-rpanel");
      expect(screen.getByLabelText("Your message")).toHaveValue("Half a second ques");
      expect(mounts).toHaveBeenCalledTimes(1);
    });
  }

  test("each presentation keeps its own controls: the sheet its grabber and toggle, the dock its wide, close and ribbon", () => {
    const media = switchableMedia(false);
    render(<Panel />);
    const region = screen.getByRole("region", { name: "Agent panel" });
    expect(region).toHaveAttribute("data-state", "open");
    expect(screen.getByRole("button", { name: "Wide panel" })).toBeInTheDocument();
    expect(screen.queryByTestId("sheet-grabber")).toBeNull();

    media.turn(true);
    // Raised, as the docked panel was open: the sheet's × folds it, its grabber is on top.
    expect(region).toHaveAttribute("data-state", "expanded");
    expect(region).not.toHaveAttribute("data-wide");
    expect(screen.getByTestId("sheet-grabber")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Wide panel" })).toBeNull();
    expect(screen.getAllByRole("button", { name: "Close panel" })).toHaveLength(1);

    media.turn(false);
    expect(region).toHaveAttribute("data-state", "open");
    expect(screen.queryByTestId("sheet-grabber")).toBeNull();
    expect(screen.getByRole("button", { name: "Wide panel" })).toBeInTheDocument();
  });
});
