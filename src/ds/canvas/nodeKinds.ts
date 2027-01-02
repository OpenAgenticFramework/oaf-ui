// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Node kinds as the API serves them (`listNodeKinds`, M08 section 3's `NodeKind` model) and the port
 * rule of oaf-kernel's `workflows/node_kinds.py`: two port families depend on settings (`logic.switch`
 * has `case_1` … `case_<n>` for its `cases`, `logic.merge` has `in_1` … `in_<n>` for its `inputs`), and
 * a node whose `on_error` is `error_edge` also has an output port `error`.
 */
import type { NodeMode, WorkflowNode } from "./graph";

addCatalogue(canvasScreenWords);
import { addCatalogue } from "../../i18n/lazy";
import canvasScreenWords from "../../i18n/lazy/canvasScreen.json";

export type NodeKindGroup = "trigger" | "agent" | "logic" | "data" | "tool" | "human" | "output";
export const NODE_KIND_GROUPS: readonly NodeKindGroup[] = ["trigger", "agent", "logic", "data", "tool", "human", "output"];

export interface NodeKind {
  slug: string;
  version: number;
  group: NodeKindGroup;
  step: "platform" | "box";
  default_mode: NodeMode;
  modes: readonly NodeMode[];
  inputs: readonly string[];
  outputs: readonly string[];
  settings_schema: Record<string, unknown>;
  /** A catalogue key, `node_kind.<slug>`. */
  label_key: string;
  deprecated: boolean;
}

export type NodeKindIndex = ReadonlyMap<string, NodeKind>;

export function kindKey(slug: string, version: number): string {
  return `${slug}@${version}`;
}

export function indexKinds(kinds: readonly NodeKind[]): NodeKindIndex {
  return new Map(kinds.map((k) => [kindKey(k.slug, k.version), k]));
}

export function kindOf(kinds: NodeKindIndex, node: WorkflowNode): NodeKind | undefined {
  return kinds.get(kindKey(node.kind.slug, node.kind.version));
}

/** The kinds a person may add: the newest version of each slug, not deprecated. */
export function addableKinds(kinds: readonly NodeKind[]): NodeKind[] {
  const newest = new Map<string, NodeKind>();
  for (const k of kinds) {
    if (k.deprecated) continue;
    const seen = newest.get(k.slug);
    if (!seen || seen.version < k.version) newest.set(k.slug, k);
  }
  return [...newest.values()];
}

/** `(inputs, outputs)` of `node`, in a stable order: the kind's own order, families expanded. */
export function portsOf(kind: NodeKind, node: WorkflowNode): { inputs: string[]; outputs: string[] } {
  const resolve = (names: readonly string[]): string[] => {
    const out: string[] = [];
    for (const name of names) {
      if (name === "case_<n>") {
        const cases = node.settings.cases;
        const count = Array.isArray(cases) ? cases.length : 0;
        for (let i = 1; i <= count; i++) out.push(`case_${i}`);
      } else if (name === "in_<n>") {
        const inputs = node.settings.inputs;
        const count = typeof inputs === "number" && Number.isInteger(inputs) ? Math.min(inputs, 10) : 0;
        for (let i = 1; i <= count; i++) out.push(`in_${i}`);
      } else {
        out.push(name);
      }
    }
    return out;
  };
  const outputs = resolve(kind.outputs);
  if (node.on_error === "error_edge" && !outputs.includes("error")) outputs.push("error");
  return { inputs: resolve(kind.inputs), outputs };
}

/** The catalogue key and parameters of a port's label. */
export function portLabel(port: string): { key: string; vars?: Record<string, unknown> } {
  const family = /^(case|in)_(\d+)$/.exec(port);
  if (family) return { key: `canvas.port.${family[1]}`, vars: { n: Number(family[2]) } };
  return { key: `canvas.port.${port}` };
}
