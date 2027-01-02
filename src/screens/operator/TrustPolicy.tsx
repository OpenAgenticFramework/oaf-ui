// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Operator console → Trust policy (Phase 3 Task 2g; M05 section 3, ruling R15): the trust roots an
 * extension's signature is checked against, on install and on every box start.
 *
 * Until the operator changes it, the policy is this installation's own root and the platform
 * publisher's (phase 3 default). Pinning another root takes its fingerprint, which is obtained out
 * of band, from the publisher, and shown here in full so it can be compared character by character.
 *
 * Approved publishers and revoking a publisher key are in the contract but not yet served by
 * oaf-api (`listApprovedPublishers`, `approvePublisher`, `revokePublisherApproval`,
 * `revokePublisherKey`), so they are not on this screen yet.
 */
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Building2, CircleCheck, Pin, PinOff, ShieldCheck } from "lucide-react";
import { Suspense, useState } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import { Button } from "../../ds/components/button";
import { Field, Form } from "../../ds/components/form";
import { Input } from "../../ds/components/input";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "../../ds/components/table";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Badge } from "../../ds/patterns/Badge";
import { ReadErrorBoundary } from "../../ds/patterns/ErrorBoundary";
import { RouteFallback } from "../../ds/patterns/Loading";
import { DrawIcon } from "../../ds/patterns/DrawIcon";
import { OperatorFrame } from "./OperatorFrame";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import connectionsScreenWords from "../../i18n/lazy/connectionsScreen.json";
import operatorScreenWords from "../../i18n/lazy/operatorScreen.json";
import { PAGE, readAll, TRUST_ROOTS_KEY, type TrustRoot } from "../m05/data";

addCatalogue(connectionsScreenWords);
addCatalogue(operatorScreenWords);

export default function TrustPolicy() {
  const t = useT();
  // The heading first, outside the read: an operator read may first ask for a recent second factor,
  // and the page is still this page while that question is open.
  return (
    <OperatorFrame current="trust">
      <p className="text-sm text-fg-muted">{t("operator.trust.body")}</p>
      <ReadErrorBoundary inPage>
        <Suspense fallback={<RouteFallback />}>
          <Roots />
        </Suspense>
      </ReadErrorBoundary>
    </OperatorFrame>
  );
}

function Roots() {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const roots = useSuspenseQuery({
    queryKey: TRUST_ROOTS_KEY,
    queryFn: () => readAll((cursor) => client.GET("/v1/operator/trust-roots", { params: { query: { limit: PAGE, cursor } } })),
  }).data;
  const [name, setName] = useState("");
  const [fingerprint, setFingerprint] = useState("");
  // What is being sent: "pin", or the fingerprint of the root being unpinned (its button is the busy one).
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState<ApiErrorBody | null>(null);

  const run = async (what: string, work: () => Promise<string>) => {
    setBusy(what);
    setError(null);
    setNotice("");
    try {
      const done = await work();
      await queryClient.invalidateQueries({ queryKey: TRUST_ROOTS_KEY });
      setNotice(done);
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(null);
    }
  };

  const pin = () =>
    run("pin", async () => {
      const { data, error: refused } = await client.POST("/v1/operator/trust-roots", { body: { name: name.trim(), fingerprint: fingerprint.trim() } });
      if (!data) throw refused;
      setName("");
      setFingerprint("");
      return t("operator.trust.pinned", { name: data.name });
    });

  const unpin = (root: TrustRoot) =>
    run(root.fingerprint, async () => {
      const { response, error: refused } = await client.DELETE("/v1/operator/trust-roots/{fingerprint}", { params: { path: { fingerprint: root.fingerprint } } });
      if (!response.ok) throw refused;
      return t("operator.trust.unpinned", { name: root.name });
    });

  return (
    <>
      <p role="status" className="inline-flex items-center gap-inline-xs text-sm text-success empty:hidden">
        {notice && (
          <>
            <DrawIcon icon={CircleCheck} className="size-icon-sm shrink-0" />
            {notice}
          </>
        )}
      </p>
      {error && <ApiErrorMessage error={error} />}
      <h2 className="text-base font-semibold text-fg">{t("operator.trust.roots")}</h2>
      <Table stack>
        <TableCaption>{t("operator.trust.caption")}</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead>{t("operator.trust.name")}</TableHead>
            <TableHead>{t("operator.trust.fingerprint")}</TableHead>
            <TableHead>{t("operator.trust.pinned_at")}</TableHead>
            <TableHead className="sr-only">{t("connections.services.column_actions")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {roots.map((root) => (
            <TableRow key={root.fingerprint}>
              <TableCell slot="title">
                <span className="grid gap-1">
                  <span className="font-medium">{root.name}</span>
                  {root.own && (
                    <Badge tone="ok" icon={ShieldCheck}>
                      {t("operator.trust.own")}
                    </Badge>
                  )}
                  {root.platform && (
                    <Badge tone="ok" icon={Building2}>
                      {t("operator.trust.platform")}
                    </Badge>
                  )}
                </span>
              </TableCell>
              <TableCell label={t("operator.trust.fingerprint")} className="font-mono text-xs break-all">{root.fingerprint}</TableCell>
              <TableCell label={t("operator.trust.pinned_at")}>{root.pinned_at ? <time dateTime={root.pinned_at}>{root.pinned_at.slice(0, 10)}</time> : <span className="text-fg-muted">{t("operator.trust.default")}</span>}</TableCell>
              <TableCell slot="actions" className="text-right">
                {!root.own && !root.platform && (
                  <Button size="sm" variant="ghost" busy={busy === root.fingerprint} busyLabel={t("ds.busy.deleting")} disabled={busy !== null && busy !== root.fingerprint} onClick={() => void unpin(root)}>
                    <PinOff aria-hidden />
                    {t("operator.trust.unpin", { name: root.name })}
                  </Button>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <h2 className="text-base font-semibold text-fg">{t("operator.trust.pin_title")}</h2>
      <Form
        className="max-w-lg"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim() && fingerprint.trim() && busy === null) void pin();
        }}
      >
        <Field label={t("operator.trust.name")}>{(p) => <Input {...p} value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />}</Field>
        <Field label={t("operator.trust.fingerprint")} description={t("operator.trust.fingerprint_hint")}>
          {(p) => <Input {...p} value={fingerprint} onChange={(e) => setFingerprint(e.target.value)} autoComplete="off" spellCheck={false} className="font-mono" />}
        </Field>
        <div>
          <Button type="submit" busy={busy === "pin"} busyLabel={t("ds.busy.saving")} disabled={(busy !== null && busy !== "pin") || !name.trim() || !fingerprint.trim()}>
            <Pin aria-hidden />
            {t("operator.trust.pin")}
          </Button>
        </div>
      </Form>
    </>
  );
}
