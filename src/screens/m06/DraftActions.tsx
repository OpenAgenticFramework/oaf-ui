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
 *   back whatever the answer. Failing tests (`agent.tests_failed`) open the publish dialog, whose
 *   reason is sent the same way.
 *
 * Loaded lazily from the profile (`check:bundle-size`), with the profile's words.
 */
import { useQueryClient } from "@tanstack/react-query";
import { Rocket } from "lucide-react";
import { useState } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import { Button } from "../../ds/components/button";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { useT } from "../../i18n";
import { agentKey, type Agent } from "./agents";
import { profileKey } from "./profile";
import { failingTestsOf, PublishDialog } from "./PublishDialog";
import { addCatalogue } from "../../i18n/lazy";
import agentTestsWords from "../../i18n/lazy/agentTests.json";

addCatalogue(agentTestsWords);

export default function DraftActions({
  agent,
  canPublish,
  holding,
  dirty,
  onPublished,
  onLockRefused,
  primary = false,
}: {
  agent: Agent;
  canPublish: boolean;
  /** This person holds the draft's edit lock (they chose Edit). */
  holding: boolean;
  /** Unsaved changes on screen: save before publishing. */
  dirty: boolean;
  /** After a publish: read the agent again, and give back a lock this person was holding. */
  onPublished(): Promise<void>;
  /** A publish refused while this person held the lock (`agent.lock_not_held`, `agent.locked`). */
  onLockRefused(body: ApiErrorBody): void;
  /** Publish as the page's one primary whoever holds the lock (the agent page's panel head, slice C3a). */
  primary?: boolean;
}) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const [failing, setFailing] = useState<string[] | null>(null);
  // The revision a failing-tests refusal was about: a reason given in the dialog publishes that
  // revision or nothing (a draft changed meanwhile is refused as stale, never published unseen).
  const [refusedAt, setRefusedAt] = useState<string | null>(null);
  const at = { params: { path: { agent_id: agent.id } } };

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
      }
      if (reason !== null && refusedAt !== null) etag = refusedAt;
      const { data, error: refused } = await client.POST("/v1/agents/{agent_id}/publish", {
        params: { path: { agent_id: agent.id }, header: { "if-match": etag ?? "" } },
        ...(reason === null ? {} : { body: { override_failing_tests: { reason } } }),
      });
      if (!data) throw refused;
      setFailing(null);
      await onPublished();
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

  const publish = async () => {
    setBusy(true);
    setError(null);
    const refused = await publishWith(null);
    const ids = failingTestsOf(refused);
    if (ids !== null) setFailing(ids);
    else if (refused) setError(refused);
    setBusy(false);
  };

  return (
    <>
      {canPublish && (
        <Button size="sm" variant={primary || !holding ? "primary" : "secondary"} onClick={() => void publish()} disabled={busy || dirty}>
          <Rocket aria-hidden />
          {t("agents.profile.publish")}
        </Button>
      )}
      {error && (
        <div className="order-last basis-full">
          <ApiErrorMessage error={error} />
        </div>
      )}
      {failing !== null && <PublishDialog agentId={agent.id} failing={failing} onOverride={(reason) => publishWith(reason)} onClose={() => setFailing(null)} />}
    </>
  );
}
