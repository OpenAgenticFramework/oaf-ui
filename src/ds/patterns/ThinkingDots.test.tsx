// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { ThinkingDots } from "./ThinkingDots";

test("test_thinking_dots_are_hidden_and_the_word_carries_the_meaning", () => {
  const { container } = render(
    <p>
      Thinking
      <ThinkingDots className="ml-0.5" />
    </p>,
  );
  const dots = container.querySelector("[data-thinking-dots]")!;
  expect(dots).toHaveAttribute("aria-hidden", "true");
  expect(dots).toHaveClass("fb-dots", "ml-0.5");
  expect(dots.children).toHaveLength(3);
  expect(screen.getByText("Thinking")).toBeInTheDocument();
});
