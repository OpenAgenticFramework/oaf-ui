// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Test and Publish on the agent page** (OpenAgenticFramework#643): a draft, or a published agent
 * whose next version differs from the live one, is tested and published from its own page, not only
 * from inside the builder.
 *
 * - **Test** starts one test run of the draft as it stands (`startAgentTestRun`, no edit lock needed)
 *   and links to it; the run page shows its steps and output. The Tests tab keeps the full panel.
 * - **Publish** (`publishAgent`, `If-Match`) needs the caller's edit lock. While this person edits,
 *   it publishes under the lock they hold and gives it back after, as before. Otherwise it takes the
 *   lock, reads the draft fresh (its revision is what is published), publishes, and gives the lock
 *   back whatever the answer. Failing tests (`agent.tests_failed`) open the publish dialog, whose
 *   reason is sent the same way.
 *
 * Loaded lazily from the profile (`check:bundle-size`), with the profile's words.
 */
import { useQueryClient } from "@tanstack/react-query";
import { FlaskConical, Play, Rocket } from "lucide-react";
import { useState } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import { Button } from "../../ds/components/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "../../ds/components/dialog";
import { Field, Form } from "../../ds/components/form";
import { Textarea } from "../../ds/components/input";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { useT } from "../../i18n";
import { Link } from "../../shell/router";
import { agentKey, type Agent } from "./agents";
import { profileKey } from "./profile";
import { failingTestsOf, PublishDialog } from "./PublishDialog";
import { addCatalogue } from "../../i18n/lazy";
import agentTestsWords from "../../i18n/lazy/agentTests.json";

addCatalogue(agentTestsWords);

export default function DraftActions({
  agent,
  canTest,
  canPublish,
  holding,
  dirty,
  onPublished,
  onLockRefused,
  primary = false,
}: {
  agent: Agent;
  canTest: boolean;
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
  const [testing, setTesting] = useState(false);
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
      {canTest && (
        <Button size="sm" variant="secondary" onClick={() => setTesting(true)}>
          <FlaskConical aria-hidden />
          {t("agents.tests.test")}
        </Button>
      )}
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
      {testing && <TestDialog agent={agent} onClose={() => setTesting(false)} />}
      {failing !== null && <PublishDialog agentId={agent.id} failing={failing} onOverride={(reason) => publishWith(reason)} onClose={() => setFailing(null)} />}
    </>
  );
}

/** One test run of the draft: a message in, a link to the run out. */
function TestDialog({ agent, onClose }: { agent: Agent; onClose(): void }) {
  const t = useT();
  const client = useApi();
  const [message, setMessage] = useState("");
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const [runId, setRunId] = useState<string | null>(null);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogTitle>{t("agents.tests.panel_title", { name: agent.name })}</DialogTitle>
        <DialogDescription>{t("agents.tests.panel_body")}</DialogDescription>
        <Form
          onSubmit={(e) => {
            e.preventDefault();
            setTried(true);
            if (message.trim() === "") return;
            setBusy(true);
            setError(null);
            void client
              .POST("/v1/agents/{agent_id}/test-runs", { params: { path: { agent_id: agent.id } }, body: { input: { message } } })
              .then(({ data, error: refused }) => (data ? setRunId(data.run_id) : setError(asErrorBody(refused))))
              .catch((thrown: unknown) => setError(asErrorBody(thrown)))
              .finally(() => setBusy(false));
          }}
        >
          <Field label={t("agents.tests.message")} error={tried && message.trim() === "" ? t("agents.tests.message_required") : undefined}>
            {(p) => <Textarea {...p} rows={3} value={message} onChange={(e) => setMessage(e.target.value)} />}
          </Field>
          {error && <ApiErrorMessage error={error} />}
          <Button type="submit" className="w-fit" disabled={busy}>
            <Play aria-hidden />
            {runId ? t("agents.tests.run_again") : t("agents.tests.run")}
          </Button>
        </Form>
        {runId && (
          <Link href={`/runs/${encodeURIComponent(runId)}`} className="w-fit font-medium text-accent underline underline-offset-4" data-testid="agent-test-run-link">
            {t("workflows.test_run.open")}
          </Link>
        )}
      </DialogContent>
    </Dialog>
  );
}
