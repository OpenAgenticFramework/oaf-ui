// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **What autosave tells the person** (slice C3b; proposal v1 section 3.4; COMPONENTS.md InlineStatus):
 *
 * - `SaveIndicator`, in the panel head's second row: one polite live region, always mounted, whose
 *   words and icon change with the state (never colour alone): Saving… · All changes saved · Offline,
 *   will retry · Conflict · Not saved: <name> is editing · Not saved: fix the marked field · Couldn't
 *   save · Needs you.
 * - `KeptEdits`: the lock went to somebody else with changes not saved. They are kept, never dropped:
 *   Copy my changes, Save my changes (once the person can edit again) or Discard.
 * - `ConflictNotice`: a 412, somebody else's write in between. Autosave is paused; View changes lists
 *   each field this person changed beside theirs, then Keep mine or Use theirs.
 */
import {
  AlertCircle,
  Check,
  CloudOff,
  Copy,
  Eye,
  Hand,
  LoaderCircle,
  Lock,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import { useId, useState } from "react";
import { Button } from "../../ds/components/button";
import { copyText } from "../../ds/patterns/copy";
import { cn } from "../../ds/cn";
import { useT } from "../../i18n";
import type { Agent } from "./agents";
import type { SaveStatus } from "./autosave";
import { draftChange, type DraftChange, type DraftValues } from "./draft";

const LOOK: Record<
  SaveStatus["kind"],
  { icon: LucideIcon; tone: string; spin?: boolean }
> = {
  idle: { icon: Check, tone: "text-fg-muted" },
  pending: { icon: LoaderCircle, tone: "text-fg-muted", spin: true },
  saving: { icon: LoaderCircle, tone: "text-fg-muted", spin: true },
  saved: { icon: Check, tone: "text-fg-muted" },
  offline: { icon: CloudOff, tone: "text-warning" },
  conflict: { icon: TriangleAlert, tone: "text-warning" },
  lock_lost: { icon: Lock, tone: "text-danger" },
  invalid: { icon: AlertCircle, tone: "text-warning" },
  needs_confirmation: { icon: Hand, tone: "text-warning" },
  error: { icon: AlertCircle, tone: "text-danger" },
};

export function SaveIndicator({
  status,
  idle,
  holderName,
}: {
  status: SaveStatus;
  idle: string;
  holderName: string | null;
}) {
  const t = useT();
  const look = LOOK[status.kind];
  const Icon = look.icon;
  const words: Record<SaveStatus["kind"], string> = {
    idle,
    pending: t("agent_page.save_state_saving"),
    saving: t("agent_page.save_state_saving"),
    saved: t("agent_page.save_state_saved"),
    offline: t("agent_page.save_state_offline"),
    conflict: t("agent_page.save_state_conflict"),
    lock_lost: holderName
      ? t("agent_page.save_state_lock_lost", { name: holderName })
      : t("agent_page.save_state_lock_lost_unknown"),
    invalid: t("agent_page.save_state_invalid"),
    needs_confirmation: t("agent_page.save_state_confirm"),
    error: t("agent_page.save_state_error"),
  };
  // `idle` without a change this visit: the draft's own state (Draft, Unpublished changes), no icon.
  const plain = status.kind === "idle";
  return (
    <span
      role="status"
      data-testid="save-state"
      data-state={status.kind}
      className={cn("inline-flex items-center gap-inline-sm text-sm", look.tone)}
    >
      {!plain && (
        <Icon
          aria-hidden
          className={cn(
            "size-4 shrink-0",
            look.spin && "motion-safe:animate-spin",
          )}
        />
      )}
      {words[status.kind]}
    </span>
  );
}

/** A value as a person reads it: text as written, anything else as compact JSON. */
function shown(value: unknown, none: string): string {
  if (value === null || value === undefined || value === "") return none;
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return text.length > 400 ? `${text.slice(0, 400)}…` : text;
}

/** The changes as text for the clipboard: one field per paragraph. */
export function changesAsText(change: DraftChange): string {
  return Object.entries(change)
    .map(
      ([field, value]) =>
        `${field}:\n${typeof value === "string" ? value : JSON.stringify(value, null, 2)}`,
    )
    .join("\n\n");
}

export function KeptEdits({
  change,
  canSave,
  onSave,
  onDiscard,
}: {
  holder: string | null;
  change: DraftChange;
  /** The lock is free (or held again): the kept changes can be saved now. */
  canSave: boolean;
  onSave(): void;
  onDiscard(): void;
}) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  return (
    <div
      role="alert"
      data-testid="kept-edits"
      className="grid gap-2 rounded-md border border-danger bg-surface px-3 py-2 text-sm text-fg"
    >
      <p className="font-medium">{t("agent_page.kept_title")}</p>
      <p className="text-fg-muted">
        {t(canSave ? "agent_page.kept_body_free" : "agent_page.kept_body")}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="secondary"
          onClick={() =>
            void copyText(changesAsText(change))
              .then(() => setCopied(true))
              .catch(() => setCopied(false))
          }
        >
          <Copy aria-hidden />
          {copied ? t("agent_page.kept_copied") : t("agent_page.kept_copy")}
        </Button>
        {canSave && (
          <Button size="sm" variant="secondary" onClick={onSave}>
            {t("agent_page.kept_save")}
          </Button>
        )}
        <Button size="sm" variant="ghost" onClick={onDiscard}>
          {t("agent_page.kept_discard")}
        </Button>
      </div>
    </div>
  );
}

export function ConflictNotice({
  theirs,
  mine,
  onKeepMine,
  onUseTheirs,
}: {
  theirs: Agent;
  mine: DraftValues | null;
  onKeepMine(): void;
  onUseTheirs(): void;
}) {
  const t = useT();
  const id = useId();
  const [open, setOpen] = useState(false);
  // The fields where what this person has differs from what is stored now: their own edits, and what
  // the other person changed under them.
  const diff = mine ? draftChange(theirs, mine) : {};
  const stored = theirs as unknown as Record<string, unknown>;
  const none = t("agent_page.conflict_empty");
  return (
    <section
      aria-labelledby={`${id}-title`}
      data-testid="save-conflict"
      className="grid gap-2"
    >
      <div
        role="alert"
        className="grid gap-2 rounded-md border border-warning bg-surface px-3 py-2 text-sm text-fg"
      >
        <p id={`${id}-title`} className="font-medium">
          {t("agent_page.conflict_title")}
        </p>
        <p className="text-fg-muted">{t("agent_page.conflict_body")}</p>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            aria-expanded={open}
            aria-controls={`${id}-diff`}
            onClick={() => setOpen((o) => !o)}
          >
            <Eye aria-hidden />
            {open
              ? t("agent_page.conflict_hide")
              : t("agent_page.conflict_view")}
          </Button>
          <Button size="sm" variant="secondary" onClick={onKeepMine}>
            {t("agent_page.conflict_keep_mine")}
          </Button>
          <Button size="sm" variant="ghost" onClick={onUseTheirs}>
            {t("agent_page.conflict_use_theirs")}
          </Button>
        </div>
      </div>
      {open && (
        <div
          id={`${id}-diff`}
          role="group"
          className="text-sm"
          aria-label={t("agent_page.conflict_diff")}
        >
          {Object.keys(diff).length === 0 && (
            <p className="text-fg-muted">{t("agent_page.conflict_same")}</p>
          )}
          <dl className="grid gap-2">
            {Object.entries(diff).map(([field, yours]) => (
              <div
                key={field}
                className="grid gap-1 rounded-md border border-border p-2"
              >
                <dt className="font-mono text-xs text-fg-muted">{field}</dt>
                <dd className="grid gap-1 sm:grid-cols-2">
                  <span className="min-w-0 break-words whitespace-pre-wrap">
                    <span className="block text-xs font-medium text-fg-muted">
                      {t("agent_page.conflict_yours")}
                    </span>
                    {shown(yours, none)}
                  </span>
                  <span className="min-w-0 break-words whitespace-pre-wrap">
                    <span className="block text-xs font-medium text-fg-muted">
                      {t("agent_page.conflict_theirs")}
                    </span>
                    {shown(stored[field], none)}
                  </span>
                </dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </section>
  );
}
