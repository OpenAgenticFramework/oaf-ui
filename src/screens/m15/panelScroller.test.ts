// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { describe, expect, it } from "vitest";
import { scrollerOf } from "./panelScroller";

function panelWithView(view: { scrollHeight: number; clientHeight: number }) {
  const panel = document.createElement("section");
  panel.className = "oaf-rpanel";
  const el = document.createElement("div");
  el.className = "oaf-panel-view";
  Object.defineProperty(el, "scrollHeight", { value: view.scrollHeight });
  Object.defineProperty(el, "clientHeight", { value: view.clientHeight });
  panel.append(el);
  return { panel, el };
}

describe("scrollerOf", () => {
  it("is the view while the view scrolls", () => {
    const { el } = panelWithView({ scrollHeight: 900, clientHeight: 300 });
    expect(scrollerOf(el)).toBe(el);
  });

  it("is the docked panel when the view does not scroll (at its floor)", () => {
    const { panel, el } = panelWithView({ scrollHeight: 3000, clientHeight: 3000 });
    expect(scrollerOf(el)).toBe(panel);
  });

  it("is the view when there is no docked panel around it", () => {
    const el = document.createElement("div");
    expect(scrollerOf(el)).toBe(el);
  });
});
