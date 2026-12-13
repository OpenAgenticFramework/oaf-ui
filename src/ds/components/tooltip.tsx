// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { Tooltip as TooltipPrimitive } from "radix-ui";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "../cn";

export const TooltipProvider = TooltipPrimitive.Provider;

/** A tooltip adds to a label; it never replaces one (the trigger keeps its own accessible name). */
export function Tooltip(props: { content: ReactNode; children: ReactNode } & ComponentProps<typeof TooltipPrimitive.Content>) {
  const { content, children, className, ...rest } = props;
  return (
    <TooltipPrimitive.Root>
      <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content
          sideOffset={4}
          className={cn("z-tooltip rounded-md bg-fg px-2 py-1 text-xs text-page shadow-popover data-[state=delayed-open]:animate-in data-[state=delayed-open]:fade-in-0", className)}
          {...rest}
        >
          {content}
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
}
