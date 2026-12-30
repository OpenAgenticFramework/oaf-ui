// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Step 4, "your AI": one provider, tested live, before the install is finished.
 *
 * **The step completes only when a test passes.** `createProvider` answers 201 even when the
 * provider refused the key — it stores the provider as `failing` and reports the refusal in `test`
 * — so a screen that treated 201 as success would record a step whose work is not done, and the
 * server would refuse it with `setup.step_incomplete` anyway. What is checked here is `test.ok`.
 *
 * **The key is write-only.** The field opens empty, is filled only by somebody typing, is sent in
 * the body of one call, and is never read back: M04 returns neither the key nor a handle to it.
 *
 * Ollama needs no key, which is why it is the one a clean install can finish this step with
 * offline. It is reached at an address the operator gives, and the egress allowlist is what decides
 * whether the server may reach it (M10) — not this screen.
 *
 * **Which is why `errors.provider.unreachable` names the allowlist.** That is the usual cause here
 * and the address is usually correct: the runner refuses an IPv6 destination unless an allowlist
 * entry names it (rulings RA2), and most hosted providers resolve to one, so an operator sent to
 * re-read a right host name retypes it and fails identically every time. The fix is an entry for
 * route kinds `key_test` and `provider`, and the message is the only place the person hitting the
 * error can be told so.
 *
 * **A retry replaces, it does not add.** A refused test leaves a stored `failing` provider. Trying
 * again deletes that one before creating the corrected one, so a run of wrong keys leaves one
 * provider behind and not one per attempt, and a name the service holds unique is free again for
 * the retry. **A provider that already passed is offered on arrival**: a reload between a passing
 * test and `completeSetupStep(4)` landing finds it, and one button records the step with it.
 *
 * **A refused step does not save the provider twice.** Recording the step can be refused after the
 * provider passed its test (a second factor that is no longer recent and a cancelled code prompt,
 * oaf-ui#265; the server briefly down). The passing provider is kept and offered as above, and a
 * second press of the form's button records the step with it instead of creating another copy.
 */
import { useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import { CircleCheck } from "lucide-react";
import { walkPages } from "../../api/paging";
import { useApi } from "../../api/react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { Button } from "../../ds/components/button";
import { Field, Form } from "../../ds/components/form";
import { Input } from "../../ds/components/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../ds/components/select";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Banner } from "../../ds/patterns/Banner";
import { useT } from "../../i18n";
import { needsBaseUrl, needsKey, OFFERED_KINDS, type Provider, type ProviderKind } from "../connections/ProviderForm";
import { useCompleteStep } from "./setup";

export default function ProviderStep() {
  const t = useT();
  const client = useApi();
  const completeStep = useCompleteStep();
  const [kind, setKind] = useState<ProviderKind>("ollama");
  const [name, setName] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  /** Which action `busy` belongs to: its own button says so, the other waits. */
  const [acting, setActing] = useState<"adopt" | "submit" | null>(null);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  /** A provider this screen stored whose test was refused: it exists, the step is not done, and a retry replaces it. */
  const [refused, setRefused] = useState<{ id: string; name: string } | null>(null);
  /** A provider this screen stored whose test passed while recording the step was refused: a retry records the step with it. */
  const [saved, setSaved] = useState<{ id: string; name: string } | null>(null);
  /** Providers already stored when the step was opened, for one that already passed its test. */
  const existing = useSuspenseQuery({
    queryKey: ["setup", "providers"],
    // Every page: one that passed may sit past a short or empty first page.
    queryFn: () =>
      walkPages(async (cursor) => {
        const { data, error: failed } = await client.GET("/v1/providers", { params: { query: { limit: 50, cursor } } });
        if (!data) throw failed;
        return data;
      }),
    // Read once per arrival: what the step does after that is answered by the calls it makes.
    staleTime: Infinity,
  }).data;
  const passing: Pick<Provider, "name"> | undefined = saved ?? existing.find((x) => x.status === "ok");

  const adoptPassing = async () => {
    setBusy(true);
    setActing("adopt");
    setError(null);
    try {
      await completeStep(4, "done");
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };

  const wantsKey = needsKey(kind);
  const wantsBaseUrl = needsBaseUrl(kind);
  const ready = name.trim() !== "" && (!wantsBaseUrl || baseUrl.trim() !== "") && (!wantsKey || key.trim() !== "");

  const submit = async () => {
    setBusy(true);
    setActing("submit");
    setError(null);
    try {
      if (saved !== null) {
        // Saved and tested already: only the step is left to record.
        await completeStep(4, "done");
        return;
      }
      if (refused !== null) {
        // The failing one this screen stored goes first. Already gone (somebody removed it) is the
        // outcome wanted; any other refusal stops here, before a second provider is created.
        const { response, error: notDeleted } = await client.DELETE("/v1/providers/{provider_id}", { params: { path: { provider_id: refused.id } } });
        if (!response.ok && response.status !== 404) throw notDeleted;
        setRefused(null);
      }
      const { data, error: notCreated } = await client.POST("/v1/providers", {
        body: {
          kind,
          name: name.trim(),
          ...(wantsBaseUrl ? { base_url: baseUrl.trim() } : {}),
          ...(wantsKey ? { key } : {}),
        },
      });
      if (!data) throw notCreated;
      if (!data.test.ok) {
        // Stored, and not working. Say which provider it was and why, and leave the step open.
        setRefused({ id: data.id, name: data.name });
        setError({ error: { code: data.test.error_code ?? "provider.unreachable", message: "", message_key: `errors.${data.test.error_code ?? "provider.unreachable"}`, details: {}, request_id: "" } });
        return;
      }
      setSaved({ id: data.id, name: data.name });
      await completeStep(4, "done");
    } catch (thrown) {
      // What was typed stays: a refusal should cost a correction, not a retype.
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <h2 className="text-lg font-semibold">{t("setup.provider.title")}</h2>
      <p className="text-sm text-fg-muted">{t("setup.provider.body")}</p>
      {error && <ApiErrorMessage error={error} />}
      {/* Saved, but its test did not pass: what to do next, in the warning tone (F-059's shape). */}
      {refused !== null && <Banner tone="warning" title={t("setup.provider.refused", { name: refused.name })} data-testid="provider-refused" />}
      {passing && (
        <div className="grid gap-2 rounded-md border border-border px-3 py-2">
          <p className="inline-flex items-start gap-inline-xs text-sm text-fg">
            <CircleCheck aria-hidden className="mt-0.5 size-icon-sm shrink-0 text-success" />
            {t("setup.provider.already_passing", { name: passing.name })}
          </p>
          <Button className="w-fit" busy={busy && acting === "adopt"} busyLabel={t("ds.busy.saving")} disabled={busy && acting !== "adopt"} onClick={() => void adoptPassing()}>
            {t("setup.provider.use_existing", { name: passing.name })}
          </Button>
        </div>
      )}
      <Form
        onSubmit={(e) => {
          e.preventDefault();
          if (ready && !busy) void submit();
        }}
      >
        <Field label={t("connections.provider_form.kind")}>
          {(p) => (
            <Select value={kind} onValueChange={(v) => setKind(v as ProviderKind)}>
              <SelectTrigger id={p.id} aria-describedby={p["aria-describedby"]}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {OFFERED_KINDS.map((k) => (
                  <SelectItem key={k} value={k}>
                    {t(`connections.provider_form.kind_${k}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
        <Field label={t("connections.provider_form.name")} description={t("connections.provider_form.name_hint")}>
          {(p) => <Input {...p} autoComplete="off" autoFocus value={name} onChange={(e) => setName(e.target.value)} />}
        </Field>
        {wantsBaseUrl && (
          <Field label={t("connections.provider_form.base_url")} description={t("setup.provider.base_url_hint")}>
            {(p) => <Input {...p} inputMode="url" autoComplete="off" value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} />}
          </Field>
        )}
        {wantsKey ? (
          <Field label={t("connections.provider_form.key")} description={t("connections.provider_form.key_hint")}>
            {(p) => (
              <Input {...p} type="password" autoComplete="off" spellCheck={false} value={key} onChange={(e) => setKey(e.target.value)} />
            )}
          </Field>
        ) : (
          <p className="text-sm text-fg-muted">{t("connections.provider_form.key_not_needed")}</p>
        )}
        <Button type="submit" busy={busy && acting === "submit"} busyLabel={t("ds.busy.testing")} disabled={(busy && acting !== "submit") || !ready}>
          {t("setup.provider.submit")}
        </Button>
      </Form>
    </>
  );
}
