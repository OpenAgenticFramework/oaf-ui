// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** The agent step's `keep_source` switch (oaf-orchestrator#9): off unless turned on, and named in both languages. */
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { FAKE_NODE_KINDS } from "../../api/fake.workflows";
import type { WorkflowNode } from "../../ds/canvas/graph";
import { i18n } from "../../i18n";
import { renderSignedIn } from "../harness";
import { NodePanel } from "./NodePanel";

afterEach(async () => {
  await i18n.changeLanguage("en");
});

async function panel(slug: string, settings: Record<string, unknown>) {
  const node: WorkflowNode = { id: "ask", kind: { slug, version: 1 }, settings, position: { x: 0, y: 0 }, mode: "per_item" };
  const changed: WorkflowNode[] = [];
  await renderSignedIn(new FakeApi(), () => (
    <NodePanel node={node} kind={FAKE_NODE_KINDS.find((k) => k.slug === slug)} problems={[]} editable onChange={(n) => changed.push(n)} onClose={() => {}} />
  ));
  return changed;
}

test.each(["agent.published", "agent.quick"])("%s offers it off, and turning it on sends true", async (slug) => {
  const changed = await panel(slug, {});
  const box = await screen.findByRole("checkbox", { name: "Keep the original item" });
  expect(box).not.toBeChecked();
  await userEvent.click(box);
  expect(changed.at(-1)!.settings).toEqual({ keep_source: true });
});

test("it is on when the step says so, and has a Spanish name", async () => {
  await i18n.changeLanguage("es");
  await panel("agent.published", { agent_id: "agt_1", keep_source: true });
  expect(await screen.findByRole("checkbox", { name: "Conservar el elemento original" })).toBeChecked();
});
