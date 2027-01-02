// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Publish on the agent page** (OpenAgenticFramework#643): a draft, or a published agent whose next
 * version differs from the live one, is published from its own page, not only from inside the builder.
 * Testing the draft is the panel's Chat on Draft (slice C3c, decision 20), never a dialog here.
 *
 * - **Publish** (`publishAgent`, `If-Match`) needs the caller's edit lock. While this person edits,
 *   it publishes under the lock they hold and gives it back after, as before. Otherwise it takes the
 *   lock, reads the draft fresh (its revision is what is published), publishes, and gives the lock
 *   back whatever the answer.
 * - **It asks once** (oaf-ui#145, N6; decision 8): Publish opens `PublishDialog`, a short step with
 *   what gets published (the changes since the live version, the tools it may use), confirmed once.
 *   What is published is the draft the step showed: a draft read fresh at another revision is not
 *   published, the step shows it and asks again. Failing tests (`agent.tests_failed`) turn the same
 *   step into the reason it needs; any other refusal stays in it.
 *
 * Loaded lazily from the profile (`check:bundle-size`), with the profile's words.
 */
import { useQueryClient } from "@tanstack/react-query";
import { Rocket } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import { Button } from "../../ds/components/button";
import { returnFocus, returnFocusIfLost, useFocusKeeper } from "../../ds/returnFocus";
import { useT } from "../../i18n";
import { agentKey, type Agent } from "./agents";
import { profileKey } from "./profile";
import { failingTestsOf, PublishDialog } from "./PublishDialog";
import { addCatalogue } from "../../i18n/lazy";
import agentTestsWords from "../../i18n/lazy/agentTests.json";
import publishStepWords from "../../i18n/lazy/publishStep.json";
import feedbackWords from "../../i18n/lazy/agentFeedback.json";
import agentsScreenWords from "../../i18n/lazy/agentsScreen.json";

addCatalogue(agentTestsWords);
addCatalogue(publishStepWords);
addCatalogue(feedbackWords);
addCatalogue(agentsScreenWords);

/** The step's own refusal, in the service's shape so `ApiErrorMessage` shows it by its key. */
const MOVED: ApiErrorBody = {
  error: { code: "ui.draft_moved", message: "ui.draft_moved", message_key: "agents.publish_step.moved", details: {}, request_id: "" },
};

export default function DraftActions({
  agent,
  canPublish,
  holding,
  dirty,
  onPublished,
  onLockRefused,
  primary = false,
  quiet = false,
}: {
  agent: Agent;
  canPublish: boolean;
  /** This person holds the draft's edit lock (they chose Edit). */
  holding: boolean;
  /** Unsaved changes on screen: save before publishing. */
  dirty: boolean;
  /** After a publish: read the agent again, give back a lock this person was holding, and say the version it made. */
  onPublished(version: number): Promise<void>;
  /** A publish refused while this person held the lock (`agent.lock_not_held`, `agent.locked`). */
  onLockRefused(body: ApiErrorBody): void;
  /** Publish as the page's one primary whoever holds the lock (the agent page's panel head, slice C3a). */
  primary?: boolean;
  /** Publish beside Run (a published agent with changes): Run is the page's one primary, so Publish is secondary. */
  quiet?: boolean;
}) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const [failing, setFailing] = useState<string[] | null>(null);
  const [asking, setAsking] = useState(false);
  // The dialog is not a Radix trigger's: Cancel and Escape put focus back on the button that opened it, or
  // keyboard-only people land on the top of the page (AGT-3).
  const publishButton = useRef<HTMLButtonElement>(null);
  // The revision a failing-tests refusal was about: a reason given in the dialog publishes that
  // revision or nothing (a draft changed meanwhile is refused as stale, never published unseen).
  const [refusedAt, setRefusedAt] = useState<string | null>(null);
  const at = { params: { path: { agent_id: agent.id } } };
  const keeper = useFocusKeeper(publishButton);
  // Radix reports the step's focus trap letting go on any unmount, also the one StrictMode plays while it is
  // open: the focus is only given back once the step was really closed (set where it opens and closes).
  const askingNow = useRef(false);
  // A publish can leave nothing to publish, and the page then takes this away while Publish has the focus:
  // the focus goes to the page's heading, not to the body. A layout effect, so the button is still there.
  useLayoutEffect(() => {
    const button = publishButton.current;
    return () => {
      if (button !== null && document.activeElement === button) returnFocusIfLost(() => null);
    };
  }, []);

  /** Publish under the edit lock: answers the refusal, or `null` once published. */
  const publishWith = async (reason: string | null): Promise<ApiErrorBody | null> => {
    const take = !holding;
    if (take) {
      const taken = await client.POST("/v1/agents/{agent_id}/lock", at);
      if (!taken.data) return asErrorBody(taken.error);
    }
    let etag = queryClient.getQueryData<{ etag: string | null }>(profileKey(agent.id))?.etag ?? null;
    try {
      if (take) {
        // Nobody was editing here: read the draft as it is now, for the revision that is published.
        const fresh = await client.GET("/v1/agents/{agent_id}", at);
        if (!fresh.data) throw fresh.error;
        const freshTag = fresh.response.headers.get("etag");
        queryClient.setQueryData(profileKey(agent.id), { agent: fresh.data, etag: freshTag });
        queryClient.setQueryData(agentKey(agent.id), fresh.data);
        etag = freshTag;
        // The step showed another revision: publish nothing unseen; the step now shows this one.
        if (fresh.data.revision !== agent.revision) return MOVED;
      }
      if (reason !== null && refusedAt !== null) etag = refusedAt;
      const { data, error: refused } = await client.POST("/v1/agents/{agent_id}/publish", {
        params: { path: { agent_id: agent.id }, header: { "if-match": etag ?? "" } },
        ...(reason === null ? {} : { body: { override_failing_tests: { reason } } }),
      });
      if (!data) throw refused;
      setFailing(null);
      askingNow.current = false;
      setAsking(false);
      // Publishing may take Publish away: the focus then goes to the page's heading, not the body (review P2-1).
      keeper.keep();
      await onPublished(data.version);
      return null;
    } catch (thrown) {
      const body = asErrorBody(thrown);
      if (reason === null && failingTestsOf(body) !== null) setRefusedAt(etag);
      if (holding) onLockRefused(body);
      return body;
    } finally {
      if (take) await client.DELETE("/v1/agents/{agent_id}/lock", at).catch(() => undefined);
    }
  };

  /** Publishes, with a reason once tests failed; the answer stays in the step. */
  const publish = async (reason: string | null) => {
    setBusy(true);
    setError(null);
    const refused = await publishWith(reason);
    const ids = reason === null ? failingTestsOf(refused) : null;
    if (ids !== null) setFailing(ids);
    else if (refused) setError(refused);
    setBusy(false);
  };
  const ask = () => {
    setError(null);
    setFailing(null);
    askingNow.current = true;
    setAsking(true);
  };

  return (
    <>
      {canPublish && (
        <Button ref={publishButton} size="sm" variant={!quiet && (primary || !holding) ? "primary" : "secondary"} onClick={ask}
          busy={busy}
          busyLabel={t("ds.busy.publishing")}
          disabledReason={dirty ? t("agent_feedback.wait_saved") : undefined}
          aria-haspopup="dialog"
          // A held Enter that confirmed the step repeats on this Publish once the focus is back: it opens nothing.
          onKeyDown={(e) => e.repeat && e.preventDefault()}
        >
          <Rocket aria-hidden />
          {t("agents.profile.publish")}
        </Button>
      )}
      {asking && (
        <PublishDialog
          agent={agent}
          failing={failing}
          error={error}
          busy={busy}
          onConfirm={() => void publish(null)}
          onOverride={(reason) => void publish(reason)}
          onClose={() => {
            askingNow.current = false;
            setAsking(false);
            setFailing(null);
            setError(null);
          }}
          onClosed={() => !askingNow.current && returnFocus(publishButton.current)}
        />
      )}
    </>
  );
}
