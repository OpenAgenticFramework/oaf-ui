// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import type { LucideIcon } from "lucide-react";
import { useId, type ComponentProps } from "react";
import { cn } from "../cn";
import "./segmented.css";

export interface SegmentedOption<T extends string> {
  value: T;
  /** The word on the segment (translated by the caller). */
  label: string;
  /** What the choice is, drawn before the word (the accent marks the checked one's). */
  icon?: LucideIcon;
}

export type SegmentedProps<T extends string> = Omit<ComponentProps<"div">, "onChange" | "defaultValue"> & {
  /** The group's accessible name ("Send to", "Run on"). */
  label: string;
  options: readonly SegmentedOption<T>[];
  value: T;
  onValueChange: (value: T) => void;
  /** The radios' shared name; a unique one by default. */
  name?: string;
  /**
   * Show only each option's icon (every option needs one); the word stays the radio's name and shows as a
   * tooltip on hover. For a tool row with no room for words (Diagram | List beside a run picker).
   */
  iconOnly?: boolean;
};

/**
 * One choice among two or three, side by side: the Chat target and the workflow's Run target
 * ("Published v3 | Draft"; COMPONENTS.md "Chat target", "Segmented view switch").
 *
 * **A radio group of native radios.** The radio is the control (arrow keys move and pick, a screen
 * reader hears "radio, 1 of 2, checked"); the label around it is what is seen. The checked segment has
 * the surface fill, a strong edge, semibold weight and an accent icon, so the choice never rests on
 * colour alone. Below 600 px it stretches to the full width (not `iconOnly`). Controlled only: the caller owns the
 * choice (and remembers it, where it is remembered). Not for actions, and not for more than three.
 * Any other prop (`data-testid`, `className`) goes to the group. See `src/ds/LAYOUT.md`.
 */
export function Segmented<T extends string>({ label, options, value, onValueChange, name, iconOnly, className, ...rest }: SegmentedProps<T>) {
  const own = useId();
  const group = name ?? own;
  return (
    <div role="radiogroup" aria-label={label} {...rest} className={cn("oaf-segmented", className)} data-icon-only={iconOnly ? "" : undefined}>
      {options.map(({ value: v, label: word, icon: Icon }) => (
        <label key={v} className="oaf-segmented__item" data-checked={v === value ? "" : undefined} title={iconOnly ? word : undefined}>
          <input type="radio" className="oaf-segmented__input" name={group} value={v} checked={v === value} onChange={() => onValueChange(v)} />
          {Icon && <Icon aria-hidden className="size-icon-sm" />}
          {iconOnly ? <span className="sr-only">{word}</span> : word}
        </label>
      ))}
    </div>
  );
}
