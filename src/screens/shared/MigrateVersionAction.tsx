// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Move to the current release** in a versions list (OpenAgenticFramework#35), shared by the agent's
 * and the workflow's Versions and offered to a role with the publish action: a new version made from
 * this one on the release the server runs now. The dialog, and its words, load when it is opened
 * (`MigrateGeneration.tsx`). The button's own words are in the versions catalogue, added here too
 * so the button never depends on `LiveVersion.tsx` having loaded first.
 */
import { ArrowUpCircle } from "lucide-react";
import { Suspense, useState } from "react";
import { Button } from "../../ds/components/button";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/versions.json";
import { lazyRoute } from "../../lazyRoute";
import type { MigrateOutcome } from "./MigrateGeneration";

addCatalogue(words);

const MigrateGenerationDialog = lazyRoute(() => import("./MigrateGeneration"));

/** The first 12 hex digits of a generation digest, for a person to tell two apart. */
export function shortGeneration(generation: string): string {
  return generation.replace(/^sha256:/, "").slice(0, 12);
}

/**
 * **Move to the current release** for one version. `migrate` makes the new version (`reason` is set
 * only to go ahead over failing tests) and answers its number or the refusal; the dialog says which.
 */
export function MigrateVersionAction({
  version,
  migrate,
  testNames,
  onClosed,
}: {
  version: number;
  migrate(reason: string | null): Promise<MigrateOutcome>;
  testNames?(): Promise<ReadonlyMap<string, string>>;
  /** After the dialog closes, whatever it did: read the versions and the target again. */
  onClosed?(): void;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>
        <ArrowUpCircle aria-hidden />
        {t("versions.move_to_current")}
      </Button>
      {open && (
        <Suspense fallback={null}>
          <MigrateGenerationDialog
            version={version}
            migrate={migrate}
            testNames={testNames}
            onClose={() => {
              setOpen(false);
              onClosed?.();
            }}
          />
        </Suspense>
      )}
    </>
  );
}
