// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { render, screen } from "@testing-library/react";
import { Hand, PencilLine } from "lucide-react";
import { expect, test } from "vitest";
import { Ribbon } from "./ribbon";

test("the Needs you flag wears the solid needs-you treatment, not warning; other flags keep their tone", () => {
  render(
    <Ribbon
      side="right"
      label="Chat"
      expanded={false}
      controls="panel"
      flags={[
        { id: "needs-you", icon: Hand, label: "Needs you", description: "A person is waited for", tone: "warning" },
        { id: "draft", icon: PencilLine, label: "Unpublished", tone: "warning" },
      ]}
    />,
  );
  const needs = document.querySelector('[data-flag="needs-you"]');
  expect(needs).toHaveAttribute("data-tone", "needs-you");
  expect(needs).toHaveClass("bg-needs-you", "text-fg-on-needs-you");
  expect(needs?.className).not.toContain("warning");
  expect(document.querySelector('[data-flag="draft"]')).toHaveClass("bg-warning-bg");
  expect(screen.getByRole("button", { name: "Chat (A person is waited for) (Unpublished)" })).toBeVisible();
});
