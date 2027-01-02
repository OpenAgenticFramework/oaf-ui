// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The onboarding wizard's **Skip** (M15 rule 3; design 7.2): it records `skipped` on the person's
 * profile and goes straight to the Agents screen, which is empty in a new workspace and offers a new
 * agent from there.
 *
 * A link, because it goes somewhere: it has the Agents address, so it can be opened and read as
 * one. The profile is written first; if that write is refused the person stays here with the
 * refusal, because a skip that went to Agents without being recorded would bring the wizard back on
 * the next visit to Home.
 */
import { useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import assistantScreenWords from "../../i18n/lazy/assistantScreen.json";
import { navigate } from "../../shell/router";
import { PROFILE_KEY } from "./assistant";

addCatalogue(assistantScreenWords);

export const SKIP_TO = "/agents";

export default function SkipLink() {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const hint = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);

  const skip = async () => {
    setBusy(true);
    setError(null);
    try {
      // `question_asked: false` is the field's default, spelled out because the generated type
      // requires it: a person skipping counts no question.
      const { data, error: refused } = await client.PUT("/v1/assistant/profile", { body: { skipped: true, question_asked: false } });
      if (!data) throw refused;
      queryClient.setQueryData(PROFILE_KEY, data);
      navigate(SKIP_TO);
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-1">
      {error && <ApiErrorMessage error={error} />}
      <a
        href={SKIP_TO}
        aria-describedby={hint}
        aria-disabled={busy || undefined}
        onClick={(e) => {
          e.preventDefault();
          if (!busy) void skip();
        }}
        className="w-fit text-sm text-accent underline underline-offset-4"
      >
        {t("assistant.skip.link")}
      </a>
      <p id={hint} className="text-xs text-fg-muted">
        {t("assistant.skip.hint")}
      </p>
    </div>
  );
}
