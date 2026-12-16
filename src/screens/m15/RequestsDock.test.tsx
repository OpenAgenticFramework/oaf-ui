// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The requests docked above the box (oaf-ui#141): a new request starts at its top, so the dock does not keep
 * where the previous card was scrolled and leave part of the new card under its sticky Approve and Reject.
 */
import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { RequestsDock } from "./builderPanelParts";

test("a new request starts at the top of the dock; the same request keeps where the person scrolled", () => {
  const { rerender } = render(
    <RequestsDock ids={["pa_first"]}>
      <p>First</p>
    </RequestsDock>,
  );
  const dock = screen.getByTestId("builder-requests");
  dock.scrollTop = 77;
  expect(dock.scrollTop).toBe(77);

  rerender(
    <RequestsDock ids={["pa_first"]}>
      <p>First, again</p>
    </RequestsDock>,
  );
  expect(dock.scrollTop).toBe(77);

  rerender(
    <RequestsDock ids={["pa_second"]}>
      <p>Second</p>
    </RequestsDock>,
  );
  expect(dock.scrollTop).toBe(0);
});

test("the dock keeps what takes focus clear of the sticky actions at its foot and of its top edge", () => {
  render(
    <RequestsDock ids={["pa_first"]}>
      <p>First</p>
    </RequestsDock>,
  );
  expect(screen.getByTestId("builder-requests").className).toContain("scroll-pb-20");
  expect(screen.getByTestId("builder-requests").className).toContain("scroll-pt-2");
});
