// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { useId, type ComponentProps, type ReactNode } from "react";
import { cn } from "../cn";
import "./switch.css";

/** A switch is named by its row's words (`aria-labelledby`) or, with no words beside it, by `aria-label`. */
type SwitchName = { "aria-label": string; "aria-labelledby"?: never } | { "aria-labelledby": string; "aria-label"?: never };

type InputProps = Omit<ComponentProps<"input">, "type" | "role" | "aria-label" | "aria-labelledby" | "aria-busy"> & {
  /**
   * A change is saving: with `disabled`, the switch keeps its full colour and shows the progress cursor
   * (`aria-busy`). Disabled without `busy` it is unavailable for now and looks it: dimmed, no progress cursor.
   */
  busy?: boolean;
};

/**
 * **A switch in a list row** (COMPONENTS.md "Switch"; HIG `toggles.md › Best practices`: "Use the switch toggle
 * style only in a list row. You don't need to supply a label in this situation because the content in the row
 * provides the context"). The native `<input type="checkbox" role="switch">`, so the keyboard, the form and the
 * accessible state are the browser's; it is drawn as a track and a knob that moves.
 *
 * It has no visible words of its own: the row says what it turns on. A row with words uses `SwitchRow`, which names
 * the switch by them; a row that already names the thing (a catalogue entry) passes `aria-label`.
 * The whole 44 px box is the hit region. The only place a screen draws a switch (lint rule `oaf/no-raw-switch`).
 * Disabled, it is dimmed unless `busy` says a change is saving (review 472 P2-1).
 */
export function Switch({ className, busy, ...props }: InputProps & SwitchName) {
  return (
    <label className={cn("oaf-switch", className)}>
      <input {...props} aria-busy={busy || undefined} type="checkbox" role="switch" className="oaf-switch__input" />
      <span aria-hidden className="oaf-switch__track">
        <span className="oaf-switch__knob" />
      </span>
    </label>
  );
}

/**
 * **A labelled switch row** (COMPONENTS.md "Switch row"; oaf-ui#466): the words at the start, the `Switch` at the
 * row's end, as a settings row on iPhone and Mac (HIG `toggles.md`). The words are the switch's `<label>`, so the
 * whole row of words toggles it and its accessible name is what is seen; `hint` sits under the words and reaches the
 * switch through `aria-describedby` (with any `aria-describedby` passed in, an error for one). The row is capped at a
 * readable width so the switch stays near its words on a wide screen, and the words wrap at large text.
 */
export function SwitchRow({
  label,
  hint,
  className,
  id,
  "aria-describedby": describedBy,
  ...props
}: InputProps & { label: ReactNode; hint?: ReactNode }) {
  const own = useId();
  const inputId = id ?? `${own}-switch`;
  const labelId = `${own}-label`;
  const hintId = `${own}-hint`;
  const described = [hint ? hintId : undefined, describedBy].filter(Boolean).join(" ") || undefined;
  return (
    <div className={cn("oaf-switch-row", className)}>
      <label htmlFor={inputId} id={labelId} className="oaf-switch-row__text">
        {label}
      </label>
      <Switch {...props} id={inputId} aria-labelledby={labelId} aria-describedby={described} />
      {hint && (
        <div id={hintId} className="oaf-switch-row__hint">
          {hint}
        </div>
      )}
    </div>
  );
}
