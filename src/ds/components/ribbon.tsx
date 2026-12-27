// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { ChevronLeft, ChevronRight, type LucideIcon } from "lucide-react";
import type { ComponentProps, Ref } from "react";
import { cn } from "../cn";
import "./layout.css";

export type RibbonFlagTone = "neutral" | "info" | "warning" | "danger" | "needs-you";

/** What must not hide while a container is closed: an icon and a short word, with the full phrase for screen readers. */
export interface RibbonFlag {
  /** Stable key. */
  id: string;
  icon: LucideIcon;
  /** The short visible word ("Unpublished"). */
  label: string;
  /** The full phrase, read in the ribbon's name ("Unpublished changes"); defaults to `label`. */
  description?: string;
  tone?: RibbonFlagTone;
}

export interface RibbonProps extends Omit<ComponentProps<"button">, "children" | "ref"> {
  /** The edge it is attached to; the container it opens comes from that edge. */
  side: "left" | "right";
  /** The visible word, also the start of its accessible name ("Menu", "Chat"). */
  label: string;
  icon?: LucideIcon;
  flags?: readonly RibbonFlag[];
  /** Whether the container it opens is open: the ribbon then travels away with it and leaves the tab order. */
  expanded: boolean;
  /** The id of the container it opens. */
  controls: string;
  /** "Alt+Shift+C": announced, not bound (the container binds its shortcuts). */
  keyshortcuts?: string;
  ref?: Ref<HTMLButtonElement>;
}

const FLAG_TONE: Record<RibbonFlagTone, string> = {
  neutral: "border-border-strong bg-subtle text-fg",
  info: "border-info-border bg-info-bg text-fg [&_svg]:text-info",
  warning: "border-warning-border bg-warning-bg text-fg [&_svg]:text-warning",
  danger: "border-danger-border bg-danger-bg text-fg [&_svg]:text-danger",
  // Needs you is the one solid status (feedback states, waiting on a person B): the teal fill, its own text.
  "needs-you": "border-transparent bg-needs-you text-fg-on-needs-you [&_svg]:text-fg-on-needs-you",
};

/** A flag with the id "needs-you" always wears the Needs you treatment, whatever tone its caller gave it. */
function flagTone(flag: RibbonFlag): RibbonFlagTone {
  return flag.id === "needs-you" ? "needs-you" : (flag.tone ?? "neutral");
}

/**
 * A tab attached to a screen edge that reopens its container (the right panel, the nav drawer). It sits at
 * `--oaf-shell-ribbon-top`, the same line as the × of what it opens, so both ribbons are level. While the
 * container is open it is `inert` (out of the tab order and the accessibility tree) and slides away with
 * it; the container moves focus back to it on close. Its name is its word plus each flag's phrase
 * ("Chat (Unpublished changes)"); each flag shows an icon and a short word, hidden from AT as a repeat.
 */
export function Ribbon({ side, label, icon: Icon, flags = [], expanded, controls, keyshortcuts, className, ref, ...props }: RibbonProps) {
  const Chevron = side === "left" ? ChevronRight : ChevronLeft;
  // The name is the visible word first (WCAG 2.5.3), then each flag's full phrase: "Chat (Unpublished changes)".
  const name = flags.length > 0 ? `${label} ${flags.map((f) => `(${f.description ?? f.label})`).join(" ")}` : undefined;
  return (
    <button
      ref={ref}
      type="button"
      className={cn("oaf-ribbon hit-target", className)}
      data-side={side}
      data-state={expanded ? "hidden" : "shown"}
      aria-label={name}
      aria-expanded={expanded}
      aria-controls={controls}
      aria-keyshortcuts={keyshortcuts}
      inert={expanded}
      {...props}
    >
      <span className="oaf-ribbon__line">
        {Icon && <Icon aria-hidden className="size-icon-sm shrink-0 text-fg-muted" />}
        <span className="oaf-ribbon__label">{label}</span>
        <Chevron aria-hidden className="size-icon-sm shrink-0 text-fg-muted" />
      </span>
      {flags.length > 0 && (
        <span className="oaf-ribbon__flags">
          {flags.map((f) => (
            <span key={f.id} data-flag={f.id} data-tone={flagTone(f)} className={cn("inline-flex items-center gap-inline-xs rounded-sm border px-inline-xs text-caption font-medium", FLAG_TONE[flagTone(f)])}>
              <f.icon aria-hidden className="size-icon-sm shrink-0" />
              <span aria-hidden className="oaf-ribbon__flag-text">
                {f.label}
              </span>
            </span>
          ))}
        </span>
      )}
    </button>
  );
}
