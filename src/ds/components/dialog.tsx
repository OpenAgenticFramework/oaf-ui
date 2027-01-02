// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { X } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import type { ComponentProps, FormEvent, KeyboardEvent, ReactNode, Ref } from "react";
import { useT } from "../../i18n";
import { cn } from "../cn";
import { Form } from "./form";

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;

/** The enabled, tabbable controls Radix moves between (links left out, as Radix does for the first focus). */
const TABBABLE = "button, input, select, textarea, [tabindex]";

function controlsOf(content: HTMLElement): HTMLElement[] {
  return [...content.querySelectorAll<HTMLElement>(TABBABLE)].filter((el) => el.tabIndex >= 0 && !el.matches(":disabled") && el.closest("[hidden]") === null);
}

/**
 * Initial focus (#437, HIG Alerts, Buttons): Cancel is never the default button, and a destructive confirm never
 * takes the primary role. So when nothing comes before the footer (a plain confirmation), focus goes to the dialog
 * itself, not to its first button: the title and description are read, and Tab reaches Cancel, then the confirm.
 * A dialog with a field or its own `autoFocus` keeps Radix's rule (the first field), and `onOpenAutoFocus` still wins.
 */
/**
 * Shift+Tab while the dialog itself holds the focus goes to its last control, as Radix's trap does from the first
 * control: without it the focus would leave and be pulled straight back, so the key seemed to do nothing.
 */
function wrapBackFromDialog(event: KeyboardEvent<HTMLDivElement>) {
  if (event.key !== "Tab" || !event.shiftKey || event.target !== event.currentTarget) return;
  const last = controlsOf(event.currentTarget).at(-1);
  if (!last) return;
  event.preventDefault();
  last.focus();
}

function focusDialogNotFooter(event: Event) {
  const content = event.currentTarget;
  if (!(content instanceof HTMLElement)) return;
  if (controlsOf(content)[0]?.closest("[data-dialog-footer]") == null) return;
  event.preventDefault();
  content.focus();
}

export function DialogContent({
  className,
  children,
  closable = true,
  closeDisabled = false,
  onOpenAutoFocus,
  onKeyDown,
  ...props
}: ComponentProps<typeof DialogPrimitive.Content> & {
  /** Whether × is shown. Off only while something sent cannot be taken back (a code being checked). */
  closable?: boolean;
  /** × shown but inactive: while the dialog asks its own question, whose answers are the way out (oaf-ui#457). */
  closeDisabled?: boolean;
}) {
  const t = useT();
  // One column that may shrink below its content's widest line (`minmax(0, 1fr)`): an implicit track is
  // as wide as an input's intrinsic size, which at 200 % text on a phone pushed the form past the edge. A word
  // longer than the line ("autenticación." at 200 %) breaks rather than scrolling the dialog sideways.
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-overlay bg-overlay data-[state=open]:animate-in data-[state=open]:fade-in-0" />
      <DialogPrimitive.Content
        className={cn(
          "fixed top-1/2 left-1/2 z-dialog grid outline-none max-h-[90vh] grid-cols-[minmax(0,1fr)] break-words w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 gap-4 overflow-y-auto rounded-lg border border-border bg-surface p-6 text-fg shadow-dialog data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95",
          className,
        )}
        onOpenAutoFocus={(event) => {
          onOpenAutoFocus?.(event);
          if (!event.defaultPrevented) focusDialogNotFooter(event);
        }}
        onKeyDown={(event) => {
          onKeyDown?.(event);
          if (!event.defaultPrevented) wrapBackFromDialog(event);
        }}
        {...props}
      >
        {children}
        {closable && (
          <DialogPrimitive.Close
            disabled={closeDisabled}
            className="absolute top-3 right-3 inline-flex size-control-sm hit-target items-center justify-center rounded-sm text-fg-muted hover:bg-surface-hover hover:text-fg disabled:pointer-events-none disabled:text-fg-disabled"
            aria-label={t("ds.close")}
          >
            <X aria-hidden className="size-4" />
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

export function DialogTitle({ className, ...props }: ComponentProps<typeof DialogPrimitive.Title>) {
  // The title keeps clear of the close button at the dialog's top end (a long name wraps before it).
  return <DialogPrimitive.Title className={cn("pr-(--oaf-dialog-close-room) text-lg font-semibold", className)} {...props} />;
}

export function DialogDescription({ className, ...props }: ComponentProps<typeof DialogPrimitive.Description>) {
  return <DialogPrimitive.Description className={cn("text-sm text-fg-muted", className)} {...props} />;
}

export function DialogFooter({ className, ...props }: ComponentProps<"div">) {
  return <div data-dialog-footer="" className={cn("flex flex-col-reverse gap-2 tablet:flex-row tablet:justify-end", className)} {...props} />;
}

/**
 * **The create-modal frame** (mockup `.oaf-sheet`, COMPONENTS.md "Dialog and Sheet", "Create agent modal"):
 * a short form that makes something (New agent, New workflow). Decision 20: a modal only for a short
 * form or a confirmation, never for runs, traces or anything that needs the diagram.
 *
 * - **Header** (title, the one-line description, the ×) and **footer** (`footer`: Cancel, then the one
 *   primary) stay put; only the **body** scrolls, so the primary is always in view.
 * - Hung near the top at the sheet width (640) on a desktop; **below 600 px a bottom sheet** (the ds's
 *   one phone breakpoint: `tablet` in CSS, `MOBILE_QUERY` in code, as the mockup's `.oaf-sheet`), full
 *   width, its footer above the safe-area inset and its buttons stacked with the primary on top.
 * - The `Form` holds body and footer, so Enter submits (`onSubmit`, default prevented).
 * - The body is the one scroll container: reachable from the keyboard (`tabIndex=0`) and a region named
 *   as the modal is (`bodyLabel`, text: a custom title id would break Radix's own `aria-labelledby`).
 * - While `busy`, Esc and a click outside do not close it (the caller disables its buttons).
 * - `status`: the words a screen reader hears while it works (a polite live region, mounted empty).
 *
 * Mount it while it is open and give focus back to the opener in `onClose` when the opener is not a
 * Radix trigger (COMPONENTS.md, Dialog: focus returns to the opener).
 */
export interface CreateDialogProps {
  title: ReactNode;
  description?: ReactNode;
  /** The body region's accessible name: the title's words. */
  bodyLabel: string;
  onClose(): void;
  onSubmit(): void;
  footer: ReactNode;
  children: ReactNode;
  busy?: boolean;
  status?: string;
  bodyRef?: Ref<HTMLDivElement>;
  /** `data-testid` on the body. */
  bodyTestId?: string;
}

export function CreateDialog({ title, description, bodyLabel, onClose, onSubmit, footer, children, busy = false, status, bodyRef, bodyTestId }: CreateDialogProps) {
  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent
        data-create-dialog=""
        className="top-stack-2xl flex max-h-[calc(100dvh-2*var(--oaf-space-stack-xl))] max-w-sheet translate-y-0 flex-col gap-0 overflow-hidden p-0 max-tablet:top-auto max-tablet:bottom-0 max-tablet:max-h-[calc(100dvh-var(--oaf-size-header))] max-tablet:w-full max-tablet:max-w-none max-tablet:rounded-b-none"
        onInteractOutside={(e) => busy && e.preventDefault()}
        onEscapeKeyDown={(e) => busy && e.preventDefault()}
      >
        <div className="grid shrink-0 gap-stack-xs border-b border-border px-inset-lg pt-inset-lg pr-(--oaf-dialog-close-room) pb-inset-md max-tablet:px-inset-md max-tablet:pt-inset-md max-tablet:pr-(--oaf-dialog-close-room)">
          {/* the header keeps the close button's room for the title and the description */}
          <DialogTitle className="pr-0">{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </div>
        <Form
          className="flex min-h-0 flex-1 flex-col gap-0"
          onSubmit={(e: FormEvent<HTMLFormElement>) => {
            e.preventDefault();
            onSubmit();
          }}
        >
          <div
            ref={bodyRef}
            tabIndex={0}
            role="region"
            aria-label={bodyLabel}
            data-testid={bodyTestId}
            className="grid min-h-0 flex-1 content-start gap-stack-md overflow-y-auto px-inset-lg py-inset-md focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent max-tablet:px-inset-md"
          >
            {children}
          </div>
          <DialogFooter className="shrink-0 border-t border-border px-inset-lg py-inset-md max-tablet:px-inset-md max-tablet:pb-[max(var(--oaf-space-inset-md),env(safe-area-inset-bottom))]">{footer}</DialogFooter>
          <p role="status" className="sr-only">
            {status ?? ""}
          </p>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
