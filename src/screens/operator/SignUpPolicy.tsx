// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Operator console → Sign-up** (oaf-ui#28; M01 `getSignUpPolicy`, `updateSignUpPolicy`): whether
 * anyone may create an account, or only people with an invite, and which email domains may.
 *
 * The domains are bare and lowercase (`example.com`, no `*.`), and an open server with no domains
 * lets every address in, as the service rules it. Anything the service refuses is shown as it words
 * it; the page does not second-guess a domain beyond trimming and lowercasing what was typed.
 *
 * Below it, **who can create workspaces** once signed in (`getWorkspaceCreation`,
 * `updateWorkspaceCreation`): anyone, or only the operator. Saved on its own.
 */
import { CircleCheck } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import type { components } from "../../api/schema";
import { Button } from "../../ds/components/button";
import { Field, Form, Label } from "../../ds/components/form";
import { ApiErrorBanner, ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Loading } from "../../ds/patterns/Loading";
import { DrawIcon } from "../../ds/patterns/DrawIcon";
import { OperatorFrame } from "./OperatorFrame";
import { SignInProviders } from "./SignInProviders";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/workspaces.json";
import operatorScreenWords from "../../i18n/lazy/operatorScreen.json";

addCatalogue(words);
addCatalogue(operatorScreenWords);

type Mode = components["schemas"]["SignUpPolicy"]["signup_mode"];
const POLICY_KEY = ["operator", "sign-up-policy"] as const;
type CreationMode = components["schemas"]["WorkspaceCreation"]["mode"];
const CREATION_KEY = ["operator", "workspace-creation"] as const;

/** One domain a line or comma-separated, as typed; blanks dropped. */
export function parseDomains(text: string): string[] {
  return [
    ...new Set(
      text
        .split(/[\s,]+/)
        .map((d) => d.trim().toLowerCase())
        .filter(Boolean),
    ),
  ];
}

export default function SignUpPolicy() {
  const t = useT();
  const client = useApi();
  const policy = useQuery({
    queryKey: POLICY_KEY,
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/operator/sign-up-policy");
      if (!data) throw error;
      return data;
    },
    // The form copies what it is shown once, so it waits for a fresh read and is not refreshed under
    // the operator's edits: saving a cached copy could undo a change another operator made.
    refetchOnWindowFocus: false,
  });
  return (
    <OperatorFrame current="sign_up">
      <p className="text-sm text-fg-muted">{t("operator.sign_up.intro")}</p>
      {policy.isError && <ApiErrorBanner error={asErrorBody(policy.error)} onRetry={() => void policy.refetch()} />}
      {!policy.isError && !(policy.data && policy.isFetchedAfterMount) && <Loading />}
      {policy.data && policy.isFetchedAfterMount && !policy.isError && <PolicyForm initial={policy.data} />}
      <WorkspaceCreation />
      <SignInProviders />
    </OperatorFrame>
  );
}

/** Starts from what the server holds; mounted only once that is known. */
function PolicyForm({ initial }: { initial: components["schemas"]["SignUpPolicy"] }) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<Mode>(initial.signup_mode);
  const [domains, setDomains] = useState(initial.signup_email_domains.join("\n"));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const [saved, setSaved] = useState(false);

  const save = async () => {
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      const { data, error: refused } = await client.PUT("/v1/operator/sign-up-policy", {
        body: { signup_mode: mode, signup_email_domains: parseDomains(domains) },
      });
      if (!data) throw refused;
      queryClient.setQueryData(POLICY_KEY, data);
      setSaved(true);
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="grid gap-3 rounded-lg border border-border bg-surface p-4" aria-labelledby="sign-up-policy">
      <h2 id="sign-up-policy" className="text-base font-semibold">
        {t("operator.sign_up.who_title")}
      </h2>
      {error && <ApiErrorMessage error={error} />}
      <Form
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy) void save();
        }}
      >
        <fieldset className="grid gap-2" disabled={busy}>
          <legend className="sr-only">{t("operator.sign_up.who_title")}</legend>
          {(["invite_only", "open"] as const).map((m) => (
            <div key={m} className="flex items-start gap-2">
              <input
                type="radio"
                id={`sign-up-mode-${m}`}
                name="sign-up-mode"
                className="mt-1"
                checked={mode === m}
                onChange={() => {
                  setMode(m);
                  setSaved(false);
                }}
              />
              <div className="grid gap-stack-xs">
                <Label htmlFor={`sign-up-mode-${m}`}>{t(`operator.sign_up.mode_${m}`)}</Label>
                <p className="text-sm text-fg-muted">{t(`operator.sign_up.mode_${m}_body`)}</p>
              </div>
            </div>
          ))}
        </fieldset>
        <Field label={t("operator.sign_up.domains")} description={t("operator.sign_up.domains_hint")}>
          {(p) => (
            <textarea
              {...p}
              rows={3}
              disabled={busy}
              spellCheck={false}
              className="w-full rounded-md border border-border bg-surface px-3 py-2 font-mono text-sm text-fg sm:w-96"
              value={domains}
              onChange={(e) => {
                setDomains(e.target.value);
                setSaved(false);
              }}
            />
          )}
        </Field>
        {saved && (
          <p role="status" className="inline-flex items-center gap-inline-xs text-sm text-success">
            <DrawIcon icon={CircleCheck} className="size-icon-sm shrink-0" />
            {t("operator.sign_up.saved")}
          </p>
        )}
        <Button type="submit" className="w-fit" busy={busy} busyLabel={t("ds.busy.saving")}>
          {t("operator.sign_up.save")}
        </Button>
      </Form>
    </section>
  );
}

/** Who may create a workspace once signed in. Read fresh, as the sign-up policy is. */
function WorkspaceCreation() {
  const client = useApi();
  const creation = useQuery({
    queryKey: CREATION_KEY,
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/operator/workspace-creation");
      if (!data) throw error;
      return data;
    },
    refetchOnWindowFocus: false,
  });
  if (creation.isError) return <ApiErrorMessage error={asErrorBody(creation.error)} />;
  if (!(creation.data && creation.isFetchedAfterMount)) return null;
  return <CreationForm initial={creation.data.mode} />;
}

function CreationForm({ initial }: { initial: CreationMode }) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<CreationMode>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const [saved, setSaved] = useState(false);

  const save = async () => {
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      const { data, error: refused } = await client.PUT("/v1/operator/workspace-creation", { body: { mode } });
      if (!data) throw refused;
      queryClient.setQueryData(CREATION_KEY, data);
      setSaved(true);
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="grid gap-3 rounded-lg border border-border bg-surface p-4" aria-labelledby="workspace-creation">
      <h2 id="workspace-creation" className="text-base font-semibold">
        {t("workspaces.policy.title")}
      </h2>
      <p className="text-sm text-fg-muted">{t("workspaces.policy.intro")}</p>
      {error && <ApiErrorMessage error={error} />}
      <Form
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy) void save();
        }}
      >
        <fieldset className="grid gap-2" disabled={busy}>
          <legend className="sr-only">{t("workspaces.policy.title")}</legend>
          {(["anyone", "operator"] as const).map((m) => (
            <div key={m} className="flex items-center gap-2">
              <input
                type="radio"
                id={`workspace-creation-${m}`}
                name="workspace-creation"
                checked={mode === m}
                onChange={() => {
                  setMode(m);
                  setSaved(false);
                }}
              />
              <Label htmlFor={`workspace-creation-${m}`}>{t(`workspaces.policy.${m}`)}</Label>
            </div>
          ))}
        </fieldset>
        {saved && (
          <p role="status" className="inline-flex items-center gap-inline-xs text-sm text-success">
            <DrawIcon icon={CircleCheck} className="size-icon-sm shrink-0" />
            {t("workspaces.policy.saved")}
          </p>
        )}
        <Button type="submit" className="w-fit" busy={busy} busyLabel={t("ds.busy.saving")}>
          {t("workspaces.policy.save")}
        </Button>
      </Form>
    </section>
  );
}
