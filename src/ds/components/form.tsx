// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Form fields: a label, a control, an optional description and an error, wired with ids so a screen
 * reader announces all three. Pass the control as a render function to receive the wiring props.
 */
import { Label as LabelPrimitive } from "radix-ui";
import { useId, type ComponentProps, type ReactNode } from "react";
import { cn } from "../cn";

export function Label({ className, ...props }: ComponentProps<typeof LabelPrimitive.Root>) {
  return <LabelPrimitive.Root className={cn("text-sm font-medium text-fg", className)} {...props} />;
}

export interface FieldControlProps {
  id: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
}

/**
 * `mark`: "(required)" or "(optional)" after the label, in the muted regular weight (COMPONENTS.md,
 * Fields: required and optional fields say so). Translated by the caller.
 */
export function Field(props: {
  label: ReactNode;
  mark?: ReactNode;
  description?: ReactNode;
  error?: ReactNode;
  children: (control: FieldControlProps) => ReactNode;
  className?: string;
}) {
  const id = useId();
  const descId = props.description ? `${id}-desc` : undefined;
  const errId = props.error ? `${id}-err` : undefined;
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
      {props.children({ id, "aria-describedby": describedBy, "aria-invalid": props.error ? true : undefined })}
      {props.description && (
        <p id={descId} className="text-sm text-fg-muted">
          {props.description}
        </p>
      )}
      {props.error && (
        <p id={errId} className="text-sm text-danger">
          {props.error}
        </p>
      )}
    </div>
  );
}

export function Form({ className, ...props }: ComponentProps<"form">) {
  return <form className={cn("grid gap-4", className)} noValidate {...props} />;
}
