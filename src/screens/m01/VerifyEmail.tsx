// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Confirm an email address from the link in the sign-up email (`confirmEmailVerification`).
 *
 * The token is **one-time**, so it is sent exactly once: `useRef` guards the effect because React
 * runs effects twice in development's StrictMode, and a second call would answer
 * `auth.token_invalid` and replace a success with a failure the person cannot act on.
 *
 * `workspace: null` means the person was invited and has no workspace of their own (the operation's
 * own note), so the two outcomes are worded differently.
 */
import { useEffect, useRef, useState } from "react";
import { useApi } from "../../api/react";
import type { ApiErrorBody } from "../../api/errors";
import { CircleCheck, LoaderCircle } from "lucide-react";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Banner } from "../../ds/patterns/Banner";
import { DrawIcon } from "../../ds/patterns/DrawIcon";
import { useT } from "../../i18n";
import { asErrorBody, SignedOutFrame, SignInLink, useLinkToken } from "./signed-out";

type Outcome = { kind: "own" } | { kind: "invited" } | { kind: "invite_refused" } | { kind: "refused"; error: ApiErrorBody };

export default function VerifyEmail() {
  const t = useT();
  const client = useApi();
  const token = useLinkToken("token");
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const sent = useRef(false);

  useEffect(() => {
    if (token === null || sent.current) return;
    sent.current = true;
    void (async () => {
      try {
        const { data, error } = await client.POST("/v1/auth/email-verification", { body: { token } });
        if (!data) throw error;
        setOutcome({ kind: data.invitation_error ? "invite_refused" : data.workspace ? "own" : "invited" });
      } catch (thrown) {
        setOutcome({ kind: "refused", error: asErrorBody(thrown) });
      }
    })();
  }, [client, token]);

  if (token === null) {
    return (
      <SignedOutFrame title={t("auth.verify.no_token")}>
        <p className="text-sm text-fg-muted">{t("auth.verify.no_token_body")}</p>
        <SignInLink />
      </SignedOutFrame>
    );
  }

  if (outcome?.kind === "refused") {
    return (
      <SignedOutFrame title={t("auth.verify.title")}>
        <ApiErrorMessage error={outcome.error} />
        <SignInLink />
      </SignedOutFrame>
    );
  }

  if (outcome) {
    return (
      <SignedOutFrame title={t("auth.verify.done_title")}>
        {/* Confirmed: the success look (the check draws once). The address is confirmed even when the
            invite was refused; that part is the warning beside it. */}
        <p role="status" data-testid="verify-done" className="inline-flex items-start gap-inline-xs text-sm text-fg">
          <DrawIcon icon={CircleCheck} className="mt-0.5 size-icon-sm shrink-0 text-success" />
          {outcome.kind === "invited" ? t("auth.verify.invited_body") : t("auth.verify.done_body")}
        </p>
        {outcome.kind === "invite_refused" && <Banner tone="warning" title={t("auth.verify.invite_refused_body")} data-testid="invite-refused" />}
        <SignInLink />
      </SignedOutFrame>
    );
  }

  return (
    <SignedOutFrame title={t("auth.verify.title")}>
      {/* The confirm call in flight: the activity spinner and its words, a polite status (F-009). */}
      <p role="status" aria-busy="true" data-testid="verify-working" className="inline-flex items-center gap-inline-xs text-sm font-medium text-activity">
        <LoaderCircle aria-hidden className="size-icon-sm shrink-0 fb-spin" />
        {t("auth.verify.working")}
      </p>
    </SignedOutFrame>
  );
}
