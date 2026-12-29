// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test, vi } from "vitest";
import { Button } from "./button";

describe("Button busy", () => {
  test("says the gerund, is aria-busy and aria-disabled, never disabled, keeps focus and ignores a press", async () => {
    const onClick = vi.fn();
    const { rerender } = render(<Button onClick={onClick}>Save</Button>);
    const button = screen.getByRole("button", { name: "Save" });
    button.focus();
    rerender(
      <Button onClick={onClick} busy busyLabel="Saving">
        Save
      </Button>,
    );
    const busy = screen.getByRole("button", { name: "Saving" });
    expect(busy).toBe(button);
    expect(busy).toHaveAttribute("aria-busy", "true");
    expect(busy).toHaveAttribute("aria-disabled", "true");
    expect(busy).not.toBeDisabled();
    expect(busy).toHaveFocus();
    await userEvent.click(busy);
    await userEvent.keyboard("{Enter}");
    expect(onClick).not.toHaveBeenCalled();
  });

  test("swaps the accent fill for the activity tint, with a spinner and moving dots", () => {
    render(
      <Button busy busyLabel="Publishing">
        Publish
      </Button>,
    );
    const busy = screen.getByRole("button");
    expect(busy.className).toContain("bg-activity-bg");
    expect(busy.className).toContain("border-transparent");
    expect(busy.className).toContain("text-activity");
    expect(busy.className).not.toContain("bg-accent ");
    expect(busy.className).toContain("motion-reduce:border-dashed");
    expect(busy.className).toContain("motion-reduce:border-border-strong");
    expect(busy.querySelector("[data-spinner]")).toHaveClass("fb-spin");
    expect(busy.querySelector("[data-dots]")).toHaveClass("fb-dots");
    expect(busy.querySelector("[data-dots]")?.children).toHaveLength(3);
  });

  test("the idle words stay in place, hidden, so the width does not change", () => {
    render(
      <Button busy busyLabel="Saving" variant="danger">
        Delete agent
      </Button>,
    );
    const ghost = screen.getByText("Delete agent");
    expect(ghost.closest("[aria-hidden]")).toHaveClass("invisible");
  });

  test("without a gerund the button keeps its words and gains the spinner", () => {
    render(
      <Button busy variant="secondary">
        Test
      </Button>,
    );
    expect(screen.getByRole("button", { name: "Test" }).querySelector("[data-spinner]")).not.toBeNull();
  });
});

describe("Button disabled with a reason", () => {
  test("stays focusable, aria-disabled, described by a reason line with a lock in the blocked tone", () => {
    render(<Button disabledReason="Fix the fields with a problem first.">Publish</Button>);
    const button = screen.getByRole("button", { name: "Publish" });
    expect(button).not.toBeDisabled();
    expect(button).toHaveAttribute("aria-disabled", "true");
    expect(button).toHaveAccessibleDescription("Fix the fields with a problem first.");
    expect(button.className).toContain("bg-disabled");
    expect(button.className).toContain("text-fg-disabled");
    const lock = document.querySelector("[data-lock]");
    expect(lock).toHaveClass("text-blocked");
    expect(lock).not.toHaveClass("fb-shake-once");
    button.focus();
    expect(button).toHaveFocus();
  });

  test("a press does not act: the lock shakes once and one polite status says the reason, again on each press", async () => {
    const onClick = vi.fn();
    render(
      <form onSubmit={onClick}>
        <Button type="submit" onClick={onClick} disabledReason="You're offline.">
          Send
        </Button>
      </form>,
    );
    const status = screen.getByRole("status");
    expect(status).toBeEmptyDOMElement();
    await userEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(onClick).not.toHaveBeenCalled();
    expect(status).toHaveTextContent("You're offline.");
    expect(document.querySelector("[data-lock]")).toHaveClass("fb-shake-once");
    const first = status.firstChild;
    await userEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(status.firstChild).not.toBe(first);
    expect(screen.getAllByRole("status")).toHaveLength(1);
  });

  test("keeps the caller's own description", () => {
    render(
      <>
        <p id="hint">Publishes version 4.</p>
        <Button aria-describedby="hint" disabledReason="Nothing has changed yet.">
          Publish
        </Button>
      </>,
    );
    expect(screen.getByRole("button")).toHaveAccessibleDescription("Publishes version 4. Nothing has changed yet.");
  });

  test("a native disabled button wears the disabled fill, not a fade", () => {
    render(<Button disabled>Save</Button>);
    const button = screen.getByRole("button");
    expect(button).toBeDisabled();
    expect(button.className).toContain("disabled:bg-disabled");
    expect(button.className).not.toContain("opacity-60");
  });

  test("busy wins over a reason: no reason line while the action is under way", () => {
    render(
      <Button busy busyLabel="Saving" disabledReason="Nothing has changed yet.">
        Save
      </Button>,
    );
    expect(document.querySelector("[data-lock]")).toBeNull();
    expect(screen.getByRole("button")).toHaveAttribute("aria-busy", "true");
  });

  test("turning the reason on and off keeps the same button, its focus and its ref", () => {
    const ref = vi.fn();
    const { rerender } = render(
      <Button ref={ref} disabledReason={undefined}>
        Publish
      </Button>,
    );
    const button = screen.getByRole("button", { name: "Publish" });
    button.focus();
    // No reason yet: the wrapper takes no room.
    expect(button.parentElement).toHaveClass("contents");
    rerender(
      <Button ref={ref} disabledReason="Nothing has changed yet.">
        Publish
      </Button>,
    );
    expect(screen.getByRole("button", { name: "Publish" })).toBe(button);
    expect(button).toHaveFocus();
    expect(button).toHaveAttribute("aria-disabled", "true");
    expect(button.parentElement).toHaveAttribute("data-disabled-reason");
    rerender(
      <Button ref={ref} disabledReason={undefined}>
        Publish
      </Button>,
    );
    expect(screen.getByRole("button", { name: "Publish" })).toBe(button);
    expect(button).toHaveFocus();
    expect(document.querySelector("[data-lock]")).toBeNull();
    // Attached once, never detached and attached again.
    expect(ref.mock.calls.filter(([el]) => el === null)).toHaveLength(0);
  });

  test("a button never given a reason has no wrapper", () => {
    const { container } = render(<Button>Save</Button>);
    expect(container.firstChild).toBe(screen.getByRole("button"));
  });
});
