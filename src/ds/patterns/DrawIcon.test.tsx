// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { render } from "@testing-library/react";
import { CircleX, Inbox } from "lucide-react";
import { expect, test } from "vitest";
import { DrawIcon } from "./DrawIcon";

test("test_draw_icon_gives_every_stroke_path_length_one_and_draws", () => {
  const { container } = render(<DrawIcon icon={CircleX} className="size-4" />);
  const svg = container.querySelector("svg")!;
  expect(svg).toHaveClass("fb-draw", "size-4");
  expect(svg).toHaveAttribute("aria-hidden", "true");
  const shapes = svg.querySelectorAll("path, circle, line");
  expect(shapes.length).toBeGreaterThan(1);
  for (const s of shapes) expect(s).toHaveAttribute("pathLength", "1");
});

test("test_draw_icon_illustrate_is_the_slow_draw", () => {
  const { container } = render(<DrawIcon icon={Inbox} illustrate />);
  expect(container.querySelector("svg")).toHaveClass("fb-draw", "fb-draw-illustrate");
});

test("test_draw_icon_not_playing_is_the_finished_icon", () => {
  const { container } = render(<DrawIcon icon={Inbox} play={false} illustrate />);
  const svg = container.querySelector("svg")!;
  expect(svg).not.toHaveClass("fb-draw");
  expect(svg).not.toHaveClass("fb-draw-illustrate");
});
