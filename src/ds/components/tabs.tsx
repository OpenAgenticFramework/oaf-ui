// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { Tabs as TabsPrimitive } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "../cn";
import "./segmented.css";

export const Tabs = TabsPrimitive.Root;

export function TabsList({ className, ...props }: ComponentProps<typeof TabsPrimitive.List>) {
  return <TabsPrimitive.List className={cn("inline-flex items-center gap-1 border-b border-border", className)} {...props} />;
}

/** A tab is drawn 44 tall and at least 44 wide at every pointer (TOKENS.md "Sizes"). */
export function TabsTrigger({ className, ...props }: ComponentProps<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      className={cn(
        "-mb-px inline-flex min-h-target min-w-target items-center justify-center border-b-2 border-transparent px-3 py-2 text-sm font-medium text-fg-muted hover:text-fg data-[state=active]:border-accent data-[state=active]:text-fg disabled:cursor-not-allowed disabled:text-fg-disabled disabled:hover:text-fg-disabled",
        className,
      )}
      {...props}
    />
  );
}

export function TabsContent({ className, ...props }: ComponentProps<typeof TabsPrimitive.Content>) {
  return <TabsPrimitive.Content className={cn("pt-4", className)} {...props} />;
}

/**
 * Tabs drawn as a segmented control (LAYOUT.md "Segmented"): two or three views of one thing, side by side, the
 * chosen one filled. ARIA tabs (arrow keys move, each tab controls its panel), for views that swap a panel's content in
 * place, like the run page's right panel (Summary, Timeline, Logs). A choice that is a value, not a view, is
 * `Segmented` (radios).
 */
export function SegmentedTabsList({ className, ...props }: ComponentProps<typeof TabsPrimitive.List>) {
  return <TabsPrimitive.List className={cn("oaf-segmented oaf-segmented--tabs", className)} {...props} />;
}

export function SegmentedTabsTrigger({ className, ...props }: ComponentProps<typeof TabsPrimitive.Trigger>) {
  // eslint-disable-next-line oaf/control-target -- the segment's 44 px region is drawn by segmented.css (`.oaf-segmented__item::after`), as Segmented's
  return <TabsPrimitive.Trigger className={cn("oaf-segmented__item", className)} {...props} />;
}
