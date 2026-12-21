// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** The mid-edge chevron: drawn only under reduced motion, at the middle of the edge's path, turned its way. */
import { act, render } from "@testing-library/react";
import type { ComponentProps } from "react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { withMidChevron } from "./Canvas";
import { EdgeMidChevron, MID_CHEVRON_D, midPlace, midTransform } from "./edgeMid";

/** A straight path from (0,0) to (length,0) along +x, or down +y, as jsdom has no geometry of its own. */
function fakeGeometry(direction: "x" | "y" = "x") {
  const proto = SVGElement.prototype as unknown as { getTotalLength?: () => number; getPointAtLength?: (n: number) => { x: number; y: number } };
  const saved = { total: proto.getTotalLength, point: proto.getPointAtLength };
  proto.getTotalLength = function (this: SVGElement) {
    const d = this.getAttribute("d") ?? "";
    const m = /L\s*(-?[\d.]+)[ ,](-?[\d.]+)/.exec(d);
    return m ? Math.hypot(Number(m[1]), Number(m[2])) : 100;
  };
  proto.getPointAtLength = (n: number) => (direction === "x" ? { x: n, y: 0 } : { x: 0, y: n });
  return () => {
    proto.getTotalLength = saved.total;
    proto.getPointAtLength = saved.point;
  };
}

function reducedMotion(on: boolean) {
  return vi.spyOn(window, "matchMedia").mockImplementation(
    (query: string) =>
      ({
        matches: on && query.includes("prefers-reduced-motion: reduce"),
        media: query,
        onchange: null,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false,
      }) as MediaQueryList,
  );
}

describe("midPlace", () => {
  let restore: () => void;
  afterEach(() => restore());

  test("the_middle_of_the_path_and_its_direction_there", () => {
    restore = fakeGeometry("y");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", "M0,0 L0,80");
    expect(midPlace(path)).toEqual({ x: 0, y: 40, angle: 90 });
    expect(midTransform({ x: 1.234, y: 40, angle: 90 })).toBe("translate(1.23 40) rotate(90)");
  });

  test("nothing_where_the_engine_cannot_measure", () => {
    restore = () => {};
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    expect(midPlace(path)).toBeNull();
  });
});

describe("EdgeMidChevron", () => {
  let restore: () => void = () => {};
  afterEach(() => {
    restore();
    vi.restoreAllMocks();
  });

  test("draws_nothing_while_motion_shows_the_way", () => {
    reducedMotion(false);
    const { container } = render(
      <svg>
        <EdgeMidChevron d="M0,0 L100,0" />
      </svg>,
    );
    expect(container.querySelector('[data-testid="edge-mid"]')).toBeNull();
  });

  test("under_reduced_motion_an_open_chevron_at_the_middle_of_the_path_it_is_given", () => {
    reducedMotion(true);
    restore = fakeGeometry("x");
    const { container } = render(
      <svg>
        <EdgeMidChevron d="M0,0 L100,0" className="oaf-ad__mid" data-active="true" />
      </svg>,
    );
    const mid = container.querySelector('[data-testid="edge-mid"]')!;
    expect(mid).toHaveAttribute("d", MID_CHEVRON_D);
    expect(mid).toHaveAttribute("aria-hidden", "true");
    expect(mid).toHaveClass("oaf-ad__mid");
    expect(mid).toHaveAttribute("data-active", "true");
    expect(mid).toHaveAttribute("transform", "translate(50 0) rotate(0)");
    expect(mid).not.toHaveAttribute("visibility");
  });

  test("hidden_until_it_could_be_placed", () => {
    reducedMotion(true);
    const { container } = render(
      <svg>
        <EdgeMidChevron d="M0,0 L100,0" />
      </svg>,
    );
    expect(container.querySelector('[data-testid="edge-mid"]')).toHaveAttribute("visibility", "hidden");
  });
});

describe("withMidChevron", () => {
  let restore: () => void = () => {};
  afterEach(() => {
    restore();
    vi.restoreAllMocks();
  });

  test("a_callers_edge_gets_the_chevron_on_the_path_it_draws_and_follows_a_new_path", async () => {
    reducedMotion(true);
    restore = fakeGeometry("x");
    // A stand-in for a caller's edge component: it draws React Flow's edge path, nothing else.
    function Line(props: { id: string; data?: { length?: number } }) {
      return <path id={props.id} className="react-flow__edge-path" d={`M0,0 L${props.data?.length ?? 100},0`} />;
    }
    const Edge = withMidChevron(Line as unknown as Parameters<typeof withMidChevron>[0]);
    const props = (length: number) => ({ id: "e1", data: { length } }) as unknown as ComponentProps<typeof Edge>;
    const view = render(
      <svg>
        <g className="react-flow__edge">
          <Edge {...props(100)} />
        </g>
      </svg>,
    );
    const mid = () => view.container.querySelector('[data-testid="edge-mid"]')!;
    expect(mid()).toHaveClass("oaf-edge-mid");
    expect(mid()).toHaveAttribute("transform", "translate(50 0) rotate(0)");
    // The edge redrew its path (its nodes moved): the chevron moves with it.
    view.container.querySelector(".react-flow__edge-path")!.setAttribute("d", "M0,0 L300,0");
    await act(async () => {});
    expect(mid()).toHaveAttribute("transform", "translate(150 0) rotate(0)");
  });
});
