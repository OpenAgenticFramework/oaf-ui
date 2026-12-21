// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Form fields: a label, a control, an optional description and an error, wired with ids so a screen
 * reader announces all three. Pass the control as a render function to receive the wiring props.
 *
 * Errors (feedback states, validation B): the message has a CircleAlert that pops and slides down 4 px
 * under its field (`fb-enter`), the control gets a 2 px edge in the field-error colour (`Input`), and a
 * message that appears after the form was sent is `role="alert"`. Validate on submit, then on blur for
 * the fields already marked, never on the first keystroke: `useFormErrors` does that, and with 2 or more
 * errors shows an `ErrorSummary` and moves focus to it; with 1 it moves focus to the field.
 */
import { CircleAlert } from "lucide-react";
import { Label as LabelPrimitive } from "radix-ui";
import { useCallback, useId, useState, type ComponentProps, type ReactNode } from "react";
import { cn } from "../cn";
import "../patterns/notices.css";

export function Label({ className, ...props }: ComponentProps<typeof LabelPrimitive.Root>) {
  return <LabelPrimitive.Root className={cn("text-sm font-medium text-fg", className)} {...props} />;
}

export interface FieldControlProps {
  id: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
}

/**
 * One field's problem: the alert icon and the message, in the field-error colour. It arrives once
 * (slides down 4 px, the icon pops; nothing under reduced motion). `announce`: `role="alert"`, for a
 * message that appears after the person acted; leave it off for one already on screen when the page
 * opened, and when an `ErrorSummary` already says it (no chatter).
 */
export function FieldError({ id, announce = false, className, children }: { id?: string; announce?: boolean; className?: string; children: ReactNode }) {
  return (
    <p id={id} role={announce ? "alert" : undefined} data-field-error className={cn("oaf-field-error fb-enter flex items-start gap-inline-xs text-sm wrap-anywhere", className)}>
      <CircleAlert aria-hidden className="fb-pop mt-0.5 shrink-0" />
      {children}
    </p>
  );
}

/**
 * `mark`: "(required)" or "(optional)" after the label, in the muted regular weight (COMPONENTS.md,
 * Fields: required and optional fields say so). Translated by the caller.
 *
 * `id`: the control's id, when something else must point at it (an `ErrorSummary` link); else one is made.
 * `announceError`: say an error that appears after the field was first drawn as an alert. Off by
 * default, so a screen opts in when it adopts validation B (`useFormErrors` gives `announceFields`,
 * off while an `ErrorSummary` says them all once); a screen's own page banner stays its only alert.
 */
export function Field(props: {
  label: ReactNode;
  mark?: ReactNode;
  description?: ReactNode;
  error?: ReactNode;
  id?: string;
  announceError?: boolean;
  children: (control: FieldControlProps) => ReactNode;
  className?: string;
}) {
  const madeId = useId();
  const id = props.id ?? madeId;
  const hasError = props.error != null && props.error !== false && props.error !== "";
  // An error already there when the field was drawn is not news; one that appears later is.
  const [errorAtStart, setErrorAtStart] = useState(hasError);
  if (errorAtStart && !hasError) setErrorAtStart(false);
  const descId = props.description ? `${id}-desc` : undefined;
  const errId = hasError ? `${id}-err` : undefined;
  const describedBy = [descId, errId].filter(Boolean).join(" ") || undefined;
  return (
    <div className={cn("grid gap-stack-sm", props.className)}>
      <Label htmlFor={id}>
        {props.label}
        {props.mark && (
          <>
            {" "}
            <span className="font-normal text-fg-muted">{props.mark}</span>
          </>
        )}
      </Label>
      {props.children({ id, "aria-describedby": describedBy, "aria-invalid": hasError ? true : undefined })}
      {props.description && (
        <p id={descId} className="text-sm text-fg-muted">
          {props.description}
        </p>
      )}
      {hasError && (
        <FieldError id={errId} announce={(props.announceError ?? false) && !errorAtStart}>
          {props.error}
        </FieldError>
      )}
    </div>
  );
}

export function Form({ className, ...props }: ComponentProps<"form">) {
  return <form className={cn("grid gap-4", className)} noValidate {...props} />;
}

export type FormErrors<N extends string> = Partial<Record<N, ReactNode>>;

/**
 * When a form says its errors (validation B): nothing while the person types; everything on submit;
 * then, for a field already marked, again when it loses focus (so a fix clears its message). `validate`
 * returns every field's problem now.
 *
 * On submit with 2 or more problems the summary shows (`summary` for `ErrorSummary`) and takes focus;
 * with 1, focus goes to that field. Give each `Field` `id={fieldId(name)}` and `onBlur={() => blur(name)}`
 * on its control, and `announceError={announceFields}`.
 */
export function useFormErrors<N extends string>(validate: () => FormErrors<N>) {
  const formId = useId();
  const [errors, setErrors] = useState<FormErrors<N>>({});
  const [summaryOpen, setSummaryOpen] = useState(false);
  const fieldId = useCallback((name: N) => `${formId}-${name}`, [formId]);
  const summaryId = `${formId}-summary`;

  const submit = (): boolean => {
    const next = present(validate());
    const names = Object.keys(next) as N[];
    setErrors(next);
    setSummaryOpen(names.length >= 2);
    if (names.length === 0) return true;
    // After React has drawn the messages (a discrete event commits before the next task).
    const target = names.length >= 2 ? summaryId : fieldId(names[0]);
    setTimeout(() => document.getElementById(target)?.focus(), 0);
    return false;
  };

  const blur = (name: N) => {
    if (!(name in errors)) return;
    const now = validate()[name];
    setErrors((prev) => {
      const copy = { ...prev };
      if (now != null && now !== false && now !== "") copy[name] = now;
      else delete copy[name];
      return copy;
    });
  };

  const names = Object.keys(errors) as N[];
  const open = summaryOpen && names.length > 0;
  return {
    errors,
    submit,
    blur,
    fieldId,
    /** Field messages are alerts only when no summary says them. */
    announceFields: !open,
    summary: { id: summaryId, open, errors: names.map((name) => ({ id: fieldId(name), message: errors[name] })) },
    reset: () => {
      setErrors({});
      setSummaryOpen(false);
    },
  };
}

function present<N extends string>(errors: FormErrors<N>): FormErrors<N> {
  const out: FormErrors<N> = {};
  for (const [name, message] of Object.entries(errors) as [N, ReactNode][]) {
    if (message != null && message !== false && message !== "") out[name] = message;
  }
  return out;
}
