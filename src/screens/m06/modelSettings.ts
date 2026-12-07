// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Which model settings the profile shows** (design 6.6, the phase 3 plan's Task 3c): reasoning
 * strategy, creativity and max tokens are each shown **only when the model's catalogue entry and the
 * engine's descriptor both support it**. A setting nobody can use is not a disabled control; it is
 * not there.
 *
 * - The model side is M04's catalogue entry (`ModelInfo`): reasoning needs at least one
 *   `capabilities.reasoning_modes`; creativity and max tokens need the entry itself (a model the
 *   catalogue does not know is a model nothing is known about).
 * - The engine side is the names the engine's descriptor lists in `supported_settings` (M07). oaf-api
 *   does not serve engine descriptors yet, so a draft passes `null`, which shows none of the three.
 *   A published version passes the settings its frozen definition carries: publish checked those
 *   against the descriptor with `validate_settings`, so they are what the engine supported then.
 */
import type { components } from "../../api/schema";

export type ModelInfo = components["schemas"]["ModelInfo"];
export type ModelSetting = "reasoning_strategy" | "creativity" | "max_tokens";

export const MODEL_SETTINGS: readonly ModelSetting[] = ["reasoning_strategy", "creativity", "max_tokens"];

export function visibleModelSettings(model: ModelInfo | null | undefined, engineSupports: ReadonlySet<string> | null): ModelSetting[] {
  if (!model || engineSupports === null) return [];
  return MODEL_SETTINGS.filter((setting) => {
    if (!engineSupports.has(setting)) return false;
    if (setting === "reasoning_strategy") return (model.capabilities?.reasoning_modes ?? []).length > 0;
    return true;
  });
}
