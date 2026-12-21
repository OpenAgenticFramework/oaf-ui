// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * A toast action's key (`modKey`): Ctrl or Cmd with that letter presses the action while the toast is on
 * screen, and the toast closes as it does when the button is pressed. Not from a text field, a text area,
 * editable text or a text box, not under a dialog, not with Shift or Alt, and not once the toast is gone.
 */
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { expect, test, vi } from "vitest";
import { ToastProvider, useToast } from "./toast";

function Offer({ onPress, modKey = "z", title = "Removed step notify" }: { onPress(): void; modKey?: string; title?: string }) {
  const toast = useToast();
  return (
    <button type="button" onClick={() => toast({ title, action: { label: "Undo", altText: "Undo removing notify", onPress, modKey } })}>
      Offer {title}
    </button>
  );
}

function setup(extra?: ReactNode) {
  const onPress = vi.fn();
  render(
    <ToastProvider>
      <Offer onPress={onPress} />
      <input aria-label="Name" />
      <textarea aria-label="Expression" />
      <div contentEditable suppressContentEditableWarning aria-label="Notes" data-testid="editable">
        <span data-testid="inside-editable">text</span>
      </div>
      <div role="textbox" tabIndex={0} aria-label="Box" />
      {extra}
    </ToastProvider>,
  );
  return { onPress };
}

const offer = async () => {
  fireEvent.click(screen.getByRole("button", { name: "Offer Removed step notify" }));
  await screen.findByText("Removed step notify");
};

test("Ctrl+Z presses the action while the toast is on screen, and the toast closes", async () => {
  const { onPress } = setup();
  await offer();
  const event = new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true, cancelable: true });
  act(() => void document.body.dispatchEvent(event));
  expect(onPress).toHaveBeenCalledTimes(1);
  expect(event.defaultPrevented).toBe(true);
  await waitFor(() => expect(screen.queryByText("Removed step notify")).toBeNull());
  // Gone with the toast: a second press does nothing.
  fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
  expect(onPress).toHaveBeenCalledTimes(1);
});

test("Cmd+Z does the same, and the button says which keys press it", async () => {
  const { onPress } = setup();
  await offer();
  expect(screen.getByRole("button", { name: "Undo" })).toHaveAttribute("aria-keyshortcuts", "Control+Z Meta+Z");
  fireEvent.keyDown(document.body, { key: "Z", metaKey: true });
  expect(onPress).toHaveBeenCalledTimes(1);
});

test("from a text field, a text area, editable text or a text box the key is the field's own", async () => {
  const { onPress } = setup();
  await offer();
  for (const target of [
    screen.getByRole("textbox", { name: "Name" }),
    screen.getByRole("textbox", { name: "Expression" }),
    screen.getByTestId("editable"),
    screen.getByTestId("inside-editable"),
    screen.getByRole("textbox", { name: "Box" }),
  ]) {
    const event = new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true, cancelable: true });
    act(() => void target.dispatchEvent(event));
    expect(event.defaultPrevented).toBe(false);
  }
  expect(onPress).not.toHaveBeenCalled();
  expect(screen.getByText("Removed step notify")).toBeInTheDocument();
});

test("Shift or Alt with it, a plain Z, or another letter: nothing", async () => {
  const { onPress } = setup();
  await offer();
  fireEvent.keyDown(document.body, { key: "z", ctrlKey: true, shiftKey: true });
  fireEvent.keyDown(document.body, { key: "z", metaKey: true, shiftKey: true });
  fireEvent.keyDown(document.body, { key: "z", ctrlKey: true, altKey: true });
  fireEvent.keyDown(document.body, { key: "z" });
  fireEvent.keyDown(document.body, { key: "y", ctrlKey: true });
  expect(onPress).not.toHaveBeenCalled();
  expect(screen.getByText("Removed step notify")).toBeInTheDocument();
  // Still offered: the plain shortcut presses it.
  fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
  expect(onPress).toHaveBeenCalledTimes(1);
});

test("under an open dialog the key is left alone", async () => {
  const { onPress } = setup(<div role="dialog" data-state="open" aria-label="Confirm" />);
  await offer();
  fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
  fireEvent.keyDown(document.body, { key: "z", metaKey: true });
  expect(onPress).not.toHaveBeenCalled();
});

test("with no toast on screen the key is left alone", () => {
  const { onPress } = setup();
  const event = new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true, cancelable: true });
  act(() => void document.body.dispatchEvent(event));
  expect(event.defaultPrevented).toBe(false);
  expect(onPress).not.toHaveBeenCalled();
});

test("with two such toasts the newest takes the key", async () => {
  const first = vi.fn();
  const second = vi.fn();
  render(
    <ToastProvider>
      <Offer onPress={first} title="First" />
      <Offer onPress={second} title="Second" />
    </ToastProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Offer First" }));
  fireEvent.click(screen.getByRole("button", { name: "Offer Second" }));
  await screen.findByText("Second");
  fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
  expect(second).toHaveBeenCalledTimes(1);
  expect(first).not.toHaveBeenCalled();
  fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
  expect(first).toHaveBeenCalledTimes(1);
});

/** Feedback states: the tones, the stripe and icon tile, how long each stays, three at most. */
function Shower({ items }: { items: { title: string; tone?: "neutral" | "info" | "success" | "warning" | "danger" | "activity" }[] }) {
  const toast = useToast();
  return (
    <button type="button" onClick={() => items.forEach((item) => toast(item))}>
      Show
    </button>
  );
}

test("each tone draws its stripe and its icon in a tile, with the tone's one gesture; a plain toast has no tile", async () => {
  render(
    <ToastProvider>
      <Shower items={[{ title: "Saved it", tone: "success" }, { title: "Look out", tone: "warning" }, { title: "Plain" }]} />
    </ToastProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Show" }));
  const root = (title: string) => screen.getByText(title).closest("li")!;
  await screen.findByText("Plain");
  expect(root("Saved it")).toHaveAttribute("data-tone", "success");
  expect(root("Saved it")).toHaveClass("oaf-toast");
  expect(root("Saved it").querySelector('[data-testid="toast-icon-tile"] [data-cue="draw"]')).not.toBeNull();
  expect(root("Look out").querySelector('[data-testid="toast-icon-tile"] [data-cue="tilt"]')).not.toBeNull();
  expect(root("Plain")).toHaveAttribute("data-tone", "neutral");
  expect(root("Plain").querySelector('[data-testid="toast-icon-tile"]')).toBeNull();
});

test("an activity toast's spinner has a still dashed twin for reduced motion", async () => {
  render(
    <ToastProvider>
      <Shower items={[{ title: "Importing", tone: "activity" }]} />
    </ToastProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Show" }));
  const tile = (await screen.findByText("Importing")).closest("li")!.querySelector('[data-testid="toast-icon-tile"]')!;
  expect(tile.querySelector(".fb-spin")).not.toBeNull();
  expect(tile.querySelector("[data-static-twin]")).not.toBeNull();
});

test("a notice leaves after the default stay; a danger toast stays until it is closed", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    render(
      <ToastProvider>
        <Shower items={[{ title: "Published", tone: "success" }, { title: "Could not undo", tone: "danger" }]} />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Show" }));
    await screen.findByText("Could not undo");
    await act(async () => {
      vi.advanceTimersByTime(5200);
    });
    await waitFor(() => expect(screen.queryByText("Published")).toBeNull());
    await act(async () => {
      vi.advanceTimersByTime(20_000);
    });
    expect(screen.getByText("Could not undo")).toBeInTheDocument();
  } finally {
    vi.useRealTimers();
  }
});

test("three show at once, the newest last", async () => {
  render(
    <ToastProvider>
      <Shower items={["one", "two", "three", "four"].map((title) => ({ title }))} />
    </ToastProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Show" }));
  await screen.findByText("four");
  expect(screen.queryByText("one")).toBeNull();
  expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual(["two", "three", "four"]);
});
