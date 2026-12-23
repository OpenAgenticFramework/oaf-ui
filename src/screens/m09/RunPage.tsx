// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The run page** (`/runs/:id`, S8; oaf-ui#116): what ran and what came out first, the rest folded.
 * The page itself is `RunView`, loaded lazily so the first load carries none of it, with its own words
 * (`i18n/lazy/runPage.json`); this module is what `App.tsx` imports.
 */
import { Suspense } from "react";
import { RUN_POLL_MS } from "../../api/poll";
import { RouteFallback } from "../../ds/patterns/Loading";
import { Page } from "../../ds/patterns/Page";
import { lazyRoute } from "../../lazyRoute";

export { structuredOf } from "./answer";

const RunView = lazyRoute(() => import("./RunView"));

/**
 * While the page's code arrives: nothing for 300 ms, then the activity bar on the page's top edge (feedback states,
 * loading A). At the runs pages' one width, so the column does not move when the run is drawn.
 */
function Loading() {
  return (
    <Page width="wide">
      <RouteFallback />
    </Page>
  );
}

export default function RunPage({ runId, pollMs = RUN_POLL_MS }: { runId: string; pollMs?: number }) {
  return (
    <Suspense fallback={<Loading />}>
      <RunView runId={runId} pollMs={pollMs} />
    </Suspense>
  );
}
