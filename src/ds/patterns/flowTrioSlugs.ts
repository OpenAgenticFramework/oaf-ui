// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **What a workflow takes, does and gives** (the flow trio): the closed sets of the three symbols a card's header
 * shows, INPUT, PROCESS and OUTPUT, each with "unclassified" for a slot nothing says (drawn "under construction"
 * while the workflow is still a draft: `isIncompleteDraft`).
 *
 * The slugs are the ones of the contract amendment (M08-workflows, OpenAgenticFramework#193) and of oaf-api's
 * `m08_workflows/trio.py`. They live here only, so a rename is one edit; the sprite (`FlowTrio.tsx`) and the words
 * (`i18n/lazy/flowTrio.json`) are keyed by them, and a test fails when one of the three misses a slug.
 *
 * Deterministic, no inference: whoever fills a trio reads it from a definition (the API, later) or from a fixed
 * table (`TEMPLATE_TRIOS` in `screens/starters/starters.ts`).
 */

export const FLOW_INPUTS = ["manual", "schedule", "api", "email", "feed", "event", "form", "chat", "file"] as const;
/** Order matters to the API's rule only: human approval first, then agent, tool, decision, loop, wait, transform. */
export const FLOW_PROCESSES = ["approval", "agent", "tool", "decision", "loop", "wait", "transform"] as const;
export const FLOW_OUTPUTS = ["notify", "document", "api", "record", "external", "handoff", "report"] as const;
export const UNCLASSIFIED = "unclassified";

export type FlowInput = (typeof FLOW_INPUTS)[number] | typeof UNCLASSIFIED;
export type FlowProcess = (typeof FLOW_PROCESSES)[number] | typeof UNCLASSIFIED;
export type FlowOutput = (typeof FLOW_OUTPUTS)[number] | typeof UNCLASSIFIED;

export interface Trio {
  input: FlowInput;
  process: FlowProcess;
  output: FlowOutput;
}

export type Stage = keyof Trio;
export const STAGES: readonly Stage[] = ["input", "process", "output"];

/** Every slug of a stage, "unclassified" last. */
export const SLUGS: { readonly [S in Stage]: readonly Trio[S][] } = {
  input: [...FLOW_INPUTS, UNCLASSIFIED],
  process: [...FLOW_PROCESSES, UNCLASSIFIED],
  output: [...FLOW_OUTPUTS, UNCLASSIFIED],
};

/**
 * Whether every slot of `trio` is a slug of this set: a trio read from the API with a slug this build has no symbol
 * or words for (one added to the contract later) is shown as no header at all, never as a blank symbol.
 */
export function isKnownTrio(trio: { readonly [S in Stage]: string }): trio is Trio {
  return STAGES.every((stage) => (SLUGS[stage] as readonly string[]).includes(trio[stage]));
}

/** The sprite symbol of a slot: one per stage and slug, "unclassified" shared by the three. */
export function symbolId(stage: Stage, slug: string): string {
  return slug === UNCLASSIFIED ? "oaf-flow-unclassified" : `oaf-flow-${stage}-${slug}`;
}

/**
 * The "under construction" symbol: what an **incomplete draft** (`isIncompleteDraft`) shows in each slot nothing says
 * yet, instead of the generic "unclassified" one, with the words `flowTrio.incomplete`.
 */
export const INCOMPLETE_ID = "oaf-flow-incomplete";

/**
 * Whether a workflow is an incomplete draft: still a draft, with a trio that has at least one unclassified slot (its
 * graph has no trigger, no step or no output yet). A published workflow whose stored trio still holds unclassified
 * (old data) is not one: it keeps the generic symbol.
 */
export function isIncompleteDraft(state: "draft" | "published", trio: Trio): boolean {
  return state === "draft" && STAGES.some((stage) => trio[stage] === UNCLASSIFIED);
}

/** The arrow between two symbols, in the direction the data goes. */
export const ARROW_ID = "oaf-flow-arrow";

/** Its words: `flowTrio.<stage>.<slug>`, or `flowTrio.unclassified`. */
export function wordKey(stage: Stage, slug: string): string {
  return slug === UNCLASSIFIED ? "flowTrio.unclassified" : `flowTrio.${stage}.${slug}`;
}

/** The class a card puts on itself so the header moves while the card is hovered or holds the focus. */
export const FLOW_HOST = "oaf-flow-host";
