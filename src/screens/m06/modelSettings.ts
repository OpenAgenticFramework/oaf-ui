// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Which model settings a draft offers** (design 6.6, oaf-ui#52): reasoning strategy, creativity
 * and max tokens. A setting nobody can use is not a disabled control; it is not there.
 *
 * The rule follows what oaf-api accepts at publish, not more and not less:
 *
 * - **Reasoning strategy** is an engine setting as well as a model mode (M07 ruling 2). Publish
 *   refuses it unless the engine's descriptor lists `reasoning_strategy` in `supported_settings`
 *   (`agent.setting_unsupported`) and every model that may answer has the mode
 *   (`agent.model_lacks_capability`). So it is offered only when the chosen model has at least one
 *   `capabilities.reasoning_modes` and the engine (from `listEngines`) lists it. The fallback models
 *   are not checked here: a fallback lacking the mode is refused at publish and shown by its key.
 * - **Creativity and max tokens** are model settings. Publish does not check them against the
 *   descriptor, so they are offered whenever the model's catalogue entry is known (a model the
 *   catalogue does not know is a model nothing is known about).
 *
 * A setting the draft already holds is always shown, so a value the rule would now hide can still be
 * seen and cleared rather than being refused at publish with no field to fix it in. A reasoning
 * strategy held that way can only be cleared, never changed to another mode publish would refuse.
 */
import type { components } from "../../api/schema";

export type ModelInfo = components["schemas"]["ModelInfo"];
export type ModelSetting = "reasoning_strategy" | "creativity" | "max_tokens";

export const MODEL_SETTINGS: readonly ModelSetting[] = ["reasoning_strategy", "creativity", "max_tokens"];

/** The reasoning modes the model offers, or none. */
export function reasoningModes(model: ModelInfo | null | undefined): string[] {
  return model?.capabilities?.reasoning_modes ?? [];
}

/**
 * The settings to offer. `engineSupports` is the engine descriptor's `supported_settings`, or `null`
 * while it is not known (the engines read is in flight, or the draft names no engine).
 */
export function visibleModelSettings(model: ModelInfo | null | undefined, engineSupports: ReadonlySet<string> | null): ModelSetting[] {
  if (!model) return [];
  return MODEL_SETTINGS.filter((setting) => {
    if (setting === "reasoning_strategy") return engineSupports !== null && engineSupports.has(setting) && reasoningModes(model).length > 0;
    return true;
  });
}

/**
 * A creativity as typed: empty (no value of the agent's own), or a number from 0 to 1. Exponent
 * form is accepted because a small stored value reads back that way (`String(1e-7)` is `"1e-7"`),
 * and refusing it would block every save of that draft.
 */
export function creativityValid(text: string): boolean {
  const s = text.trim();
  if (s === "") return true;
  if (!/^(\d+(\.\d*)?|\.\d+)(e[-+]?\d+)?$/i.test(s)) return false;
  const n = Number(s);
  return n >= 0 && n <= 1;
}

/** The largest max tokens oaf-api can store: its column is a Postgres `integer`. */
export const MAX_TOKENS_LIMIT = 2_147_483_647;

/** Max tokens as typed: empty, or a whole number from 1 to `MAX_TOKENS_LIMIT`. */
export function maxTokensValid(text: string): boolean {
  const s = text.trim();
  return s === "" || (/^\d+$/.test(s) && Number(s) >= 1 && Number(s) <= MAX_TOKENS_LIMIT);
}
