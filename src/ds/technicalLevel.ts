// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The viewer's technical level (M15 rule 3; design 6.7): a non-technical person gets fewer raw
 * settings and plain-language text, a technical one gets the JSON views open by default.
 *
 * It lives beside the design system rather than in M15's folder because the components that change
 * with it (`DetailOnDemand`, and every screen's raw-settings switch) are below the screens. M15's
 * onboarding profile provides the value (`TechnicalLevelProvider` in `screens/m15`); without one,
 * every reader gets the non-technical view.
 */
import { createContext, useContext } from "react";

export type TechnicalLevel = "non-technical" | "technical";

export const TechnicalLevelContext = createContext<TechnicalLevel>("non-technical");

export function useTechnicalLevel(): TechnicalLevel {
  return useContext(TechnicalLevelContext);
}

/**
 * The profile's `technical_level` as a view. The service stores the onboarding tool's free text
 * (at most 200 characters), so only the exact word `technical` (any case, trimmed) turns the
 * technical view on; anything else, or nothing, is the non-technical view. Defaulting the other way
 * would put raw JSON in front of somebody who never said they wanted it.
 */
export function technicalLevelOf(value: string | null | undefined): TechnicalLevel {
  return value?.trim().toLowerCase() === "technical" ? "technical" : "non-technical";
}
