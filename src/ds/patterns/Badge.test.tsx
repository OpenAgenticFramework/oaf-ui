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

describe("LockLine", () => {
  test("says who holds the lock as a status line, and offers Take over only when given", async () => {
    const onClick = vi.fn();
    const view = render(<LockLine data-testid="lock" message="Luis Romero is editing" takeOver={{ label: "Take over", onClick }} />);
    expect(screen.getByRole("status")).toBe(screen.getByTestId("lock"));
    // The line's text is exactly the message: the button is its own row item.
    expect(screen.getByTestId("lock")).toHaveTextContent(/^Luis Romero is editing$/);
    await userEvent.setup().click(screen.getByRole("button", { name: "Take over" }));
    expect(onClick).toHaveBeenCalledOnce();
    view.rerender(<LockLine message="Luis Romero is editing" />);
    expect(screen.queryByRole("button")).toBeNull();
  });
});
