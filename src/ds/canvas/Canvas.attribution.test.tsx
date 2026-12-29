// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { act, render } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { expect, test } from "vitest";
import { createI18n } from "../../i18n";
import { Canvas } from "./Canvas";
import { CATALOGUE_V1 } from "./fixtures";
import type { WorkflowGraph } from "./graph";
import type { CanvasMode } from "./types";

const GRAPH: WorkflowGraph = {
  nodes: [
    { id: "a", kind: { slug: "data.set", version: 1 }, settings: {}, position: { x: 0, y: 0 }, mode: "per_item" },
    { id: "b", kind: { slug: "data.set", version: 1 }, settings: {}, position: { x: 300, y: 0 }, mode: "per_item" },
  ],
  edges: [{ from_node: "a", from_port: "main", to_node: "b", to_port: "main" }],
};

// Every canvas in the app (agent page, workflow editor, older versions, run page) renders through `Canvas`, and the
// lint config refuses `ReactFlow` anywhere else, so its three modes cover them all.
test.each<CanvasMode>(["edit", "readonly", "run"])("test_no_flow_attribution_in_%s_mode", async (mode) => {
  render(
    <I18nextProvider i18n={createI18n("en")}>
      <div style={{ width: 800, height: 600 }}>
        <Canvas graph={GRAPH} kinds={CATALOGUE_V1} mode={mode} label="Flow" states={mode === "run" ? { a: "done", b: "running" } : undefined} />
      </div>
    </I18nextProvider>,
  );
  await act(async () => {});
  expect(document.querySelector(".react-flow")).not.toBeNull();
  expect(document.querySelector(".react-flow__attribution")).toBeNull();
});
