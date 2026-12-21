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
import { Banner } from "../../ds/patterns/Banner";
import { copyText } from "../../ds/patterns/copy";
import { DrawIcon } from "../../ds/patterns/DrawIcon";
import { ThinkingDots } from "../../ds/patterns/ThinkingDots";
import { useSeen } from "../../ds/patterns/useSeen";
import { cn } from "../../ds/cn";
import { useT } from "../../i18n";
import { ActivitySpinner } from "./ActivityLine";
import type { Agent } from "./agents";
import type { SaveStatus } from "./autosave";
import { draftChange, type DraftChange, type DraftValues } from "./draft";

/**
 * Each state's look (feedback states, saving A): Saving in the activity tone with a turning spinner and
 * moving dots; Saved in the success tone, its check drawn in as it arrives; Offline in the offline look
 * (amber, a cloud crossed out); a change to confirm in the solid Needs you look; the rest in their
 * warning or danger tone. Icon and words always, never colour alone.
 */
const LOOK: Record<
  SaveStatus["kind"],
  { icon: LucideIcon; tone: string; spin?: boolean }
> = {
  idle: { icon: Check, tone: "text-fg-muted" },
  pending: { icon: LoaderCircle, tone: "text-activity", spin: true },
  saving: { icon: LoaderCircle, tone: "text-activity", spin: true },
  saved: { icon: Check, tone: "text-success" },
  offline: { icon: CloudOff, tone: "text-offline" },
  conflict: { icon: TriangleAlert, tone: "text-warning" },
  lock_lost: { icon: Lock, tone: "text-danger" },
  invalid: { icon: AlertCircle, tone: "text-warning" },
  needs_confirmation: {
    icon: Hand,
    tone: "fb-ring-attention rounded-pill bg-needs-you px-2 text-fg-on-needs-you [--fb-tone:var(--oaf-color-needs-you)]",
  },
  error: { icon: AlertCircle, tone: "text-danger" },
};

/** True for a while after `kind` became `to` while shown (not when it mounted so): the moment to draw a mark. */
function useArrivedAt(kind: string, to: string): boolean {
  const [last, setLast] = useState(kind);
  const [arrived, setArrived] = useState(false);
  if (last !== kind) {
    setLast(kind);
    setArrived(kind === to);
  }
  return arrived;
}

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
  const saving = status.kind === "pending" || status.kind === "saving";
  const words: Record<SaveStatus["kind"], string> = {
    idle,
    pending: t("ds.busy.saving"),
    saving: t("ds.busy.saving"),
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
  // The check draws in when the save lands, not when the page opens on a saved draft.
  const justSaved = useArrivedAt(status.kind, "saved");
  // Needs you's slow ring stops once the person has seen it.
  const { ref } = useSeen<HTMLSpanElement>({ enabled: status.kind === "needs_confirmation" });
  // `idle` without a change this visit: the draft's own state (Draft, Unpublished changes), no icon.
  const plain = status.kind === "idle";
  const iconClass = "size-4 shrink-0";
  return (
    <span
      ref={status.kind === "needs_confirmation" ? ref : undefined}
      role="status"
      data-testid="save-state"
      data-state={status.kind}
      className={cn("inline-flex items-center gap-inline-sm text-sm", look.tone, (status.kind === "saved" || status.kind === "offline") && "fb-enter")}
    >
      {!plain &&
        (look.spin ? (
          <ActivitySpinner className={iconClass} />
        ) : status.kind === "saved" && justSaved ? (
          <DrawIcon icon={Icon} className={iconClass} />
        ) : (
          <Icon aria-hidden className={iconClass} />
        ))}
      <span>
        {words[status.kind]}
        {saving && <ThinkingDots />}
      </span>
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
    // Work at risk (the lock went elsewhere with unsaved changes): the error notice, said at once.
    <Banner
      tone="danger"
      urgent
      data-testid="kept-edits"
      icon={Lock}
      title={t("agent_page.kept_title")}
      actions={
        <>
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
        </>
      }
    >
      {t(canSave ? "agent_page.kept_body_free" : "agent_page.kept_body")}
    </Banner>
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
      {/* Autosave is paused until the person chooses: the warning notice, said at once. */}
      <Banner
        tone="warning"
        urgent
        title={<span id={`${id}-title`}>{t("agent_page.conflict_title")}</span>}
        actions={
          <>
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
          </>
        }
      >
        {t("agent_page.conflict_body")}
      </Banner>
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
