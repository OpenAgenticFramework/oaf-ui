// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Keys of the agent chat box** (oaf-ui#381): with a fine pointer Enter sends, Shift+Enter adds a line, Ctrl/Cmd+Enter
 * still sends; on a phone or tablet (no physical keyboard) Return adds a line and the button or Ctrl/Cmd+Enter sends;
 * an Enter that confirms an IME composition belongs to the input method; and an Enter that cannot send
 * (empty box, message on its way, box not ready) sends nothing.
 */
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, describe, expect, test, vi } from "vitest";
import { createI18n } from "../../i18n";
import { coarsePointer } from "../../testing/pointerMedia";
import { Composer } from "./Composer";

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

const i18n = createI18n("en");

function Harness({ onSend, start = "", busy = false, disabled = false }: { onSend(): void; start?: string; busy?: boolean; disabled?: boolean }) {
  const [value, setValue] = useState(start);
  return (
    <I18nextProvider i18n={i18n}>
      <Composer label="Message Triage bot" value={value} onChange={setValue} onSend={onSend} busy={busy} disabled={disabled} />
    </I18nextProvider>
  );
}

const box = () => screen.getByRole("textbox", { name: "Your message" }) as HTMLTextAreaElement;

describe("Enter in the agent chat box", () => {
  test("Enter sends the message and adds no line", async () => {
    const onSend = vi.fn();
    render(<Harness onSend={onSend} />);
    await userEvent.type(box(), "Where is my order?{Enter}");
    expect(onSend).toHaveBeenCalledTimes(1);
    expect(box().value).toBe("Where is my order?");
  });

  test("Shift+Enter adds a line and sends nothing", async () => {
    const onSend = vi.fn();
    render(<Harness onSend={onSend} />);
    await userEvent.type(box(), "first{Shift>}{Enter}{/Shift}second");
    expect(onSend).not.toHaveBeenCalled();
    expect(box().value).toBe("first\nsecond");
  });

  test("Ctrl+Enter and Cmd+Enter still send", async () => {
    const onSend = vi.fn();
    render(<Harness onSend={onSend} start="hello" />);
    fireEvent.keyDown(box(), { key: "Enter", ctrlKey: true });
    fireEvent.keyDown(box(), { key: "Enter", metaKey: true });
    expect(onSend).toHaveBeenCalledTimes(2);
  });

  test("the Enter that confirms an IME composition does not send", () => {
    const onSend = vi.fn();
    render(<Harness onSend={onSend} start="にほん" />);
    // While composing, and the Safari form (the keydown after compositionend reports keyCode 229).
    expect(fireEvent.keyDown(box(), { key: "Enter", isComposing: true })).toBe(true);
    expect(fireEvent.keyDown(box(), { key: "Enter", keyCode: 229 })).toBe(true);
    expect(onSend).not.toHaveBeenCalled();
  });

  test("a held key sends once", () => {
    const onSend = vi.fn();
    render(<Harness onSend={onSend} start="hello" />);
    fireEvent.keyDown(box(), { key: "Enter" });
    fireEvent.keyDown(box(), { key: "Enter", repeat: true });
    expect(onSend).toHaveBeenCalledTimes(1);
  });

  test.each([
    ["an empty box", { start: "   " }],
    ["a message on its way", { start: "hello", busy: true }],
    ["a box not ready", { start: "hello", disabled: true }],
  ])("%s: Enter sends nothing and adds no line", (_name, props) => {
    const onSend = vi.fn();
    render(<Harness onSend={onSend} {...props} />);
    // Not cancelled by the page would mean the browser adds a line.
    expect(fireEvent.keyDown(box(), { key: "Enter" })).toBe(false);
    expect(onSend).not.toHaveBeenCalled();
  });

  test("the hint and the shortcut announced name the rule", () => {
    render(<Harness onSend={() => {}} />);
    expect(screen.getByText("Enter to send, Shift+Enter for a new line")).toBeInTheDocument();
    expect(box()).toHaveAttribute("aria-keyshortcuts", expect.stringMatching(/^Enter /));
  });
});

describe("a phone or tablet (coarse pointer, no hover)", () => {
  test("Return adds a line and sends nothing; the button sends", async () => {
    coarsePointer();
    const onSend = vi.fn();
    render(<Harness onSend={onSend} />);
    await userEvent.type(box(), "first{Enter}second");
    expect(onSend).not.toHaveBeenCalled();
    expect(box().value).toBe("first\nsecond");
    await userEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(onSend).toHaveBeenCalledTimes(1);
  });

  test("Ctrl/Cmd+Enter still sends", () => {
    coarsePointer();
    const onSend = vi.fn();
    render(<Harness onSend={onSend} start="hello" />);
    fireEvent.keyDown(box(), { key: "Enter", ctrlKey: true });
    fireEvent.keyDown(box(), { key: "Enter", metaKey: true });
    expect(onSend).toHaveBeenCalledTimes(2);
  });

  test("the hint is not shown and the shortcut announced is only the chord", () => {
    coarsePointer();
    render(<Harness onSend={() => {}} />);
    expect(screen.queryByText("Enter to send, Shift+Enter for a new line")).toBeNull();
    expect(box()).toHaveAttribute("aria-keyshortcuts", "Meta+Enter Control+Enter");
  });
});
