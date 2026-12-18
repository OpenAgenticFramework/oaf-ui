// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * One on/off draft setting: a checkbox, its label, and an optional line explaining it.
 *
 * **The hint is a sibling of the label, not inside it**, and reaches the control through
 * `aria-describedby`. A hint nested in the `<label>` becomes part of the control's accessible
 * name, so a screen reader reads the whole paragraph as the field's name and `getByLabelText`
 * finds nothing under the name a person would use.
 */
import { useId, type ReactNode } from "react";

export function SettingSwitch({
  label,
  hint,
  checked,
  disabled,
  onChange,
}: {
  label: ReactNode;
  hint?: ReactNode;
  checked: boolean;
  disabled?: boolean;
  onChange(checked: boolean): void;
}) {
  const id = useId();
  return (
    <div className="grid gap-stack-xs">
      <label htmlFor={id} className="flex items-center gap-2 text-sm">
        <input
          id={id}
          type="checkbox"
          className="size-4 accent-accent"
          checked={checked}
          disabled={disabled}
          aria-describedby={hint ? `${id}-hint` : undefined}
          onChange={(e) => onChange(e.target.checked)}
        />
        {label}
      </label>
      {hint && (
        <p id={`${id}-hint`} className="pl-6 text-sm text-fg-muted">
          {hint}
        </p>
      )}
    </div>
  );
}
