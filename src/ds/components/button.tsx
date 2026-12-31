// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { cva, type VariantProps } from "class-variance-authority";
import { LoaderCircle, Lock } from "lucide-react";
import { Slot } from "radix-ui";
import { useId, useState, type ComponentProps, type MouseEvent, type ReactNode } from "react";
import { cn } from "../cn";

/**
 * Disabled is a look of its own, not a faded copy: the disabled fill and text (`bg-disabled`,
 * `text-fg-disabled`), for the native `disabled` and for `aria-disabled` alike (feedback states, 7a).
 * The one exception is a control held while its section saves (Settings, Models): `aria-disabled` with its
 * look kept, so the focused control keeps focus and the form does not flash (COMPONENTS.md, Button states, "held").
 */
const DISABLED_FILL = "disabled:border-border disabled:bg-disabled disabled:text-fg-disabled";
const DISABLED_TEXT = "disabled:text-fg-disabled";

export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 rounded-md text-sm font-medium transition-colors disabled:pointer-events-none [&_svg]:size-icon-sm [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: cn("border border-transparent bg-accent text-accent-fg hover:bg-accent-hover", DISABLED_FILL),
        secondary: cn("border border-border-strong bg-surface text-fg hover:bg-surface-hover active:bg-surface-active", DISABLED_FILL),
        ghost: cn("text-fg hover:bg-surface-hover active:bg-surface-active", DISABLED_TEXT),
        danger: cn("border border-transparent bg-danger text-danger-fg hover:bg-danger-hover", DISABLED_FILL),
        link: cn("text-accent underline-offset-4 hover:underline", DISABLED_TEXT),
      },
      // Every size has a 44 px target (TOKENS.md "Sizes"): `lg` is drawn 44, the compact ones keep their look and
      // get the rest from `hit-target`. `link` (with `variant="link"`) is an action drawn as text, lined up with
      // the text around it: no padding, at least 28 tall, the same 44 px hit region.
      size: {
        sm: "h-control-sm px-inline-md hit-target",
        md: "h-control-md px-inline-md hit-target",
        lg: "h-control-lg px-inline-lg",
        icon: "size-control-md hit-target",
        link: "min-h-control-sm px-0 hit-target",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

/** Busy (saving A, approved 7d): the activity tint replaces the fill of every variant; dashed edge under reduced motion. */
const BUSY = "relative cursor-progress border border-transparent bg-activity-bg text-activity hover:bg-activity-bg active:bg-activity-bg motion-reduce:border-dashed motion-reduce:border-border-strong";

/** Blocked with a reason: focusable, so the same disabled look is drawn from `aria-disabled`. */
const BLOCKED_FILL = "cursor-not-allowed border-border bg-disabled text-fg-disabled hover:bg-disabled active:bg-disabled";
const BLOCKED_TEXT = "cursor-not-allowed text-fg-disabled hover:bg-transparent hover:no-underline active:bg-transparent";

export type ButtonProps = ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
    /**
     * The action is under way. The button keeps its width and its focus, swaps its fill for the activity
     * tint and shows a spinner, `busyLabel` (a gerund: "Saving") and moving dots. It is `aria-busy` and
     * `aria-disabled`, never `disabled`, so focus does not fall to the page; a press does nothing.
     */
    busy?: boolean;
    /** The gerund said while busy ("Saving", `ds.busy.saving`); without it the button's own words stay. */
    busyLabel?: ReactNode;
    /**
     * Why it cannot be used now (the DisabledReason rule: never disabled without saying why). The
     * button stays focusable with `aria-disabled`, points at a reason line under it (a lock in the
     * blocked tone and the words), and a press shakes the lock once and says the reason in a polite status.
     *
     * A button given this prop at all (even `undefined`, as `disabledReason={cond ? reason : undefined}`)
     * keeps one wrapper whether or not a reason is shown, so turning the reason on and off never remounts
     * the button: its focus and ref stay. The wrapper takes no room while there is no reason
     * (`display: contents`). A button never given the prop has no wrapper.
     */
    disabledReason?: ReactNode;
  };

export function Button(allProps: ButtonProps) {
  const { className, variant, size, asChild, type, busy = false, busyLabel, disabledReason, onClick, children, ...props } = allProps;
  const reasoned = "disabledReason" in allProps;
  const reasonId = useId();
  const [presses, setPresses] = useState(0);
  const blocked = !busy && disabledReason != null && disabledReason !== false && !props.disabled;
  const filled = variant !== "ghost" && variant !== "link";
  const Comp = asChild ? Slot.Root : "button";

  const press = (event: MouseEvent<HTMLButtonElement>) => {
    if (busy || blocked) {
      event.preventDefault();
      if (blocked) setPresses((n) => n + 1);
      return;
    }
    onClick?.(event);
  };

  const describedBy = [props["aria-describedby"], blocked ? reasonId : undefined].filter(Boolean).join(" ");
  const button = (
    <Comp
      {...props}
      className={cn(buttonVariants({ variant, size }), busy && BUSY, blocked && (filled ? BLOCKED_FILL : BLOCKED_TEXT), className)}
      type={asChild ? undefined : (type ?? "button")}
      aria-busy={busy || undefined}
      aria-disabled={busy || blocked || props["aria-disabled"] || undefined}
      aria-describedby={describedBy || undefined}
      data-busy={busy ? "" : undefined}
      data-blocked={blocked ? "" : undefined}
      onClick={press}
    >
      {busy && !asChild ? <BusyContent label={busyLabel}>{children}</BusyContent> : children}
    </Comp>
  );
  if (!reasoned) return button;
  // The same wrapper with or without a reason, the button its first child: toggling never remounts it.
  return (
    <span className={blocked ? "inline-flex max-w-full flex-col items-start gap-stack-xs" : "contents"} data-disabled-reason={blocked ? "" : undefined}>
      {button}
      {blocked && (
        <span id={reasonId} className="inline-flex items-start gap-inline-xs text-caption text-fg-muted">
          {/* `key` remounts the lock on each press, so its one shake plays again. */}
          <Lock key={presses} aria-hidden data-lock className={cn("mt-px size-icon-sm shrink-0 text-blocked", presses > 0 && "fb-shake-once")} />
          <span>{disabledReason}</span>
        </span>
      )}
      {/* Mounted empty, filled on a press: one polite line, said again on each press (a new node each time). */}
      {blocked && (
        <span role="status" className="sr-only">
          {presses > 0 && <span key={presses}>{disabledReason}</span>}
        </span>
      )}
    </span>
  );
}

/**
 * The busy face: the idle words stay in place, invisible, so the button keeps its width; the spinner,
 * the gerund and the dots sit on top of them. Under reduced motion the spinner and dots stand still
 * (the feedback classes' static twins) and the dashed edge says "busy" without motion.
 */
function BusyContent({ label, children }: { label?: ReactNode; children: ReactNode }) {
  if (label == null) {
    return (
      <>
        <LoaderCircle aria-hidden data-spinner className="fb-spin" />
        {children}
      </>
    );
  }
  return (
    <>
      <span aria-hidden className="invisible inline-flex items-center gap-2">
        {children}
      </span>
      <span className="absolute inset-0 inline-flex items-center justify-center gap-2 px-inline-sm">
        <LoaderCircle aria-hidden data-spinner className="fb-spin" />
        <span className="whitespace-nowrap">
          {label}
          <span aria-hidden className="fb-dots" data-dots>
            <span>.</span>
            <span>.</span>
            <span>.</span>
          </span>
        </span>
      </span>
    </>
  );
}
