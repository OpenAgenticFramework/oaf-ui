// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** Toasts: short notices announced politely; errors use `ApiErrorMessage` inside one. */
import { X } from "lucide-react";
import { Toast as ToastPrimitive } from "radix-ui";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useT } from "../../i18n";
import { cn } from "../cn";
import { Button } from "./button";
import { isTypingTarget, modalIsOpen } from "./layoutShared";

interface ToastItem {
  id: number;
  title: ReactNode;
  body?: ReactNode;
  tone?: "neutral" | "danger";
  /**
   * One button after the text (Undo). `altText` says how to do the same without the toast on screen; the
   * toast closes when it is pressed. A toast with an action stays longer (`duration`, 8 s unless given).
   */
  action?: {
    label: string;
    altText: string;
    onPress(): void;
    /**
     * A letter that, with Ctrl or Cmd, presses the action while the toast is on screen (`"z"` for Undo); the
     * newest such toast takes it. Not from a text field, a text area, a select, editable text or a text box (there
     * the key is the field's own), not under a dialog, and not with Shift or Alt (Ctrl+Shift+Z is redo).
     */
    modKey?: string;
  };
  /** How long it stays, in ms; hovering or focusing it holds it. */
  duration?: number;
}

/** Long enough to find an Undo button and press it by keyboard (F8 puts focus in the toast area). */
const ACTION_DURATION_MS = 8000;

interface ToastApi {
  show(t: Omit<ToastItem, "id">): number;
  dismiss(id: number): void;
}
const ToastContext = createContext<ToastApi | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const t = useT();
  const [items, setItems] = useState<ToastItem[]>([]);
  const show = useCallback((item: Omit<ToastItem, "id">) => {
    const id = Date.now() + Math.random();
    setItems((xs) => [...xs, { ...item, id }]);
    return id;
  }, []);
  const dismiss = useCallback((id: number) => setItems((xs) => xs.filter((x) => x.id !== id)), []);
  const value = useMemo(() => ({ show, dismiss }), [show, dismiss]);
  // Read by the key listener, so it is added once per run of shortcut toasts rather than per render.
  const shown = useRef(items);
  useEffect(() => {
    shown.current = items;
  });
  const withKeys = items.some((item) => item.action?.modKey);
  useEffect(() => {
    if (!withKeys) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.defaultPrevented || !(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return;
      const key = e.key.toLowerCase();
      const item = [...shown.current].reverse().find((x) => x.action?.modKey === key);
      if (!item?.action || typingIn(e.target) || modalIsOpen()) return;
      e.preventDefault();
      // As pressing the button does: its action, then the toast closes.
      item.action.onPress();
      dismiss(item.id);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [withKeys, dismiss]);
  return (
    <ToastContext.Provider value={value}>
      <ToastPrimitive.Provider swipeDirection="right" label={t("ds.close")}>
        {children}
        {items.map((item) => (
          <ToastPrimitive.Root
            key={item.id}
            // A notice is read out when the person is idle (polite); only an error interrupts.
            type={item.tone === "danger" ? "foreground" : "background"}
            duration={item.duration ?? (item.action ? ACTION_DURATION_MS : undefined)}
            onOpenChange={(open) => !open && setItems((xs) => xs.filter((x) => x.id !== item.id))}
            className={cn(
              "relative grid gap-1 rounded-md border bg-surface p-4 pr-10 text-fg shadow-toast data-[state=open]:animate-in data-[state=open]:slide-in-from-right-full",
              item.tone === "danger" ? "border-danger" : "border-border",
            )}
          >
            <ToastPrimitive.Title className="text-sm font-semibold">{item.title}</ToastPrimitive.Title>
            {item.body && <ToastPrimitive.Description className="text-sm text-fg-muted">{item.body}</ToastPrimitive.Description>}
            {item.action && (
              <ToastPrimitive.Action altText={item.action.altText} asChild onClick={item.action.onPress}>
                <Button
                  variant="secondary"
                  size="sm"
                  className="mt-1 w-fit"
                  aria-keyshortcuts={item.action.modKey ? `Control+${item.action.modKey.toUpperCase()} Meta+${item.action.modKey.toUpperCase()}` : undefined}
                >
                  {item.action.label}
                </Button>
              </ToastPrimitive.Action>
            )}
            <ToastPrimitive.Close aria-label={t("ds.close")} className="absolute top-3 right-3 rounded-sm text-fg-muted hover:text-fg">
              <X aria-hidden className="size-4" />
            </ToastPrimitive.Close>
          </ToastPrimitive.Root>
        ))}
        <ToastPrimitive.Viewport className="fixed right-0 bottom-0 z-toast flex w-full max-w-sm flex-col gap-2 p-4 outline-none" />
      </ToastPrimitive.Provider>
    </ToastContext.Provider>
  );
}

/** A text field, or anything inside editable text or a text box, where Ctrl+Z belongs to the field. */
function typingIn(target: EventTarget | null): boolean {
  if (isTypingTarget(target)) return true;
  return target instanceof Element && target.closest('[contenteditable]:not([contenteditable="false"]), [role="textbox"]') !== null;
}

/** Shows a toast and returns its id (for `useDismissToast`). */
export function useToast(): (t: Omit<ToastItem, "id">) => number {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast needs a <ToastProvider>");
  return ctx.show;
}

/** Closes a toast by the id `useToast` returned (a toast that is already gone is ignored). */
export function useDismissToast(): (id: number) => void {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useDismissToast needs a <ToastProvider>");
  return ctx.dismiss;
}
