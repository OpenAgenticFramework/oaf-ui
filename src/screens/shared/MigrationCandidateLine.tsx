// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Where a version's move to the current release stands** (oaf-ui#138, for oaf-ui#126), under the
 * version in Versions: the newest candidate the service froze from it and its tests, as
 * `listAgentVersions` reads them (`MigrationCandidate`). Nothing here is worked out by the screen:
 *
 * - `pending`: some tests still run on it ("1 of 2 done").
 * - `passed`: every test passed on it.
 * - `failed`: some failed, counted.
 * - `outdated`: a test was written after it was frozen; the next move freezes it again.
 *
 * A badge (an icon and words, never colour alone), with the release it targets as a tooltip.
 */
import { CheckCircle2, LoaderCircle, TriangleAlert, XCircle } from "lucide-react";
import type { components } from "../../api/schema";
import { Badge } from "../../ds/patterns/Badge";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/versions.json";
import { shortGeneration } from "./MigrateVersionAction";

addCatalogue(words);

export type MigrationCandidate = components["schemas"]["MigrationCandidate"];

export function MigrationCandidateLine({ candidate }: { candidate: MigrationCandidate }) {
  const t = useT();
  const total = candidate.tests_passed + candidate.tests_failed + candidate.tests_pending;
  const title = t("versions.candidate_target", { generation: shortGeneration(candidate.target_generation) });
  const badge = (() => {
    switch (candidate.status) {
      case "pending":
        return (
          // Still running, in the activity tone (F-030): the spinner turns, not a grey chip.
          <Badge tone="activity" icon={LoaderCircle}>
            {t("versions.candidate_pending", { done: candidate.tests_passed + candidate.tests_failed, total })}
          </Badge>
        );
      case "passed":
        return (
          <Badge tone="ok" icon={CheckCircle2}>
            {t("versions.candidate_passed")}
          </Badge>
        );
      case "failed":
        return (
          <Badge tone="danger" icon={XCircle}>
            {t("versions.candidate_failed", { count: candidate.tests_failed })}
          </Badge>
        );
      case "outdated":
        return (
          <Badge tone="warning" icon={TriangleAlert}>
            {t("versions.candidate_outdated")}
          </Badge>
        );
    }
  })();
  return (
    <span className="inline-flex w-fit max-w-full flex-wrap items-center gap-2 text-xs font-normal text-fg-muted" title={title} data-testid="migration-candidate" data-status={candidate.status}>
      {badge}
    </span>
  );
}
