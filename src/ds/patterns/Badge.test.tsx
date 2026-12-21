// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Pause } from "lucide-react";
import { describe, expect, test, vi } from "vitest";
import { Badge } from "./Badge";
import { LockLine } from "./LockLine";

describe("Badge", () => {
  test("the warning tone uses the timed-out triple, with its icon and word", () => {
    render(
      <Badge tone="warning" icon={Pause}>
        Paused
      </Badge>,
    );
    const badge = screen.getByText("Paused");
    expect(badge).toHaveAttribute("data-tone", "warning");
    expect(badge).toHaveClass("border-run-timed-out", "bg-run-timed-out-bg", "text-run-timed-out-fg");
    expect(badge.querySelector("[data-icon]")).not.toBeNull();
  });

  test("passes a test id, a title and aria props to the chip itself", () => {
    render(
      <Badge data-testid="paused-badge" title="Triggers are paused" aria-describedby="why">
        Paused
      </Badge>,
    );
    const badge = screen.getByTestId("paused-badge");
    expect(badge).toHaveTextContent("Paused");
    expect(badge).toHaveAttribute("title", "Triggers are paused");
    expect(badge).toHaveAttribute("aria-describedby", "why");
    expect(badge).toHaveAttribute("data-tone", "neutral");
  });
});

describe("Badge feedback tones", () => {
  test.each([
    ["ok", "lucide-circle-check"],
    ["warning", "lucide-triangle-alert"],
    ["danger", "lucide-circle-x"],
    ["activity", "lucide-loader-circle"],
    ["needs-you", "lucide-hand"],
  ] as const)("%s has its own icon when the caller gives none", (tone, icon) => {
    render(<Badge tone={tone}>Word</Badge>);
    expect(screen.getByText("Word").querySelector("[data-icon]")).toHaveClass(icon);
  });

  test("neutral takes the caller's icon only", () => {
    render(<Badge>Off</Badge>);
    expect(screen.getByText("Off").querySelector("svg")).toBeNull();
  });

  test("activity turns, with a dashed circle as its still twin; needs-you is the solid chip", () => {
    render(
      <>
        <Badge tone="activity">Importing</Badge>
        <Badge tone="needs-you">Needs you</Badge>
      </>,
    );
    const activity = screen.getByText("Importing");
    expect(activity).toHaveClass("bg-activity-bg", "text-activity");
    expect(activity.querySelector("[data-icon]")).toHaveClass("fb-spin", "motion-reduce:hidden");
    expect(activity.querySelector("[data-static-twin]")).toHaveClass("hidden", "motion-reduce:inline");
    expect(screen.getByText("Needs you")).toHaveClass("bg-needs-you", "text-fg-on-needs-you");
  });

  test("the caller's icon still wins", () => {
    render(
      <Badge tone="warning" icon={Pause}>
        Paused
      </Badge>,
    );
    expect(screen.getByText("Paused").querySelector("[data-icon]")).toHaveClass("lucide-pause");
  });
});

describe("LockLine", () => {
  test("says who holds the lock as a status line, and offers Take over only when given", async () => {
    const onClick = vi.fn();
    const view = render(<LockLine data-testid="lock" message="Luis Romero is editing" takeOver={{ label: "Take over", onClick }} />);
    expect(screen.getByRole("status")).toBe(screen.getByTestId("lock"));
    // The line's text is exactly the message: the button is its own row item.
    expect(screen.getByTestId("lock")).toHaveTextContent(/^Luis Romero is editing$/);
    await userEvent.setup().click(screen.getByRole("button", { name: "Take over" }));
    expect(onClick).toHaveBeenCalledOnce();
    expect(document.querySelector("[data-lock]")).toHaveClass("text-blocked", "fb-settle");
    view.rerender(<LockLine message="Luis Romero is editing" />);
    expect(screen.queryByRole("button")).toBeNull();
  });

  test("Take over is busy while it is on its way: its gerund, aria-busy, and a press does nothing", async () => {
    const onClick = vi.fn();
    render(<LockLine message="Luis Romero is editing" takeOver={{ label: "Take over", onClick, busy: true, busyLabel: "Taking over" }} />);
    const button = screen.getByRole("button", { name: /Taking over/ });
    expect(button).toHaveAttribute("aria-busy", "true");
    expect(button).toHaveAttribute("aria-disabled", "true");
    await userEvent.setup().click(button);
    expect(onClick).not.toHaveBeenCalled();
  });
});
