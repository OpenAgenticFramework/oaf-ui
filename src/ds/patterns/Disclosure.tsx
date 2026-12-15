// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { ChevronRight } from "lucide-react";
import { useState, type ComponentProps, type ReactNode, type SyntheticEvent } from "react";
import { cn } from "../cn";
import { useTechnicalLevel } from "../technicalLevel";

export type DisclosureProps = Omit<ComponentProps<"details">, "open" | "onToggle" | "children"> & {
  /** The summary's words ("Technical details", "More options"): the control's name. */
  summary: ReactNode;
  children: ReactNode;
  /** Open at first. Left out: closed, unless `technical` and the reader chose the technical level. */
  defaultOpen?: boolean;
  /** Open by default at the technical level (proposal §4.6: technical detail is folded, open for who asked for it). */
  technical?: boolean;
  /** No rule above it: inside a banner, a card or a step, where the container already draws the edge. */
  bare?: boolean;
  /** Called with the new state when the reader opens or closes it. */
  onOpenChange?(open: boolean): void;
};

/**
 * M16: **a native `<details>` with a chevron that turns** (mockup `oaf-disclosure`, COMPONENTS.md
 * "Disclosure"): "Technical details", "More options", the builder's change log. Closed by default; with
 * `technical`, open by default at the technical level (`useTechnicalLevel`), also when the level arrives
 * after it mounted. Once the reader opens or closes it, their choice wins.
 *
 * The summary is the button (name, expanded state and keyboard come with `<summary>`); the chevron is
 * decoration. A rule above it by default; `bare` drops it. Raw technical text goes in a `pre.oaf-raw`-like
 * block: `rounded-md border border-border bg-inset font-mono text-caption`.
 */
export function Disclosure({ summary, children, defaultOpen, technical, bare, onOpenChange, className, ...rest }: DisclosureProps) {
  const level = useTechnicalLevel();
  const [mine, setMine] = useState<boolean | null>(null);
  const open = mine ?? defaultOpen ?? (technical === true && level === "technical");
  const toggled = (e: SyntheticEvent<HTMLDetailsElement>) => {
    const now = e.currentTarget.open;
    if (now === open) return; // React set it (the level arrived): not the reader's choice.
    setMine(now);
    onOpenChange?.(now);
  };
  return (
    <details {...rest} open={open} onToggle={toggled} className={cn("group/disclosure", !bare && "border-t border-border", className)}>
      <summary className="flex min-h-control-md w-fit cursor-pointer list-none items-center gap-inline-xs rounded-sm font-medium text-fg-muted hover:text-fg [&::-webkit-details-marker]:hidden">
        <ChevronRight aria-hidden className="size-icon-sm shrink-0 transition-transform duration-fast ease-out group-open/disclosure:rotate-90" />
        {summary}
      </summary>
      <div className="grid gap-stack-sm pb-stack-sm">{children}</div>
    </details>
  );
}
