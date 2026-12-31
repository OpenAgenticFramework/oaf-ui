// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { Menu, X, type LucideIcon } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { useId, useRef, type ReactNode } from "react";
import { cn } from "../cn";
import { Button } from "./button";
import { DOCK_QUERY, useControllable, useMediaQuery } from "./layoutShared";
import { Ribbon } from "./ribbon";
import "./layout.css";

export interface NavDrawerProps {
  id?: string;
  /** The drawer's accessible name: "Main navigation". */
  label: string;
  /** The head's content beside the × (brand, instance). */
  header?: ReactNode;
  children: ReactNode;
  /** Overlay mode only: whether it is open. */
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** An immersive view (diagram, canvas): never docked, opened from the Menu ribbon. */
  immersive?: boolean;
  labels: { close: string };
  /** The left-edge ribbon that opens it in overlay mode ("Menu"). Omit to bring your own trigger (`aria-controls` = `id`). */
  ribbon?: { label: string; icon?: LucideIcon };
  /**
   * Where focus returns on close when there is no ribbon (your own trigger). It may move the focus itself (a link was
   * followed, so the new page's heading takes it) and answer `false`: the drawer then leaves the focus alone.
   */
  returnFocus?: () => HTMLElement | null | undefined | false;
  className?: string;
}

/**
 * The left navigation drawer. Docked (in the page flow, 232 px) from 1024 px on ordinary pages; below
 * that, and at any width in an immersive view, an overlay: modal (focus on its ×, Tab trapped, the rest
 * hidden from AT, Esc and the scrim close it, focus back to the ribbon or `returnFocus`). It slides in from
 * the left and out to the left; its ribbon travels with it. Contract and examples: ../LAYOUT.md.
 */
export function NavDrawer(props: NavDrawerProps) {
  const { label, header, children, immersive = false, labels, ribbon, returnFocus, className } = props;
  const autoId = useId();
  const id = props.id ?? `oaf-nav-${autoId}`;
  const wideEnough = useMediaQuery(DOCK_QUERY);
  const [open, setOpen] = useControllable(props.open, props.defaultOpen ?? false, props.onOpenChange);
  const ribbonRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  if (wideEnough && !immersive) {
    return (
      <aside id={id} aria-label={label} className={cn("oaf-navdrawer", className)} data-mode="docked">
        {header && <div className="oaf-navdrawer__head">{header}</div>}
        <div className="oaf-navdrawer__body">{children}</div>
      </aside>
    );
  }

  return (
    <>
      {ribbon && (
        <Ribbon
          ref={ribbonRef}
          side="left"
          label={ribbon.label}
          icon={ribbon.icon ?? Menu}
          expanded={open}
          controls={id}
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
        />
      )}
      <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="oaf-navdrawer-scrim" />
          <DialogPrimitive.Content
            asChild
            aria-describedby={undefined}
            onOpenAutoFocus={(e) => {
              e.preventDefault();
              closeRef.current?.focus();
            }}
            onCloseAutoFocus={(e) => {
              e.preventDefault();
              const target = returnFocus?.();
              if (target !== false) (target ?? ribbonRef.current)?.focus();
            }}
          >
            <div id={id} className={cn("oaf-navdrawer", className)} data-mode="overlay">
              <DialogPrimitive.Title className="sr-only">{label}</DialogPrimitive.Title>
              <div className="oaf-navdrawer__head">
                <div className="min-w-0 flex-1">{header}</div>
                <DialogPrimitive.Close asChild>
                  <Button ref={closeRef} variant="ghost" size="icon" aria-label={labels.close} aria-keyshortcuts="Escape">
                    <X aria-hidden />
                  </Button>
                </DialogPrimitive.Close>
              </div>
              <div className="oaf-navdrawer__body">{children}</div>
            </div>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </>
  );
}
