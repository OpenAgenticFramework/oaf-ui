// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The build is paused for a connection** (design 7.3, M15 rule 5): the assistant asked for one
 * through a `form` pending action (`connections.request_setup`), and the person sets it up here, with
 * the connections screen's own `ConnectionSetup` (oaf-ui#13). Connecting an account is never a call
 * the assistant makes.
 *
 * **Setting it up is the answer** (OpenAgenticFramework#667): once the account is connected the form
 * is approved from here and the assistant goes on, with no second card. A person who already has the
 * connection says so, and **Not now** rejects it. The service approves a connection form only when
 * the connection exists; its refusal is shown as "not connected yet", and nothing is lost.
 */
import { useQueryClient } from "@tanstack/react-query";
import { Plug } from "lucide-react";
import { Suspense, useState } from "react";
import { asErrorBody, isApiErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import { Button } from "../../ds/components/button";
import { Banner } from "../../ds/patterns/Banner";
import { Loading } from "../../ds/patterns/Loading";
import { Markdown } from "../../ds/patterns/Markdown";
import { StatusBadge } from "../../ds/patterns/StatusBadge";
import { AnswerError } from "../shared/AnswerError";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/connectionForm.json";
import { ConnectionSetup } from "../m05/ConnectionSetup";
import { connectionKindOf } from "../m09/connectionForm";
import { PENDING_KEY, type PendingAction } from "../m09/PendingActions";

addCatalogue(words);

export default function InlineConnectionSetup({ action, onAnswered, level }: { action: PendingAction; onAnswered?(): void; level: 2 | 3 }) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const kind = connectionKindOf(action)!;
  /** The card title: an h2 straight under a builder panel's h1, an h3 under a page section's h2. */
  const Title = level === 2 ? "h2" : "h3";
  /** The answer being sent, if any: its button is busy, the other says why it waits. */
  const [busy, setBusy] = useState<"approve" | "reject" | false>(false);
  const [notConnected, setNotConnected] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);

  const answer = async (decision: "approve" | "reject") => {
    setBusy(decision);
    setNotConnected(false);
    setError(null);
    try {
      const options = { params: { path: { action_id: action.id } }, body: { comment: null } };
      const { data, error: refused } =
        decision === "approve"
          ? await client.POST("/v1/pending-actions/{action_id}/approve", options)
          : await client.POST("/v1/pending-actions/{action_id}/reject", options);
      if (!data) throw refused;
      void queryClient.invalidateQueries({ queryKey: PENDING_KEY });
      // The run it held moves on: any run on screen is out of date.
      void queryClient.invalidateQueries({ queryKey: ["runs"] });
      onAnswered?.();
    } catch (thrown) {
      const body = asErrorBody(thrown);
      if (isApiErrorBody(thrown) && body.error.code === "pending_action.form_invalid") setNotConnected(true);
      else setError(body);
      // Answered elsewhere meanwhile: what is on screen catches up.
      void queryClient.invalidateQueries({ queryKey: PENDING_KEY });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby={`connection-${action.id}`} data-testid="inline-connection-setup" data-action={action.id} tabIndex={-1} className="grid gap-3 rounded-md border border-border-strong bg-surface p-3">
      <Title id={`connection-${action.id}`} className="inline-flex items-center gap-2 text-sm font-semibold text-fg">
        <Plug aria-hidden className="size-4" />
        {t("connection_form.title")}
      </Title>
      {/* The wait in the Needs you look, as on the approval card: the solid pill, never a coloured edge. */}
      <p data-testid="connection-waiting" className="inline-flex flex-wrap items-center gap-inline-sm text-xs text-fg-muted">
        <StatusBadge state="waiting_for_person" label={t("ds.needs_you")} />
      </p>
      <p className="text-sm text-fg-muted">{t("connection_form.body")}</p>
      {action.description && <Markdown source={action.description} compact headingFrom={4} testId="connection-description" />}
      <Suspense fallback={<Loading />}>
        <ConnectionSetup kind={kind} headingLevel={3} takeFocus={false} onDone={() => void answer("approve")} />
      </Suspense>
      {notConnected && (
        // Not a failure: nothing is lost, the account is just not there yet (a warning, F-041).
        <Banner tone="warning" urgent data-testid="connection-not-connected">
          <p>{t("connection_form.not_connected")}</p>
        </Banner>
      )}
      {error && <AnswerError error={error} />}
      <div className="flex flex-wrap gap-2">
        <Button
          variant="ghost"
          size="sm"
          busy={busy === "approve"}
          busyLabel={t("ds.busy.checking")}
          // The other answer is plainly disabled while one is sent: a reason line would swap the button's
          // wrapper and remount it, taking the focus from the refusal that just took it.
          disabled={busy === "reject"}
          onClick={() => void answer("approve")}
        >
          {t("connection_form.already")}
        </Button>
        <Button variant="ghost" size="sm" busy={busy === "reject"} disabled={busy === "approve"} onClick={() => void answer("reject")}>
          {t("connection_form.not_now")}
        </Button>
      </div>
    </section>
  );
}
