// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **ChoiceCard** (mockup `.oaf-choice`, COMPONENTS.md "Fields"): one option of a "pick one, then confirm"
 * group, as a card. The whole card is the radio's label and the native radio keeps its keyboard (arrows
 * move and pick inside the group). Its accessible name is the title alone; the line under it is its
 * description, and a disabled option's reason goes there (the DisabledReason rule: never disabled
 * without saying why). Put the cards in a `fieldset` with a `legend`, one `name` for the group; the
 * dialog's footer holds the one primary.
 *
 * Checked: the accent edge and the selected fill, plus the filled radio (never colour alone).
 * Disabled: the disabled fill and a disabled title, never a fade; the reason under it keeps its readable colour.
 * Read-only (`readOnly`): the choice someone may see but not change. Not disabled: no radio, no disabled fill,
 * the title in `text-fg`, so the value reads at full contrast (TOKENS.md: `bg-disabled` is not for read-only
 * content). Show the current choice alone, inside `ReadOnlyChoice`, which says why it cannot be changed.
 */
import { useId, type ReactNode } from "react";
import { cn } from "../cn";

interface ChoiceCardCommon {
  /** The visible title: the option's accessible name. */
  title: ReactNode;
  /** The line under the title (its description); for a disabled option, the reason it is. */
  description: ReactNode;
  /** A picture before the title, such as an agent's avatar; decorative (`aria-hidden`), the title names the option. */
  lead?: ReactNode;
  /** A trailing badge or icon, centred on the card's height (`.oaf-choice__side`). */
  side?: ReactNode;
  value?: string;
  className?: string;
}

/** A card someone can pick: a radio of its group, so it needs the group's name, its state and what picking does. */
interface InteractiveChoiceCardProps extends ChoiceCardCommon {
  readOnly?: false;
  /** The radio group's name, the same for every card of the group. */
  name: string;
  checked: boolean;
  /** Picks this option. */
  onChange(): void;
  disabled?: boolean;
}

/** Shown as text, not as a radio: a value this person may see but not change (`ReadOnlyChoice`). No group, no state. */
interface ReadOnlyChoiceCardProps extends ChoiceCardCommon {
  readOnly: true;
  name?: never;
  checked?: never;
  onChange?: never;
  disabled?: never;
}

export type ChoiceCardProps = InteractiveChoiceCardProps | ReadOnlyChoiceCardProps;

export function ChoiceCard(props: ChoiceCardProps) {
  const titleId = useId();
  const descriptionId = useId();
  const { title, description, lead, side, value, className } = props;
  if (props.readOnly) {
    return (
      <div
        data-readonly=""
        data-value={value}
        className={cn("flex items-start gap-inline-md rounded-lg border border-border bg-surface p-inset-md text-ui", className)}
      >
        {lead && <span className="shrink-0">{lead}</span>}
        <span className="grid min-w-0 flex-1 gap-stack-xs">
          <span className="font-medium text-fg">{title}</span>
          <span className="text-fg-muted">{description}</span>
        </span>
        {side && <span className="shrink-0 self-center">{side}</span>}
      </div>
    );
  }
  const { name, checked, onChange, disabled = false } = props;
  return (
    <label
      data-checked={checked ? "" : undefined}
      className={cn(
        "flex items-start gap-inline-md rounded-lg border border-border bg-surface p-inset-md text-sm transition-colors duration-fast ease-out has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent",
        checked && "border-border-strong bg-selected",
        disabled ? "cursor-not-allowed bg-disabled" : "cursor-pointer hover:border-border-strong",
        className,
      )}
    >
      <input
        type="radio"
        name={name}
        value={value}
        className="mt-0.5 size-4 shrink-0 accent-accent"
        checked={checked}
        disabled={disabled}
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        onChange={onChange}
      />
      {lead && <span className="shrink-0">{lead}</span>}
      <span className="grid min-w-0 flex-1 gap-stack-xs">
        <span id={titleId} className={cn("font-medium", disabled ? "text-fg-disabled" : "text-fg")}>
          {title}
        </span>
        <span id={descriptionId} className="text-fg-muted">
          {description}
        </span>
      </span>
      {side && <span className="shrink-0 self-center">{side}</span>}
    </label>
  );
}

/**
 * **A read-only choice** (DS-5): what a "pick one" group is set to, for someone who may see it but not change
 * it. The question stays as the group's name, the current choice is shown as a read-only `ChoiceCard` (text,
 * not a disabled radio, so it reads at full contrast and a screen reader reads it as text), and `reason` says
 * who can change it ("Only an admin can change this."), as the group's description. Never a disabled
 * fieldset: disabled radios cannot be focused, and their greyed value fails 4.5:1.
 */
export function ReadOnlyChoice({ legend, reason, children, className, "data-testid": testId }: {
  /** The question the choices answer: the group's accessible name. */
  legend: ReactNode;
  /** Why it cannot be changed here, and who can. */
  reason: ReactNode;
  /** The current choice, as `<ChoiceCard readOnly …/>`. */
  children: ReactNode;
  className?: string;
  "data-testid"?: string;
}) {
  const legendId = useId();
  const reasonId = useId();
  return (
    <div role="group" aria-labelledby={legendId} aria-describedby={reasonId} data-readonly="" data-testid={testId} className={cn("grid gap-stack-sm", className)}>
      <p id={legendId} className="text-ui font-medium text-fg">
        {legend}
      </p>
      {children}
      <p id={reasonId} className="text-ui text-fg-muted">
        {reason}
      </p>
    </div>
  );
}
