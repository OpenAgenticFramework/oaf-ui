// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import type { ComponentProps } from "react";
import { cn } from "../cn";
import "./switch.css";

/**
 * **A switch in a list row** (COMPONENTS.md "Switch"; HIG `toggles.md › Best practices`: "Use the switch toggle
 * style only in a list row. You don't need to supply a label in this situation because the content in the row
 * provides the context"). The native `<input type="checkbox" role="switch">`, so the keyboard, the form and the
 * accessible state are the browser's; it is drawn as a track and a knob that moves.
 *
 * It has no visible words: the row says what it turns on, and `aria-label` names it for a screen reader (required).
 * The whole 44 px box is the hit region.
 */
export function Switch({ className, "aria-label": label, ...props }: Omit<ComponentProps<"input">, "type" | "role"> & { "aria-label": string }) {
  return (
    <label className={cn("oaf-switch", className)}>
      <input {...props} type="checkbox" role="switch" aria-label={label} className="oaf-switch__input" />
      <span aria-hidden className="oaf-switch__track">
        <span className="oaf-switch__knob" />
      </span>
    </label>
  );
}
