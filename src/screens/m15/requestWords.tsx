// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **What a request says, in words** (oaf-ui#141, #169): the assistant's "Latest test run: <run id>,
 * <status>, ended <ISO time>." line read as its status, how long ago it ended and a link to the run,
 * and a request digest left out (#646). The platform's own text, with the id and the date, stays
 * behind **Details**. The builder's approval card, the request's own page, the card on the run page
 * and the page opened from an email link all say it the same way.
 */
import { useTranslation } from "react-i18next";
import type { RunStatus } from "../../api/runs";
import { ActionLink } from "../../ds/patterns/ActionLink";
import { Disclosure } from "../../ds/patterns/Disclosure";
import { Markdown } from "../../ds/patterns/Markdown";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import builderWords from "../../i18n/lazy/builderWords.json";
import { RunStatusBadge } from "../m09/runStatus";
import { relativeTime } from "../m09/runTitle";
import { withoutDigest } from "./changeRisk";

addCatalogue(builderWords);

export interface LatestTestLine {
  runId: string;
  status: RunStatus;
  endedAt: string;
}

const RUN_STATUSES: readonly RunStatus[] = ["queued", "starting", "running", "waiting", "succeeded", "failed", "cancelled", "timed_out"];
const TEST_LINE = /^Latest test run: (run_[0-9A-Za-z]+), ([a-z_]+), ended (\S+?)\.?$/m;

/** The assistant's "Latest test run: <run id>, <status>, ended <ISO time>." line, if `text` has one in that form. */
export function readLatestTest(text: string): LatestTestLine | null {
  const match = TEST_LINE.exec(text);
  if (!match) return null;
  const [, runId, status, endedAt] = match;
  if (!RUN_STATUSES.includes(status as RunStatus) || Number.isNaN(Date.parse(endedAt))) return null;
  return { runId, status: status as RunStatus, endedAt };
}

/** `text` without the assistant's "Latest test run:" lines (#779), its blank lines closed up. */
export function withoutTestLine(text: string): string {
  return text
    .split("\n")
    .filter((line) => !line.startsWith("Latest test run:"))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** "Latest test run, ended 5 min ago: Done · Open the test run", the full date in the time's title. */
export function LatestTest({ test }: { test: LatestTestLine }) {
  const t = useT();
  const { i18n } = useTranslation();
  const when = relativeTime(test.endedAt, i18n.language);
  const full = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "short" }).format(new Date(test.endedAt));
  return (
    <p data-testid="approval-latest-test" className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-fg">
      <span>
        <time dateTime={test.endedAt} title={full}>
          {t("builder_words.latest_test", { when })}
        </time>
      </span>
      <RunStatusBadge status={test.status} />
      {/* It stands alone after the badge: a control with the 44 px region (TOKENS.md "Sizes"), not inline text. */}
      <ActionLink href={`/runs/${encodeURIComponent(test.runId)}`} className="font-medium">
        {t("builder_words.latest_test_open")}
      </ActionLink>
    </p>
  );
}

/**
 * A request's description in words: its text without the test-run line and the digest, the test run
 * as `LatestTest`, and the platform's full text behind **Details** whenever something was left out.
 */
export function RequestDescription({ text, headingFrom, testId }: { text: string; headingFrom?: 2 | 3 | 4; testId: string }) {
  const t = useT();
  const plain = withoutDigest(text);
  const latestTest = readLatestTest(plain);
  const description = latestTest ? withoutTestLine(plain) : plain;
  return (
    <>
      {description && <Markdown source={description} compact headingFrom={headingFrom} testId={testId} />}
      {latestTest && <LatestTest test={latestTest} />}
      {description !== text.trim() && (
        <Disclosure technical bare summary={t("builder_words.details")} className="text-xs" data-testid="request-details">
          <pre className="m-0 rounded-md border border-border bg-inset px-inset-md py-inset-sm font-mono text-caption whitespace-pre-wrap break-all">{text}</pre>
        </Disclosure>
      )}
    </>
  );
}
