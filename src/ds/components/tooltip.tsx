// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { Tooltip as TooltipPrimitive } from "radix-ui";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "../cn";

export const TooltipProvider = TooltipPrimitive.Provider;

type TooltipProps = { content: ReactNode; children: ReactNode; open?: boolean; onOpenChange?(open: boolean): void } & ComponentProps<
  typeof TooltipPrimitive.Content
>;

/**
 * A tooltip adds to a label; it never replaces one (the trigger keeps its own accessible name). `open` and
 * `onOpenChange` control it from outside, for a trigger that must also open it with a tap (touch opens none by itself).
 */
export function Tooltip(props: TooltipProps) {
  const { content, children, className, open, onOpenChange, ...rest } = props;
  return (
    <TooltipPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content
          sideOffset={4}
          data-oaf-tooltip=""
          className={cn("z-tooltip rounded-md bg-fg px-2 py-1 text-xs text-page shadow-popover data-[state=delayed-open]:animate-in data-[state=delayed-open]:fade-in-0", className)}
          {...rest}
        >
          {content}
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
}
