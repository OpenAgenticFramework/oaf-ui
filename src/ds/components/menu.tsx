// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { Check, Lock } from "lucide-react";
import { DropdownMenu as MenuPrimitive } from "radix-ui";
import { useId, useState, type ComponentProps, type ReactNode } from "react";
import { cn } from "../cn";

export const Menu = MenuPrimitive.Root;
export const MenuTrigger = MenuPrimitive.Trigger;
export const MenuGroup = MenuPrimitive.Group;
export const MenuRadioGroup = MenuPrimitive.RadioGroup;

export function MenuContent({ className, sideOffset = 4, ...props }: ComponentProps<typeof MenuPrimitive.Content>) {
  return (
    <MenuPrimitive.Portal>
      <MenuPrimitive.Content
        sideOffset={sideOffset}
        className={cn(
          "z-popover min-w-48 rounded-md border border-border bg-surface p-1 text-fg shadow-popover data-[state=open]:animate-in data-[state=open]:fade-in-0",
          className,
        )}
        {...props}
      />
    </MenuPrimitive.Portal>
  );
}

/** Rows that stack are drawn 44 tall (`min-h-target`): a hit region cannot grow past the row above or below. */
const itemClass =
  "relative flex min-h-target cursor-default select-none items-center gap-inline-sm rounded-sm px-inline-sm py-1.5 text-sm outline-none data-[highlighted]:bg-surface-hover data-[disabled]:opacity-60 [&_svg]:size-icon-sm";

export type MenuItemProps = ComponentProps<typeof MenuPrimitive.Item> & {
  /**
   * Why it cannot be chosen now (the DisabledReason rule: never disabled without saying why, feedback states
   * 7a). The item stays in the menu's keyboard path with `aria-disabled`, in the disabled text colour, with
   * the reason under its words (a lock in the blocked tone) as its description; choosing it does nothing,
   * keeps the menu open and shakes the lock once. Native `disabled` still skips the item, with no reason.
   */
  disabledReason?: ReactNode;
};

export function MenuItem({ className, disabledReason, onSelect, children, ...props }: MenuItemProps) {
  const reasonId = useId();
  const [presses, setPresses] = useState(0);
  const blocked = disabledReason != null && disabledReason !== false && !props.disabled;
  return (
    <MenuPrimitive.Item
      {...props}
      className={cn(itemClass, blocked && "flex-wrap text-fg-disabled", className)}
      aria-disabled={blocked || props["aria-disabled"] || undefined}
      aria-describedby={[props["aria-describedby"], blocked ? reasonId : undefined].filter(Boolean).join(" ") || undefined}
      data-blocked={blocked ? "" : undefined}
      onSelect={(event) => {
        if (!blocked) return onSelect?.(event);
        event.preventDefault();
        setPresses((n) => n + 1);
      }}
    >
      {children}
      {blocked && (
        // Its words are the item's description, not part of its name.
        <span id={reasonId} aria-hidden className="flex basis-full items-start gap-inline-xs text-caption text-fg-muted">
          {/* `key` remounts the lock on each press, so its one shake plays again. */}
          <Lock key={presses} aria-hidden data-lock className={cn("mt-px shrink-0 text-blocked", presses > 0 && "fb-shake-once")} />
          <span>{disabledReason}</span>
        </span>
      )}
    </MenuPrimitive.Item>
  );
}

/**
 * The selected option's mark (DS-3): a check at the small icon size in the item's leading slot, the way a
 * menu shows an option in effect (HIG `menus.md › Toggled items`, `lists-and-tables.md › Best practices`).
 * Radix gives the item its state (`aria-checked`, `data-state`); the mark is only what the eye scans for.
 */
function SelectedMark() {
  return (
    <span className="absolute left-inline-sm flex size-icon-sm items-center justify-center">
      <MenuPrimitive.ItemIndicator className="flex">
        <Check aria-hidden data-selected-mark className="size-icon-sm" />
      </MenuPrimitive.ItemIndicator>
    </span>
  );
}

/** One option of a `MenuRadioGroup` (theme, language, a filter): the chosen one carries the check. */
export function MenuRadioItem({ className, children, ...props }: ComponentProps<typeof MenuPrimitive.RadioItem>) {
  return (
    <MenuPrimitive.RadioItem className={cn(itemClass, "pl-(--oaf-menu-indent)", className)} {...props}>
      <SelectedMark />
      {children}
    </MenuPrimitive.RadioItem>
  );
}

/** An item that is on or off on its own (`checked`, `onCheckedChange`): on, it carries the check. */
export function MenuCheckboxItem({ className, children, ...props }: ComponentProps<typeof MenuPrimitive.CheckboxItem>) {
  return (
    <MenuPrimitive.CheckboxItem className={cn(itemClass, "pl-(--oaf-menu-indent)", className)} {...props}>
      <SelectedMark />
      {children}
    </MenuPrimitive.CheckboxItem>
  );
}

export function MenuLabel({ className, ...props }: ComponentProps<typeof MenuPrimitive.Label>) {
  return <MenuPrimitive.Label className={cn("border-y-2 border-transparent px-inline-sm py-1 text-xs font-semibold text-fg-muted", className)} {...props} />;
}

export function MenuSeparator({ className, ...props }: ComponentProps<typeof MenuPrimitive.Separator>) {
  return <MenuPrimitive.Separator className={cn("my-1 h-px bg-border", className)} {...props} />;
}
