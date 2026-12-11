// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { render } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { CircleHelp, Merge, Zap } from "lucide-react";
import { expect, test } from "vitest";
import { FAKE_NODE_KINDS } from "../../api/fake.workflows";
import { createI18n } from "../../i18n";
import { DefaultNodeContent } from "./Canvas";
import { GROUP_ICONS, SLUG_ICONS, nodeIconFor } from "./nodeIcon";
import { indexKinds, kindOf } from "./nodeKinds";

const served = new Set(FAKE_NODE_KINDS.map((k) => k.slug));

test("every_slug_the_icon_table_names_is_a_kind_the_api_serves", () => {
  // A misspelt slug would silently fall back to its group's icon, so the table is checked against
  // the served catalogue rather than trusted.
  const unknown = Object.keys(SLUG_ICONS).filter((slug) => !served.has(slug));
  expect(unknown).toEqual([]);
});

test("every_served_kind_gets_an_icon_and_none_is_the_unknown_mark", () => {
  const known = new Set([...Object.values(SLUG_ICONS), ...Object.values(GROUP_ICONS)]);
  for (const kind of FAKE_NODE_KINDS) {
    const icon = nodeIconFor(kind);
    expect(known.has(icon), kind.slug).toBe(true);
    expect(icon, kind.slug).not.toBe(CircleHelp);
  }
});

test("a_slug_that_names_an_object_property_falls_back_to_its_group", () => {
  expect(nodeIconFor({ slug: "constructor", group: "data" })).toBe(GROUP_ICONS.data);
  expect(nodeIconFor({ slug: "toString", group: "logic" })).toBe(GROUP_ICONS.logic);
});

test("a_kind_the_table_does_not_name_takes_its_groups_icon_and_an_unknown_kind_the_question_mark", () => {
  expect(nodeIconFor({ slug: "trigger.added_later", group: "trigger" })).toBe(GROUP_ICONS.trigger);
  expect(GROUP_ICONS.trigger).toBe(Zap);
  // A named kind takes its own icon over its group's.
  expect(nodeIconFor({ slug: "logic.merge", group: "logic" })).toBe(Merge);
  expect(Merge).not.toBe(GROUP_ICONS.logic);
  expect(nodeIconFor(undefined)).toBe(CircleHelp);
});

test("a_canvas_node_shows_its_kinds_icon_beside_its_name", () => {
  const i18n = createI18n("en");
  const kinds = indexKinds(FAKE_NODE_KINDS);
  const merge = { id: "join", kind: { slug: "logic.merge", version: 1 }, settings: {}, position: { x: 0, y: 0 }, mode: "per_item" as const };
  const lost = { ...merge, id: "lost", kind: { slug: "gone.kind", version: 9 } };
  const { container, getByText } = render(
    <I18nextProvider i18n={i18n}>
      <DefaultNodeContent node={merge} kind={kindOf(kinds, merge)} problems={[]} state={undefined} mode="edit" />
      <DefaultNodeContent node={lost} kind={kindOf(kinds, lost)} problems={[]} state={undefined} mode="edit" />
    </I18nextProvider>,
  );
  expect(getByText("join")).toBeVisible();
  // The kind is still named in words beside the icon.
  expect(getByText(i18n.t("node_kind.logic.merge"))).toBeVisible();
  const icons = [...container.querySelectorAll("[data-node-icon]")];
  expect(icons.map((i) => i.getAttribute("data-node-icon"))).toEqual(["logic.merge", "unknown"]);
  // Decoration only: the kind's name is written beside it.
  expect(icons.every((i) => i.getAttribute("aria-hidden") === "true")).toBe(true);
});
