// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Toasts: short notices about something the person cannot see happen (a version published, a run started
 * again, back online), announced politely; errors use `ApiErrorMessage` inside one.
 *
 * Feedback states (d-state "system", approved 2026-12-20), one anatomy with the banner: a 3 px stripe in
 * the tone on the start edge, the tone's icon in a 28 px tinted tile, the title in `fg` and the body in
 * `fg-muted`, on the surface. It comes in 8 px from the end edge with a fade (`duration-enter`) and fades as
 * it leaves (`duration-exit`); its icon makes the tone's one gesture once (`NoticeIcon`: info a ring,
 * success the check drawing in, warning a tilt, danger a pop, activity a turning spinner with a dashed
 * circle as its still twin). Under reduced motion nothing moves: the stripe, the icon and the title carry it.
 *
 * It stays `--oaf-toast-duration-default` (5 s), 8 s with an action, and a danger toast stays until it is
 * closed (it is the one that interrupts, `foreground`); hovering or focusing holds any of them. At most
 * three show at once, the newest last.
 */
import { X } from "lucide-react";
import { Toast as ToastPrimitive } from "radix-ui";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useT } from "../../i18n";
import { cn } from "../cn";
import { NoticeIcon } from "../patterns/Banner";
import { Button } from "./button";
import { isTypingTarget, modalIsOpen } from "./layoutShared";

/**
 * The toast's tone: one of the five feedback tones, or `neutral` (no tone icon, the stripe in the strong
 * border colour) for a plain notice. "Back online" is `success`.
 */
export type ToastTone = "neutral" | "info" | "success" | "warning" | "danger" | "activity";

interface ToastItem {
  id: number;
  title: ReactNode;
  body?: ReactNode;
  tone?: ToastTone;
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
/** The fallback for `--oaf-toast-duration-default` where the token cannot be read. */
const DEFAULT_DURATION_MS = 5000;
/** How many toasts show at once; older ones wait for the newer to go. */
const MAX_SHOWN = 3;

/** The default stay of a toast, from the token (`--oaf-toast-duration-default`). */
export function toastDurationMs(): number {
  if (typeof document === "undefined") return DEFAULT_DURATION_MS;
  const value = getComputedStyle(document.documentElement).getPropertyValue("--oaf-toast-duration-default").trim();
  const ms = value.endsWith("ms") ? Number.parseFloat(value) : value.endsWith("s") ? Number.parseFloat(value) * 1000 : Number.NaN;
  return Number.isFinite(ms) && ms > 0 ? ms : DEFAULT_DURATION_MS;
}

/** How long a toast stays: what it asks for, else until closed for danger, 8 s with an action, the token's stay otherwise. */
function durationOf(item: ToastItem): number {
  if (item.duration !== undefined) return item.duration;
  if (item.tone === "danger") return Number.POSITIVE_INFINITY;
  return item.action ? ACTION_DURATION_MS : toastDurationMs();
}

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
        {items.slice(-MAX_SHOWN).map((item) => {
          const tone = item.tone ?? "neutral";
          return (
            <ToastPrimitive.Root
              key={item.id}
              data-tone={tone}
              // A notice is read out when the person is idle (polite); only an error interrupts.
              type={tone === "danger" ? "foreground" : "background"}
              duration={durationOf(item)}
              onOpenChange={(open) => !open && setItems((xs) => xs.filter((x) => x.id !== item.id))}
              className="oaf-toast flex items-start gap-inline-md rounded-lg border border-border bg-surface p-inset-md pr-12 text-fg shadow-toast"
            >
              {tone !== "neutral" && (
                <span className="oaf-toast__tile" data-testid="toast-icon-tile">
                  <NoticeIcon tone={tone} />
                </span>
              )}
              <div className={cn("grid min-w-0 flex-1 gap-1 wrap-anywhere", tone !== "neutral" && "pt-0.5")}>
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
              </div>
              <ToastPrimitive.Close aria-label={t("ds.close")} className="absolute top-3 right-3 inline-flex size-control-sm hit-target items-center justify-center rounded-sm text-fg-muted hover:bg-surface-hover hover:text-fg">
                <X aria-hidden className="size-4" />
              </ToastPrimitive.Close>
            </ToastPrimitive.Root>
          );
        })}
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

/** `useToast` where a `ToastProvider` may be missing (a DS pattern drawn on its own): `null` then. */
export function useToastIfProvided(): ((t: Omit<ToastItem, "id">) => number) | null {
  return useContext(ToastContext)?.show ?? null;
}

/** Closes a toast by the id `useToast` returned (a toast that is already gone is ignored). */
export function useDismissToast(): (id: number) => void {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useDismissToast needs a <ToastProvider>");
  return ctx.dismiss;
}
