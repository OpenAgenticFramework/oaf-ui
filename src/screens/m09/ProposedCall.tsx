// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The call a tool approval gates** (OpenAgenticFramework#27): the tool and every argument, so a person
 * approves what they read and not a verb. The service sends it only on the detail read, and only to
 * somebody who may read the run's events.
 *
 * - **Everything is text.** The arguments are the model's, so nothing in them is Markdown, HTML or a link,
 *   and a character that hides or reorders text (a zero-width space, a right-to-left override) is written
 *   as its code.
 * - **Nothing is left out without saying so.** A long value or name is cut with a button that shows all of
 *   it, and each value says what kind it is, so the text "true" is not read as the value true.
 * - **The text is the approval's.** `arguments` is the exact text the approval's digest is of. It is laid
 *   out field by field only when what the browser parsed writes back to that same text: a number with more
 *   digits than JavaScript keeps does not, and then the text itself is shown.
 */
import { useState } from "react";
import { Button } from "../../ds/components/button";
import { LoadingLabel } from "../../ds/patterns/Loading";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/proposedCall.json";
import type { PendingAction } from "./PendingActionShared";

addCatalogue(words);

/** A value, or a name, longer than this is cut. */
export const CUT_AT = 300;
/** A value of more lines than this is cut too: 300 line breaks would push the rest of the card away. */
const CUT_LINES = 8;

/** Controls, format characters, everything Unicode says may be drawn as nothing, the blank braille cell, and every space but the plain one. */
const HIDDEN = /(?![\n\t ])[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}\p{Z}\u2800]/gu;

/** `text` with every character that cannot be seen, or that reorders the others, written as its code. */
export function visible(text: string): string {
  return text.replace(HIDDEN, (c) => `⟨U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}⟩`);
}

/** The arguments as fields, or `null` when only the exact text says what they are. */
export function fieldsOf(text: string): [string, unknown][] | null {
  try {
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;
    return JSON.stringify(parsed) === text ? Object.entries(parsed) : null;
  } catch {
    return null;
  }
}

function cut(text: string): string {
  const short = text.split("\n").slice(0, CUT_LINES).join("\n").slice(0, CUT_AT);
  // Never half of a character.
  return short.replace(/[\ud800-\udbff]$/, "");
}

/** `text`, cut when it is long, with a button that shows all of it. `whole`: shown in full at first. */
function useCut(text: string, whole = false) {
  const t = useT();
  const [all, setAll] = useState(whole);
  const short = cut(text);
  const long = short.length < text.length;
  return {
    shown: visible(long && !all ? short : text) + (long && !all ? "…" : ""),
    toggle: long && (
      <Button size="sm" variant="ghost" className="w-fit" aria-expanded={all} onClick={() => setAll(!all)}>
        {all ? t("runs.pending.call.show_less") : t("runs.pending.call.show_all", { count: text.length })}
      </Button>
    ),
  };
}

function Text({ text, whole }: { text: string; whole?: boolean }) {
  const { shown, toggle } = useCut(text, whole);
  return (
    <>
      <pre className="m-0 rounded-md border border-border bg-inset px-inset-sm py-1 font-mono text-xs break-words whitespace-pre-wrap text-fg">{shown}</pre>
      {toggle}
    </>
  );
}

/** What kind of value it is, said beside its name: the text "true" and the value true read the same otherwise. */
function typeOf(value: unknown): "text" | "number" | "boolean" | "null" | "list" | "object" {
  if (value === null) return "null";
  if (Array.isArray(value)) return "list";
  return typeof value === "string" ? "text" : typeof value === "number" ? "number" : typeof value === "boolean" ? "boolean" : "object";
}

function Argument({ name, value }: { name: string; value: unknown }) {
  const t = useT();
  const { shown, toggle } = useCut(name);
  return (
    <div className="grid min-w-0 gap-1">
      <dt className="grid gap-1 text-xs text-fg-muted">
        <span>
          <span className="font-medium break-all">{shown}</span> <span data-testid="proposed-call-type">({t(`runs.pending.call.type.${typeOf(value)}`)})</span>
        </span>
        {toggle}
      </dt>
      <dd className="m-0 grid min-w-0 gap-1">
        <Text text={typeof value === "string" ? value : JSON.stringify(value, null, 2)} />
      </dd>
    </div>
  );
}

/**
 * Draws nothing for any other kind of request. `state`: whether the detail that carries the call is
 * still on its way, was read, or was refused.
 * `titled`: the card's title already says the tool in words, so its id is left to the card's details.
 */
export function ProposedCall({ action, state = "read", titled = false }: { action: PendingAction; state?: "loading" | "read" | "unread"; titled?: boolean }) {
  const t = useT();
  if (action.kind !== "tool_approval") return null;
  if (state === "loading") return <LoadingLabel thing={t("runs.pending.call.thing")} />;
  const call = action.proposed_call;
  if (!call)
    return action.status === "open" ? (
      <p className="text-sm text-fg-muted" data-testid="proposed-call-missing">
        {t(state === "unread" ? "runs.pending.call.unread" : "runs.pending.call.missing")}
      </p>
    ) : null;
  const fields = fieldsOf(call.arguments);
  return (
    <section className="grid min-w-0 gap-2" data-testid="proposed-call" aria-label={t("runs.pending.call.title")}>
      <p className="text-xs font-semibold text-fg">{t("runs.pending.call.title")}</p>
      {!titled && (
        <p className="text-sm text-fg-muted">
          {t("runs.pending.call.tool")}: <code className="font-mono text-xs break-all text-fg">{visible(call.tool_id)}</code>
        </p>
      )}
      {fields === null ? (
        // Whole at first: cut, one long value could hide the ones after it.
        <Text text={call.arguments} whole />
      ) : fields.length === 0 ? (
        <p className="text-sm text-fg-muted">{t("runs.pending.call.none")}</p>
      ) : (
        <dl className="grid min-w-0 gap-2">
          {fields.map(([name, value]) => (
            <Argument key={name} name={name} value={value} />
          ))}
        </dl>
      )}
      {call.masked && <p className="text-sm text-fg-muted">{t("runs.pending.call.masked")}</p>}
    </section>
  );
}
