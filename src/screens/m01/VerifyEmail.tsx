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
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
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
        <p className="text-sm text-fg-muted">
          {outcome.kind === "invite_refused"
            ? t("auth.verify.invite_refused_body")
            : outcome.kind === "invited"
              ? t("auth.verify.invited_body")
              : t("auth.verify.done_body")}
        </p>
        <SignInLink />
      </SignedOutFrame>
    );
  }

  return (
    <SignedOutFrame title={t("auth.verify.title")}>
      <p className="text-sm text-fg-muted">{t("auth.verify.working")}</p>
    </SignedOutFrame>
  );
}
