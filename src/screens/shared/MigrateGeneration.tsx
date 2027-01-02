// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Move a published version to the current release: the confirmation** (M06 and M08 *Amendments
 * (2026-12-10, OpenAgenticFramework#35)*; oaf-ui#126, decision 20).
 *
 * An upgrade never changes a published version: it keeps the engine and the platform tools of the
 * release it was frozen against. This dialog is the one way a person moves it forward, and it only
 * asks: what moves (a new version is made from this one and becomes live; this one is not changed and
 * keeps running) and what the tests will check (the target's tests by name, run on the new version
 * before it is made). On confirm it closes at once and the move is followed in the Versions tab
 * (`MigrationProgress.tsx`): the tests' progress, one line per test with its run, the missing pieces
 * when the service refuses, and the override reason when tests fail. Nothing that runs waits here.
 *
 * The target is always the current release: the request names no `target_generation`. A version that is
 * already on it is refused for that field, and Versions says so (oaf-ui#358, `migrationOutcome.ts`).
 *
 * Loaded on demand from `MigrateVersionAction`, with its own words.
 */
import { ArrowUpCircle, LoaderCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "../../ds/components/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "../../ds/components/dialog";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/migrateGeneration.json";

addCatalogue(words);

export { alreadyCurrentOf, failingOf, missingOf, testsStartedOf, type MigrateOutcome, type MissingPiece } from "./migrationOutcome";

export const OVERRIDE_REASON_MAX = 500;

/** How many test names the dialog lists before "and N more". */
const NAMES_SHOWN = 6;

export default function MigrateGenerationDialog({
  version,
  testNames,
  onConfirm,
  onClose,
  onClosed,
}: {
  version: number;
  /** Reads the target's tests, id to name, to say what will be checked. */
  testNames?(): Promise<ReadonlyMap<string, string>>;
  /** The person confirmed: start the move (followed in Versions). The dialog closes after it. */
  onConfirm(): void;
  onClose(): void;
  /** Once the dialog is gone and its focus trap has let go, whichever way it closed: where the focus goes (the opener). */
  onClosed?(): void;
}) {
  const t = useT();
  // `undefined` while reading, `null` when they could not be read (or there is no way to read them).
  const [names, setNames] = useState<string[] | null | undefined>(testNames ? undefined : null);
  useEffect(() => {
    if (!testNames) return;
    let live = true;
    testNames().then(
      (read) => live && setNames([...read.values()]),
      () => live && setNames(null),
    );
    return () => {
      live = false;
    };
    // Read once, when the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        onCloseAutoFocus={(e) => {
          // Radix would hand the focus back to whatever had it before; the opener is not a Radix trigger (oaf-ui#455).
          if (!onClosed) return;
          e.preventDefault();
          onClosed();
        }}
      >
        <DialogTitle>{t("migrate_generation.title", { version })}</DialogTitle>
        <DialogDescription>{t("migrate_generation.body", { version })}</DialogDescription>
        <div className="grid gap-1 text-sm" data-testid="migration-tests-to-check">
          {names === undefined ? (
            <p role="status" className="inline-flex items-center gap-inline-xs text-activity">
              <LoaderCircle aria-hidden className="size-icon-sm shrink-0 fb-spin" />
              {t("migrate_generation.tests_reading")}
            </p>
          ) : names === null ? (
            <p>{t("migrate_generation.tests_unknown")}</p>
          ) : names.length === 0 ? (
            <p>{t("migrate_generation.tests_none")}</p>
          ) : (
            <>
              <p>{t("migrate_generation.tests_will_check")}</p>
              <ul className="grid list-disc gap-stack-xs pl-5" aria-label={t("migrate_generation.tests_list")}>
                {names.slice(0, NAMES_SHOWN).map((name, n) => (
                  <li key={`${name}:${n}`} className="break-words">
                    {name}
                  </li>
                ))}
                {names.length > NAMES_SHOWN && <li className="text-fg-muted">{t("migrate_generation.tests_more", { count: names.length - NAMES_SHOWN })}</li>}
              </ul>
            </>
          )}
        </div>
        <DialogFooter>
          <Button variant="secondary" onClick={onClose}>
            {t("ds.cancel")}
          </Button>
          <Button
            onClick={() => {
              onConfirm();
              onClose();
            }}
          >
            <ArrowUpCircle aria-hidden />
            {t("migrate_generation.confirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
