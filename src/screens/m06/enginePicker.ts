// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * What the engine picker offers (oaf-ui#20): the release's engines from `listEngines`, and whether
 * the agent's provider is one the chosen engine can talk to.
 *
 * `supported_provider_protocols` is the engine's own declaration, so the warning follows the
 * descriptor and never the engine's name: an engine that learns a protocol stops being warned about
 * without a change here. Publish still refuses a mismatch (`engine.provider_unsupported`); this only
 * says so before the person saves.
 */
import type { components } from "../../api/schema";

type Engine = components["schemas"]["Engine"];

export interface EngineOption {
  engine_id: string;
  version: string;
}

/** `0.10.0` above `0.9.0`: numeric parts, compared in order. */
function newer(a: string, b: string): boolean {
  const pa = a.split(".").map((n) => Number.parseInt(n, 10) || 0);
  const pb = b.split(".").map((n) => Number.parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) > (pb[i] ?? 0);
  }
  return false;
}

/** Each engine once, at its newest version, `minimal` first and the rest in the release's order. */
export function engineChoices(engines: readonly Engine[]): EngineOption[] {
  const newest = new Map<string, string>();
  for (const e of engines) {
    const have = newest.get(e.engine_id);
    if (have === undefined || newer(e.version, have)) newest.set(e.engine_id, e.version);
  }
  const ids = [...newest.keys()].sort((a, b) => Number(b === "minimal") - Number(a === "minimal"));
  return ids.map((engine_id) => ({ engine_id, version: newest.get(engine_id) as string }));
}

/** Whether `protocol` is one the engine speaks; `true` while either is not known yet. */
export function providerFits(engine: Engine | undefined, protocol: string | null): boolean {
  if (!engine || protocol === null) return true;
  return engine.supported_provider_protocols.includes(protocol);
}
