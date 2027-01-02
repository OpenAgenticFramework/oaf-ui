// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Operator console → Email → **Inbound email** (oaf-ui#61, `getInboundEmailSettings`, `updateInboundEmailSettings`):
 * the mail domain that turns inbound email on, forwarded by oaf-api to `oaf-triggers` (M11 section 6.9).
 *
 * Inbound email is off until the domain is set, and `mail_domain: null` turns it off again. Each inbound-email
 * trigger then gets an address `<20 characters>@in.<mail domain>`; the domain is always the operator's own and the
 * operator arranges for mail to reach this server (M11 contract). The form shows the address shape under the field so
 * a domain typed with `in.` in front is caught by eye.
 *
 * **Turning it off asks in place** (Cancel / Turn off, no dialog): it is undone by turning it on again, but mail sent
 * to trigger addresses meanwhile is refused. **When the service that answers this is not running** (the gateway's
 * `platform.unavailable`), the group says so instead of a form that would fail.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Circle, CircleCheck } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import type { components } from "../../api/schema";
import { Button } from "../../ds/components/button";
import { Field, Form } from "../../ds/components/form";
import { Input } from "../../ds/components/input";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Badge } from "../../ds/patterns/Badge";
import { Banner } from "../../ds/patterns/Banner";
import { DrawIcon } from "../../ds/patterns/DrawIcon";
import { Loading } from "../../ds/patterns/Loading";
import { useT } from "../../i18n";

type Settings = components["schemas"]["InboundEmailSettings"];
type Done = "" | "on" | "saved" | "off";
export const INBOUND_EMAIL_KEY = ["operator", "inbound-email"] as const;

/** What the service stores for what was typed: trimmed, no trailing dot, lower case (oaf-triggers does the same). */
export function normalDomain(typed: string): string {
  return typed.trim().replace(/\.$/, "").toLowerCase();
}

/**
 * What to fix first in a normalised domain, or `null`: a DNS name with two labels or more, the last one two characters
 * or longer, 4 to 240 characters in all (the service's rule). The service has the last word.
 */
export function domainProblem(value: string): "blank" | "scheme" | "invalid" | null {
  if (value === "") return "blank";
  if (/^[a-z]+:\/\//i.test(value) || value.includes("@") || value.includes("/")) return "scheme";
  if (value.length < 4 || value.length > 240 || !/^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/.test(value)) return "invalid";
  return null;
}

export function InboundEmail() {
  const t = useT();
  const client = useApi();
  const query = useQuery({
    queryKey: INBOUND_EMAIL_KEY,
    queryFn: async (): Promise<Settings> => {
      const { data, error } = await client.GET("/v1/operator/inbound-email");
      if (!data) throw error;
      return data;
    },
    refetchOnWindowFocus: false,
    retry: false,
  });
  /** What the last save did, kept here because the form starts again (new key) from the server's answer. */
  const [done, setDone] = useState<Done>("");
  // The result line lives here, outside the keyed form, so it is the same live region before and after a save, and
  // the keyboard lands on it when the form starts again (review P1-1).
  const status = useRef<HTMLParagraphElement>(null);
  const focusStatus = useRef(false);
  useEffect(() => {
    if (!done || !focusStatus.current) return;
    focusStatus.current = false;
    status.current?.focus();
  }, [done, query.data]);
  const unavailable = query.isError && asErrorBody(query.error).error.code === "platform.unavailable";
  const on = !!query.data?.mail_domain;
  return (
    <section aria-labelledby="inbound-email" className="grid min-w-0 gap-4 rounded-lg border border-border bg-surface p-4 [overflow-wrap:anywhere]">
      <div className="grid gap-stack-xs">
        <div className="flex flex-wrap items-center justify-between gap-inline-sm">
          <h2 id="inbound-email" className="text-base font-semibold">
            {t("email_delivery.inbound.title")}
          </h2>
          {query.data && (
            <Badge tone={on ? "ok" : "neutral"} icon={on ? CircleCheck : Circle}>
              {t(on ? "email_delivery.inbound.on" : "email_delivery.inbound.off")}
            </Badge>
          )}
        </div>
        <p className="text-sm text-fg-muted">{t("email_delivery.inbound.intro")}</p>
      </div>
      {query.isPending ? (
        <Loading />
      ) : unavailable ? (
        <Banner tone="info" note title={t("email_delivery.inbound.unavailable_title")}>
          {t("email_delivery.inbound.unavailable_body")}
        </Banner>
      ) : query.isError ? (
        <ApiErrorMessage error={asErrorBody(query.error)} />
      ) : (
        <DomainForm
          key={query.data.mail_domain ?? ""}
          stored={query.data.mail_domain ?? null}
          onDone={(next) => {
            setDone(next);
            focusStatus.current = next !== "";
          }}
        />
      )}
      {query.data && (
        <p ref={status} tabIndex={-1} role="status" className="inline-flex w-fit items-center gap-inline-xs text-sm text-success empty:hidden focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
          {done && (
            <>
              <DrawIcon icon={CircleCheck} className="size-icon-sm shrink-0" />
              {t(`email_delivery.inbound.done_${done}`, { domain: query.data.mail_domain ?? "" })}
            </>
          )}
        </p>
      )}
      {query.data && <p className="text-xs text-fg-muted">{t("email_delivery.inbound.step_up_note")}</p>}
    </section>
  );
}

/** The full labels wrap at 200 % text on a narrow screen instead of widening the page (review-441b P3-1). */
/** The inline question takes the focus as it opens: its words are read first, and no button is the default (oaf-ui#437, COMPONENTS.md "Destructive button rule"). */
const focusOnMount = (el: HTMLElement | null) => el?.focus();
const WRAP = "h-auto min-h-control-md max-w-full whitespace-normal py-2 text-center";

function DomainForm({ stored, onDone }: { stored: string | null; onDone(done: Done): void }) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const [domain, setDomain] = useState(stored ?? "");
  const [checked, setChecked] = useState(false);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState<"save" | "off" | null>(null);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const value = normalDomain(domain);
  // The service's refusal of the domain is said at the field, like the field's own checks (review P2-2).
  const refused = error?.error.code === "inbound_email.domain_invalid";
  const problem = checked && domainProblem(value) ? t(`email_delivery.inbound.problem.${domainProblem(value)}`) : refused ? t("errors.inbound_email.domain_invalid") : undefined;
  const turnOff = useRef<HTMLButtonElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const failure = useRef<HTMLDivElement>(null);
  const backToTurnOff = useRef(false);
  useEffect(() => {
    if (asking || !backToTurnOff.current) return;
    backToTurnOff.current = false;
    turnOff.current?.focus();
  }, [asking]);

  const focusAfterFailure = useRef<"field" | "alert" | null>(null);
  useEffect(() => {
    const where = focusAfterFailure.current;
    if (!error || where === null) return;
    focusAfterFailure.current = null;
    (where === "field" ? field.current : failure.current)?.focus();
  }, [error]);

  const put = async (mail_domain: string | null, kind: "save" | "off") => {
    setBusy(kind);
    setError(null);
    onDone("");
    const { data, error: refused } = await client.PUT("/v1/operator/inbound-email", { body: { mail_domain } });
    setBusy(null);
    if (!data) {
      const body = asErrorBody(refused);
      setError(body);
      // The keyboard goes where the problem is said: the field for the service's refusal of the domain, the alert
      // for anything else (review-441b P1-1). A failed Turn off keeps the focus on its own button.
      if (kind === "save") focusAfterFailure.current = body.error.code === "inbound_email.domain_invalid" ? "field" : "alert";
      return;
    }
    setAsking(false);
    onDone(mail_domain === null ? "off" : stored ? "saved" : "on");
    // The form is keyed on the stored domain, so it starts again from the answer.
    queryClient.setQueryData(INBOUND_EMAIL_KEY, data);
  };

  return (
    <Form
      onSubmit={(e) => {
        e.preventDefault();
        setChecked(true);
        if (busy || domainProblem(value)) return;
        void put(value, "save");
      }}
    >
      <Field
        label={t("email_delivery.inbound.domain")}
        description={value && !domainProblem(value) ? t("email_delivery.inbound.domain_shape", { domain: value }) : t("email_delivery.inbound.domain_hint")}
        error={problem}
        announceError
      >
        {(p) => (
          <Input
            {...p}
            ref={field}
            autoComplete="off"
            spellCheck={false}
            inputMode="url"
            placeholder={t("email_delivery.inbound.placeholder")}
            className="sm:w-96"
            value={domain}
            onChange={(e) => {
              setDomain(e.target.value);
              setError(null);
              onDone("");
              setAsking(false);
            }}
            onBlur={() => setChecked(true)}
          />
        )}
      </Field>
      {error && !refused && (
        <div ref={failure} tabIndex={-1} className="rounded-md outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
          <ApiErrorMessage error={error} />
        </div>
      )}
      {asking ? (
        <div ref={focusOnMount} tabIndex={-1} role="group" aria-labelledby="inbound-off-question" className="grid gap-stack-sm rounded-md bg-surface-muted p-inset-md outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
          <p id="inbound-off-question" className="font-semibold text-fg">
            {t("email_delivery.inbound.off_question")}
          </p>
          <p className="text-sm text-fg-muted">{t("email_delivery.inbound.off_body", { domain: stored ?? "" })}</p>
          <div className="flex flex-wrap gap-inline-sm">
            <Button
              type="button"
              variant="secondary"
              className={WRAP}
              disabled={busy !== null}
              onClick={() => {
                backToTurnOff.current = true;
                setAsking(false);
              }}
            >
              {t("email_delivery.inbound.cancel")}
            </Button>
            <Button type="button" className={WRAP} busy={busy === "off"} busyLabel={t("ds.busy.saving")} onClick={() => void put(null, "off")}>
              {t("email_delivery.inbound.turn_off")}
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-inline-sm">
          <Button type="submit" className={WRAP} busy={busy === "save"} busyLabel={t("ds.busy.saving")} disabled={stored !== null && value === stored}>
            {t(stored ? "email_delivery.inbound.save" : "email_delivery.inbound.turn_on")}
          </Button>
          {stored && (
            <Button
              ref={turnOff}
              type="button"
              variant="secondary"
              className={WRAP}
              disabled={busy !== null}
              onClick={() => {
                onDone("");
                setAsking(true);
              }}
            >
              {t("email_delivery.inbound.turn_off")}
            </Button>
          )}
        </div>
      )}
    </Form>
  );
}
