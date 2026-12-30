// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Where the focus goes after a dialog's action** (oaf-ui#155): back to the opener while it is on the page,
 * else to the page's heading; and never a focus the person moved themselves.
 */
import { act, render, screen, waitFor } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, expect, test } from "vitest";
import { returnFocus, returnFocusIfLost, useFocusKeeper } from "./returnFocus";

afterEach(() => (document.activeElement as HTMLElement | null)?.blur());

const tick = () => new Promise((resolve) => setTimeout(resolve, 5));

test("returnFocus: the opener while it is on the page, else the page's heading, focusable from code only", () => {
  render(
    <main id="main">
      <h1>Weekly report</h1>
      <button>Publish</button>
    </main>,
  );
  const publish = screen.getByRole("button", { name: "Publish" });
  returnFocus(publish);
  expect(publish).toHaveFocus();
  publish.remove();
  returnFocus(publish);
  const heading = screen.getByRole("heading", { level: 1 });
  expect(heading).toHaveFocus();
  expect(heading).toHaveAttribute("tabindex", "-1");
});

test("returnFocusIfLost leaves a focus the person moved meanwhile, and finds one that was lost", async () => {
  render(
    <main id="main">
      <h1>Weekly report</h1>
      <input aria-label="Search" />
    </main>,
  );
  const search = screen.getByRole("textbox", { name: "Search" });
  returnFocusIfLost(() => null);
  search.focus();
  await tick();
  expect(search).toHaveFocus();
  search.blur();
  returnFocusIfLost(() => null);
  await tick();
  expect(screen.getByRole("heading", { level: 1 })).toHaveFocus();
});

function Kept({ show, onKeeper }: { show: boolean; onKeeper(keep: () => void): void }) {
  const opener = useRef<HTMLButtonElement>(null);
  const keeper = useFocusKeeper(opener);
  onKeeper(keeper.keep);
  return (
    <main id="main">
      <h1>Weekly report</h1>
      {show && <button ref={opener}>Publish</button>}
      <input aria-label="Search" />
    </main>
  );
}

test("the keeper sends a lost focus to the heading once its opener has left, and never moves it while the opener is here", async () => {
  let keep = () => undefined as void;
  const { rerender } = render(<Kept show onKeeper={(k) => (keep = k)} />);
  // The opener is here and the person clicked an empty part of the page: the focus stays on the body.
  act(() => keep());
  rerender(<Kept show onKeeper={(k) => (keep = k)} />);
  expect(document.activeElement).toBe(document.body);
  // The opener had the focus and leaves the page: the focus goes to the heading.
  screen.getByRole("button", { name: "Publish" }).focus();
  rerender(<Kept show={false} onKeeper={(k) => (keep = k)} />);
  await waitFor(() => expect(screen.getByRole("heading", { level: 1 })).toHaveFocus());
});

test("the keeper stops once the person moves the focus elsewhere", () => {
  let keep = () => undefined as void;
  const { rerender } = render(<Kept show onKeeper={(k) => (keep = k)} />);
  act(() => keep());
  const search = screen.getByRole("textbox", { name: "Search" });
  search.focus();
  rerender(<Kept show onKeeper={(k) => (keep = k)} />);
  // Later the focus is lost and the opener leaves: the watch had ended, so nothing is moved.
  search.blur();
  rerender(<Kept show={false} onKeeper={(k) => (keep = k)} />);
  expect(document.activeElement).toBe(document.body);
});
