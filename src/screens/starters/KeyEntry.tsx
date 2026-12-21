// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **A person's own key for one outside service** (oaf-ui#78), pasted in a template's form. The template
 * says everything else the connection needs, so this makes it, lists its requests and tests it. One the
 * service refuses is removed again, so it is not offered as if it worked.
 *
 * It stands inside the template's form, so it is not a form: Enter saves the key and not the template.
 */
import { useQueryClient } from "@tanstack/react-query";
import { ExternalLink } from "lucide-react";
import { useId, useState } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import { Button } from "../../ds/components/button";
import type { FieldControlProps } from "../../ds/components/form";
import { Input } from "../../ds/components/input";
import { useT } from "../../i18n";
import { ConnectionError } from "../m05/ConnectionError";
import { CONNECTIONS_KEY, httpsUrl } from "../m05/data";
import type { StarterField } from "./starters";

export type KeyConnection = NonNullable<StarterField["key_connection"]>;

export interface KeyEntryProps {
  control: FieldControlProps;
  service: KeyConnection;
  /** The list of connections may be read again before the new one is tested: keep this shown. */
  onSaving(): void;
  onSaved(connectionId: string): void;
  onCancel?(): void;
}

export function KeyEntry({ control, service, onSaving, onSaved, onCancel }: KeyEntryProps) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const hint = useId();
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const address = httpsUrl(service.key_url);

  const save = async () => {
    if (busy || key.trim() === "") return;
    onSaving();
    setBusy(true);
    setError(null);
    let made: string | null = null;
    try {
      const { data, error: refused } = await client.POST("/v1/connections", {
        body: { name: service.service, kind: service.kind, secret: { api_key: key.trim() }, settings: service.base_url ? { base_url: service.base_url, header_name: service.header_name } : {} },
      });
      if (!data) throw refused;
      made = data.id;
      const path = { connection_id: made };
      // A kind made for one service has its own address and requests; there is nothing to say about them.
      if (service.limits.length > 0) {
        const limited = await client.PATCH("/v1/connections/{connection_id}", { params: { path }, body: { limits: service.limits } });
        if (!limited.data) throw limited.error;
      }
      const tested = await client.POST("/v1/connections/{connection_id}/test", { params: { path } });
      if (!tested.data) throw tested.error;
      await queryClient.invalidateQueries({ queryKey: CONNECTIONS_KEY });
      onSaved(made);
    } catch (thrown) {
      setError(asErrorBody(thrown));
      if (made) await client.DELETE("/v1/connections/{connection_id}", { params: { path: { connection_id: made } } }).catch(() => undefined);
      void queryClient.invalidateQueries({ queryKey: CONNECTIONS_KEY });
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-2">
      {address && (
        <a className="inline-flex w-fit items-center gap-1 text-sm text-accent underline underline-offset-4" href={address} target="_blank" rel="noopener noreferrer">
          <ExternalLink aria-hidden className="size-4" />
          {t("starters.get_key", { service: service.service })}
        </a>
      )}
      <div className="flex flex-wrap gap-2">
        <Input
          {...control}
          aria-describedby={[control["aria-describedby"], hint].filter(Boolean).join(" ")}
          className="min-w-0 flex-1"
          type="password"
          autoComplete="off"
          spellCheck={false}
          maxLength={1000}
          value={key}
          onChange={(e) => setKey(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            void save();
          }}
        />
        <Button
          variant="secondary"
          busy={busy}
          busyLabel={t("ds.busy.saving")}
          disabledReason={key.trim() === "" ? t("starters.paste_key_first") : undefined}
          onClick={() => void save()}
        >
          {t("starters.save_key")}
        </Button>
        {onCancel && (
          <Button variant="secondary" disabledReason={busy ? t("ds.disabled.busy") : undefined} onClick={onCancel}>
            {t("ds.cancel")}
          </Button>
        )}
      </div>
      <p id={hint} className="text-sm text-fg-muted">
        {t("starters.key_hint")}
      </p>
      {error && <ConnectionError error={error} />}
    </div>
  );
}
