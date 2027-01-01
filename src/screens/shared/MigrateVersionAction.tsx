// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Move to the current release** in a versions list (OpenAgenticFramework#35), shared by the agent's
 * and the workflow's Versions and offered to a role with the publish action: a new version made from
 * this one on the release the server runs now. The dialog only asks (oaf-ui#126, decision 20); on
 * confirm the move starts in `migrationStore.ts` and Versions follows it (`MigrationProgress.tsx`).
 * While one move of the target is under way, the button of every version says so and does nothing.
 *
 * What the button does is said before it is pressed (oaf-ui#134): `MoveToCurrentHint`, one line the list
 * shows below its rows (not under every row's button), which each button points at.
 *
 * The dialog, and its words, load when it is opened (`MigrateGeneration.tsx`). The button's own words
 * are in the versions catalogue, added here too so the button never depends on `LiveVersion.tsx`
 * having loaded first.
 */
import { ArrowUpCircle } from "lucide-react";
import { Suspense, useState } from "react";
import { cn } from "../../ds/cn";
import { Button } from "../../ds/components/button";
import { RouteFallback } from "../../ds/patterns/Loading";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/versions.json";
import { lazyRoute } from "../../lazyRoute";
import type { MigrateOutcome } from "./migrationOutcome";
import { migrationNoteId } from "./MigrationProgress";
import { ACTIVE_PHASES, startMigration, useMigration, type CandidateStatusReader } from "./migrationStore";

addCatalogue(words);

const MigrateGenerationDialog = lazyRoute(() => import("./MigrateGeneration"));

/** The id of the line that says what "Move to the current release" does, in the list of `target`. */
function hintId(target: string): string {
  return `migrate-hint-${target.replace(/[^a-zA-Z0-9_-]/g, "-")}`;
}

/**
 * The line that says what **Move to the current release** does and when to use it, once for the list of
 * `target`; every button of that list points at it. Shown where the buttons are (a role with the publish
 * action, a list with rows), below the rows: above them it pushed the rows out of the narrow side panel.
 */
export function MoveToCurrentHint({ target, className }: { target: string; className?: string }) {
  const t = useT();
  return (
    <p id={hintId(target)} className={cn("max-w-prose text-xs text-fg-muted", className)}>
      {t("versions.move_to_current_hint")}
    </p>
  );
}

/**
 * Whether a version is already on the release the server runs now: its `release_generation` is the
 * list's `current_release_generation` (oaf-api#210). Any unknown side (a version with none recorded, a
 * server that records no current release, or one from before the field) says no, so the button is
 * offered as it always was (oaf-ui#358).
 */
export function isOnCurrentRelease(releaseGeneration: string | null | undefined, currentGeneration: string | null | undefined): boolean {
  return typeof releaseGeneration === "string" && releaseGeneration !== "" && releaseGeneration === currentGeneration;
}

/**
 * "On the current release", beside a version's name, for a version the move would refuse: the reason
 * there is no **Move to the current release** on its row. Nothing for any other version.
 */
export function OnCurrentRelease({ releaseGeneration, currentGeneration }: { releaseGeneration?: string | null; currentGeneration?: string | null }) {
  const t = useT();
  if (!isOnCurrentRelease(releaseGeneration, currentGeneration)) return null;
  return <span className="text-xs font-normal text-fg-muted">{t("versions.on_current_release")}</span>;
}

/** The first 12 hex digits of a generation digest, for a person to tell two apart. */
export function shortGeneration(generation: string): string {
  return generation.replace(/^sha256:/, "").slice(0, 12);
}

/**
 * **Move to the current release** for one version of `target` (`agent:<id>`, `workflow:<id>`).
 * `migrate` makes the new version (`reason` is set only to go ahead over failing tests) and answers its
 * number or the refusal; `onMade` runs once it is made.
 */
export function MigrateVersionAction({
  target,
  version,
  releaseGeneration,
  currentGeneration,
  migrate,
  testNames,
  status,
  onMade,
}: {
  target: string;
  version: number;
  /** This version's release generation and the current one, as the versions list answers them. */
  releaseGeneration?: string | null;
  currentGeneration?: string | null;
  migrate(reason: string | null): Promise<MigrateOutcome>;
  testNames?(): Promise<ReadonlyMap<string, string>>;
  /** Reads this version's candidate status while its tests run (an agent's, oaf-ui#138). */
  status?: CandidateStatusReader;
  /** After the new version is made: read the versions and the target again. */
  onMade?(): void;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const moving = useMigration(target);
  const busy = moving !== null && ACTIVE_PHASES.has(moving.phase);
  // Nothing to move: the button would only be refused (`target_generation`). `OnCurrentRelease` says why, by the version's name.
  if (isOnCurrentRelease(releaseGeneration, currentGeneration)) return null;
  return (
    <>
      <Button
        size="sm"
        variant="secondary"
        aria-disabled={busy || undefined}
        aria-describedby={busy ? migrationNoteId(target) : hintId(target)}
        // The disabled look of the DS rather than a faded copy (feedback states, 7a); the reason is the
        // progress section above, which every row's button points at (not repeated under each row).
        className={busy ? "cursor-not-allowed border-border bg-disabled text-fg-disabled hover:bg-disabled" : undefined}
        onClick={() => !busy && setOpen(true)}
      >
        <ArrowUpCircle aria-hidden />
        {t("versions.move_to_current")}
      </Button>
      {open && (
        <Suspense fallback={<RouteFallback />}>
          <MigrateGenerationDialog
            version={version}
            testNames={testNames}
            onConfirm={() => startMigration(target, version, migrate, onMade, status)}
            onClose={() => setOpen(false)}
          />
        </Suspense>
      )}
    </>
  );
}
