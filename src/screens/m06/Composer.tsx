// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The composer** (COMPONENTS.md Composer; proposal v1 section 4.1, decision 15): the one message box of
 * Chat, to the published version or to the draft. It repeats where the message goes ("To: Published v3",
 * "To: Draft"), and the Draft one has its own frame (`--oaf-composer-border-draft`), never colour alone:
 * the words say it too. With a fine pointer Enter sends and Shift+Enter adds a line; on a phone or tablet
 * Return adds a line (oaf-ui#381). ⌘/Ctrl+Enter sends everywhere. Send is never the page's primary, so the
 * panel keeps one (Publish).
 */
import { Send } from "lucide-react";
import { useId, type FormEvent, type KeyboardEvent, type ReactNode, type Ref } from "react";
import { Button } from "../../ds/components/button";
import { Textarea } from "../../ds/components/input";
import { sendOnEnter, sendShortcuts, useEnterSends } from "../../ds/components/sendOnEnter";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/agentPage.json";
import feedbackWords from "../../i18n/lazy/agentFeedback.json";
import agentsScreenWords from "../../i18n/lazy/agentsScreen.json";

addCatalogue(words);
addCatalogue(feedbackWords);
addCatalogue(agentsScreenWords);

export function Composer({
  label,
  value,
  onChange,
  onSend,
  disabled = false,
  busy = false,
  sending = false,
  context,
  draft = false,
  placeholder,
  inputRef,
  attach,
  note,
}: {
  /** The form's name for assistive technology ("Message Triage bot"). */
  label: string;
  value: string;
  onChange(value: string): void;
  onSend(): void;
  /** Nothing can be typed yet (the conversation is not decided). */
  disabled?: boolean;
  /** A message is on its way or being answered: Send waits. */
  busy?: boolean;
  /** The message's run is being started: Send says "Sending…". */
  sending?: boolean;
  /** Where the message goes, shown in the bar. */
  context?: string;
  draft?: boolean;
  placeholder?: string;
  /** The message box, for a page that puts a message in it and focuses it (Edit › Tests, slice C3c). */
  inputRef?: Ref<HTMLTextAreaElement>;
  /** The files that go with the message (`AttachFiles`), under the box. */
  attach?: ReactNode;
  /** One line under the box about the message in it (a cancelled start, oaf-ui#99), tied to the box for a screen reader. */
  note?: string | null;
}) {
  const t = useT();
  const id = useId();
  const enterSends = useEnterSends();
  const empty = value.trim() === "";
  const submit = (e: FormEvent) => {
    e.preventDefault();
    // Send is not greyed out for an empty box (feedback states, 7a): pressed, it takes the person there.
    if (empty) document.getElementById(`${id}-text`)?.focus();
    if (!disabled && !busy && !empty) onSend();
  };
  const keys = (e: KeyboardEvent<HTMLTextAreaElement>) => sendOnEnter(e, !disabled && !busy && !empty, onSend, enterSends);
  return (
    // The dock (the mockups' `.oaf-composer-dock`) keeps the box at the bottom of the panel's view while the
    // conversation above it scrolls: it never falls below the edge after a few exchanges (oaf-ui#141, A4).
    <div className="oaf-composer-dock" data-testid="composer-dock">
      <form
        aria-label={label}
        className="oaf-composer"
        data-target={draft ? "draft" : "published"}
        data-testid="composer"
        onSubmit={submit}
        aria-busy={sending}
      >
        <label htmlFor={`${id}-text`} className="sr-only">
          {t("agents.chat.message")}
        </label>
        <Textarea
          id={`${id}-text`}
          ref={inputRef}
          className="oaf-composer__input"
          rows={2}
          value={value}
          disabled={disabled}
          placeholder={placeholder}
          aria-keyshortcuts={sendShortcuts(enterSends)}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={keys}
          aria-describedby={note ? `${id}-note` : undefined}
        />
        {attach}
        <div className="oaf-composer__bar">
          {context && (
            <span
              className="oaf-composer__context"
              data-testid="composer-target"
            >
              {context}
            </span>
          )}
          {enterSends && (
            <span className="oaf-composer__hint" aria-hidden>
              {t("agent_page.chat.send_hint")}
            </span>
          )}
          <div className="ms-auto">
          <Button
            type="submit"
            size="sm"
            variant="secondary"
            // Nothing can be typed yet: held as the box is, for that moment. Sending: busy. An answer
            // still owed: held, saying why.
            disabled={disabled}
            busy={sending}
            busyLabel={t("ds.busy.sending")}
            disabledReason={busy && !sending ? t("agent_feedback.wait_answer") : undefined}
          >
            <Send aria-hidden />
            {t("agents.chat.send")}
          </Button>
          </div>
        </div>
      </form>
      {note && (
        <p id={`${id}-note`} data-testid="composer-note" className="mt-stack-xs text-xs text-fg-muted">
          {note}
        </p>
      )}
    </div>
  );
}
