// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The expression box** (Task 6b): a text area over a highlighted copy of its own text, with
 * completion of the item's field names after `item.`. Nothing here evaluates the expression (ADR
 * 0003); the highlighting is `tokenize`'s, and a problem's range (from the service's check or
 * preview) is underlined in the copy and named in the text below it.
 *
 * Completion is a list box the text area owns (`aria-controls`, `aria-activedescendant`): ArrowDown
 * and ArrowUp move, Enter or Tab accept, Escape closes. It opens while typing after `item.` and only
 * when there is something to offer.
 */
import { useId, useState, type KeyboardEvent, type ReactNode } from "react";
import { useFocusOnMount } from "./focusOnMount";
import { cn } from "../../ds/cn";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import workflowsScreenWords from "../../i18n/lazy/workflowsScreen.json";
import { acceptCompletion, completionAt, MAX_EXPRESSION_LENGTH, tokenize, type Completion, type FieldInfo, type TokenKind } from "./mapping";

addCatalogue(workflowsScreenWords);

const TOKEN_CLASS: Record<TokenKind, string> = {
  text: "text-fg",
  hole: "text-fg-muted",
  item: "text-accent font-semibold",
  ident: "text-fg",
  string: "text-fg italic",
  number: "text-accent",
  keyword: "text-accent",
  operator: "text-fg-muted",
  space: "",
};

/** The highlighted copy, with `range` (character offsets) underlined. */
function Highlight({ text, range }: { text: string; range: { start: number; end: number } | null }) {
  const out: ReactNode[] = [];
  let at = 0;
  tokenize(text).forEach((tok, i) => {
    const start = at;
    const end = at + tok.text.length;
    at = end;
    const cls = TOKEN_CLASS[tok.kind];
    if (!range || end <= range.start || start >= range.end) {
      out.push(
        <span key={i} className={cls} data-token={tok.kind}>
          {tok.text}
        </span>,
      );
      return;
    }
    // Split the token at the range's edges, so only the marked characters are underlined.
    const a = Math.max(range.start, start) - start;
    const b = Math.min(range.end, end) - start;
    if (a > 0) out.push(<span key={`${i}a`} className={cls}>{tok.text.slice(0, a)}</span>);
    out.push(
      <span key={`${i}b`} className={cn(cls, "underline decoration-danger decoration-wavy underline-offset-4")} data-problem>
        {tok.text.slice(a, b)}
      </span>,
    );
    if (b < tok.text.length) out.push(<span key={`${i}c`} className={cls}>{tok.text.slice(b)}</span>);
  });
  return <>{out}</>;
}

export function ExpressionBox({
  label,
  value,
  onChange,
  fields,
  problemRange,
  disabled,
  describedBy,
  onFocus,
  focusOnMount = false,
}: {
  label: string;
  value: string;
  onChange(value: string): void;
  fields: readonly FieldInfo[];
  problemRange: { start: number; end: number } | null;
  disabled?: boolean;
  describedBy?: string;
  onFocus?(): void;
  /** Take the focus when first shown (a mapped field just added for the person to fill in). */
  focusOnMount?: boolean;
}) {
  const t = useT();
  const id = useId();
  const area = useFocusOnMount<HTMLTextAreaElement>(focusOnMount);
  const [completion, setCompletion] = useState<Completion | null>(null);
  const [active, setActive] = useState(0);

  const refresh = (text: string, caret: number) => {
    const next = completionAt(text, caret, fields);
    setCompletion(next);
    setActive(0);
  };
  const accept = (option: string) => {
    const el = area.current;
    if (!el || !completion) return;
    const next = acceptCompletion(value, el.selectionStart, completion, option);
    onChange(next.text);
    setCompletion(null);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(next.caret, next.caret);
    });
  };
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (!completion) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const n = completion.options.length;
      setActive((i) => (i + (e.key === "ArrowDown" ? 1 : n - 1)) % n);
    } else if (e.key === "Enter" || e.key === "Tab") {
      e.preventDefault();
      accept(completion.options[active]);
    } else if (e.key === "Escape") {
      e.preventDefault();
      setCompletion(null);
    }
  };
  const listId = `${id}-completions`;
  const box = "m-0 min-h-16 w-full whitespace-pre-wrap break-words rounded-md px-2 py-2 font-mono text-sm leading-6";

  return (
    <div className="grid gap-1">
      <label htmlFor={`${id}-input`} className="text-sm font-medium text-fg">
        {label}
      </label>
      <div className="relative">
        <pre aria-hidden className={cn(box, "pointer-events-none border border-transparent")} data-testid="expression-highlight">
          <Highlight text={value} range={problemRange} />
          {"\n"}
        </pre>
        <textarea
          ref={area}
          id={`${id}-input`}
          className={cn(
            box,
            "absolute inset-0 resize-none overflow-hidden border border-border-strong bg-transparent text-transparent caret-fg selection:bg-accent-subtle selection:text-fg disabled:opacity-60",
            // A problem: a 2 px edge in the ink, as an invalid field has, and the message with its icon below.
            problemRange && "border-fg shadow-[inset_0_0_0_1px_var(--oaf-color-fg)]",
          )}
          spellCheck={false}
          autoComplete="off"
          value={value}
          maxLength={MAX_EXPRESSION_LENGTH}
          disabled={disabled}
          role="combobox"
          aria-expanded={completion !== null}
          aria-autocomplete="list"
          aria-controls={listId}
          aria-activedescendant={completion ? `${listId}-${active}` : undefined}
          aria-describedby={describedBy}
          aria-invalid={problemRange !== null || undefined}
          onFocus={onFocus}
          onChange={(e) => {
            onChange(e.target.value);
            refresh(e.target.value, e.target.selectionStart);
          }}
          onKeyDown={onKeyDown}
          onBlur={() => setCompletion(null)}
        />
      </div>
      <ul
        id={listId}
        role="listbox"
        aria-label={t("workflows.mapping.completions")}
        hidden={completion === null}
        className="grid max-h-40 overflow-auto rounded-md border border-border bg-surface py-1 text-sm shadow"
      >
        {completion?.options.map((option, i) => (
          <li
            key={option}
            id={`${listId}-${i}`}
            role="option"
            aria-selected={i === active}
            data-active={i === active ? "" : undefined}
            className={cn("cursor-pointer px-2 py-1 font-mono", i === active && "bg-accent-subtle")}
            // Keep the text area's focus: accept on mouse down, before the blur would close the list.
            onMouseDown={(e) => {
              e.preventDefault();
              accept(option);
            }}
          >
            {option}
          </li>
        ))}
      </ul>
    </div>
  );
}
