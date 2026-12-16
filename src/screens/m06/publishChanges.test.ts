// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** What the agent page's publish step names as changed since the live version (oaf-ui#145, N6). */
import { expect, test } from "vitest";
import type { Agent } from "./agents";
import type { FrozenAgent } from "./profile";
import { publishChanges } from "./publishChanges";

const live = (): FrozenAgent =>
  ({
    configuration: { name: "Triage bot", prompt: "Sort tickets.", guidelines: null },
    engine_id: "minimal",
    engine_version: "0.4.0",
    engine_settings: {},
    model: { model: { provider_id: "prv_1", model_name: "model-1" }, provider_ids: ["prv_1"], fallback: [{ provider_id: "prv_2", model_name: "spare" }] },
    memory: { conversation: false, notes: false, notes_scope: "agent" },
    tools: [{ pin: { tool_id: "web.fetch", schema_version: 1, package: null, package_version: null, identity_digest: null }, approval_off: false, safe_after_untrusted: false }],
    limits: { idle_pause_s: 600, max_steps: 50, max_run_time_s: 900, max_spend: "5.00" },
    examples: [],
    allowed_hosts: ["a.example", "b.example"],
    bound_connection_ids: [],
    child_agents: [],
    runner_labels: [],
    summary_only: false,
    long_lived: false,
  }) as FrozenAgent;

const draft = (over: Partial<Agent> = {}): Agent =>
  ({
    name: "Triage bot",
    prompt: "Sort tickets.",
    guidelines: null,
    model: { provider_id: "prv_1", model_name: "model-1" },
    fallback: "use_tenant",
    memory: { conversation: false, notes: false, notes_scope: "agent" },
    tools: [{ tool_id: "web.fetch", schema_version: 1, approval_off: false, safe_after_untrusted: false }],
    max_steps: null,
    max_run_time: null,
    idle_pause: null,
    max_spend: "5",
    examples: [],
    allowed_hosts: ["b.example", "a.example"],
    connections: [],
    child_agents: [],
    summary_only: false,
    long_lived: false,
    ...over,
  }) as Agent;

test("a draft equal to the live version names nothing, though the frozen definition filled in what the draft left to the workspace", () => {
  // Fallback left to the workspace, limits left empty, money written "5" against "5.00", hosts in another order.
  expect(publishChanges(draft(), live())).toEqual([]);
  expect(publishChanges(draft({ model: null }), live())).toEqual([]);
});

test("each changed field is named once, in the profile's order", () => {
  const changed = draft({
    prompt: "Sort tickets by urgency.",
    tools: [{ tool_id: "web.fetch", schema_version: 1, approval_off: true, safe_after_untrusted: false }],
    max_steps: 12,
    max_spend: "6",
    memory: { conversation: true, notes: false, notes_scope: "agent" },
    fallback: [],
  });
  expect(publishChanges(changed, live())).toEqual(["prompt", "fallback", "tools", "memory", "max_steps", "max_spend"]);
});
