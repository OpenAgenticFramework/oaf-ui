// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Operator console → Telemetry** (M13 `Telemetry`, P2-10c): where every service exports
 * OpenTelemetry — whether it does, the endpoint, and the protocol.
 *
 * **There is no header, token or secret field, by design** (M13 section 1; README C33). The request
 * is exactly `{enabled, endpoint, protocol}`. A backend that needs an authentication header is
 * reached through an OpenTelemetry Collector the operator runs, and the screen says so.
 *
 * **The endpoint is the other place a credential could ride**, so the field says not to put one in
 * the address, and an address carrying a user, a password, a query or a fragment is stopped here,
 * **before it is sent**: the service refuses it too (`telemetry.settings_invalid`, and its table's
 * `CHECK`), but a credential that never leaves the browser is one no request log can hold. Every
 * other rule — that "on" names both an endpoint and a protocol, the URL's shape — is the service's
 * to answer, and its refusal is shown by its key.
 *
 * A change is read by each service at its next start, and the screen says that too, so a saved
 * setting with nothing exported yet is not mistaken for a broken one.
 */
import { CircleCheck } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import type { components } from "../../api/schema";
import { Button } from "../../ds/components/button";
import { Field, Form } from "../../ds/components/form";
import { Input } from "../../ds/components/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../ds/components/select";
import { ApiErrorBanner, ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Loading } from "../../ds/patterns/Loading";
import { DrawIcon } from "../../ds/patterns/DrawIcon";
import { OperatorFrame } from "./OperatorFrame";
import { useT } from "../../i18n";

addCatalogue(operatorScreenWords);
import { addCatalogue } from "../../i18n/lazy";
import operatorScreenWords from "../../i18n/lazy/operatorScreen.json";

export type TelemetrySettings = components["schemas"]["TelemetrySettings"];
type Protocol = NonNullable<TelemetrySettings["protocol"]>;

export const TELEMETRY_KEY = ["operator", "telemetry"] as const;
const PROTOCOLS: Protocol[] = ["grpc", "http/protobuf"];
/** The select's value for "no protocol chosen": Radix reserves the empty string. */
const NONE = "none";

/**
 * Whether `endpoint` carries one of the URL parts a credential is put in: a user or password, a
 * query or a fragment. Text that does not parse as a URL at all is left for the service to refuse —
 * this check is about secrets, not about shape.
 */
export function carriesCredential(endpoint: string): boolean {
  if (/[@?#]/.test(endpoint)) return true;
  try {
    const url = new URL(endpoint);
    return url.username !== "" || url.password !== "" || url.search !== "" || url.hash !== "";
  } catch {
    return false;
  }
}

export default function Telemetry() {
  const client = useApi();
  const query = useQuery({
    queryKey: TELEMETRY_KEY,
    queryFn: async (): Promise<TelemetrySettings> => {
      const { data, error } = await client.GET("/v1/operator/telemetry");
      if (!data) throw error;
      return data;
    },
  });
  return (
    <OperatorFrame current="telemetry">
      {query.isPending ? (
        <Loading />
      ) : query.isError ? (
        <ApiErrorBanner error={asErrorBody(query.error)} onRetry={() => void query.refetch()} />
      ) : (
        <TelemetryForm stored={query.data} />
      )}
    </OperatorFrame>
  );
}

function TelemetryForm({ stored }: { stored: TelemetrySettings }) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const [enabled, setEnabled] = useState(stored.enabled);
  const [endpoint, setEndpoint] = useState(stored.endpoint ?? "");
  const [protocol, setProtocol] = useState<Protocol | typeof NONE>(stored.protocol ?? NONE);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const [saved, setSaved] = useState(false);

  const credential = carriesCredential(endpoint.trim());

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || credential) return;
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      const body: TelemetrySettings = {
        enabled,
        endpoint: endpoint.trim() === "" ? null : endpoint.trim(),
        protocol: protocol === NONE ? null : protocol,
      };
      const { data, error: refused } = await client.PUT("/v1/operator/telemetry", { body });
      if (!data) throw refused;
      queryClient.setQueryData(TELEMETRY_KEY, data);
      setSaved(true);
    } catch (thrown) {
      // What was typed stays, so a refusal costs a correction rather than a re-entry.
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="grid gap-4 rounded-lg border border-border bg-surface p-4" aria-labelledby="telemetry-export">
      <h2 id="telemetry-export" className="text-base font-semibold">
        {t("operator.telemetry.export_title")}
      </h2>
      <p className="text-sm text-fg-muted">{t("operator.telemetry.intro")}</p>
      <p className="text-sm text-fg-muted">{t("operator.telemetry.collector_note")}</p>
      <Form onSubmit={(e) => void save(e)}>
        <label className="flex items-center gap-2 text-sm font-medium text-fg">
          <input
            type="checkbox"
            className="size-4 accent-accent"
            checked={enabled}
            onChange={(e) => {
              setEnabled(e.target.checked);
              setSaved(false);
            }}
          />
          {t("operator.telemetry.enabled")}
        </label>
        <Field
          label={t("operator.telemetry.endpoint")}
          description={t("operator.telemetry.endpoint_help")}
          error={credential ? t("operator.telemetry.endpoint_credential") : undefined}
        >
          {(p) => (
            <Input
              {...p}
              type="url"
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              placeholder={t("operator.telemetry.endpoint_placeholder")}
              value={endpoint}
              onChange={(e) => {
                setEndpoint(e.target.value);
                setSaved(false);
              }}
            />
          )}
        </Field>
        <div className="grid gap-stack-sm">
          <span id="telemetry-protocol" className="text-sm font-medium text-fg">
            {t("operator.telemetry.protocol")}
          </span>
          <Select
            value={protocol}
            onValueChange={(v) => {
              setProtocol(v as Protocol | typeof NONE);
              setSaved(false);
            }}
          >
            <SelectTrigger aria-labelledby="telemetry-protocol" className="w-full sm:w-64">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>{t("operator.telemetry.protocol_none")}</SelectItem>
              {PROTOCOLS.map((p) => (
                <SelectItem key={p} value={p}>
                  {t(`operator.telemetry.protocol_${p === "grpc" ? "grpc" : "http"}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {error && <ApiErrorMessage error={error} />}
        <p role="status" className="inline-flex items-center gap-inline-xs text-sm text-success empty:hidden">
          {saved && (
            <>
              <DrawIcon icon={CircleCheck} className="size-icon-sm shrink-0" />
              {t("operator.telemetry.saved")}
            </>
          )}
        </p>
        <Button type="submit" className="w-fit" busy={busy} busyLabel={t("ds.busy.saving")} disabledReason={credential ? t("ds.disabled.fix_errors") : undefined}>
          {t("operator.telemetry.save")}
        </Button>
      </Form>
    </section>
  );
}
