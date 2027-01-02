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
 * **And why, when the address typed is the one refused, the step offers to allow it** (oaf-ui#377). The refusal carries
 * no details on purpose (oaf-api `m04_providers/egress.py`: a missing entry and a provider that is down answer the same
 * `provider.unreachable`, or the call would become an oracle), so the offer is conditional ("is {host} on your private
 * network?") and names the exact entry before it is added: that address and port, for this workspace only, for route
 * kinds `provider` and `key_test`. It is added here rather than linked to: the operator console is not open during
 * setup. Allowing it then tests again; a test that still fails says the list is no longer the cause. A loopback or
 * link-local address gets no offer, because the runner refuses those before it reads the list (M10) and an entry would
 * change nothing; it is told to use the provider's network address instead. Nor does a public IP address: it needs no
 * entry and the kernel takes none for it, so the step says the list is not the cause.
 *
 * **One message for one refusal.** That the provider was saved and a retry replaces it is said inside the error, not in a
 * second banner below it, so the refusal, what it left behind and the offer read as two blocks and not three.
 *
 * **A retry replaces, it does not add.** A refused test leaves a stored `failing` provider. Trying
 * again deletes that one before creating the corrected one, so a run of wrong keys leaves one
 * provider behind and not one per attempt, and a name the service holds unique is free again for
 * the retry. **A provider that already passed is offered on arrival**: a reload between a passing
 * test and `completeSetupStep(4)` landing finds it, and one button records the step with it.
 *
 * **A refused step does not save the provider twice** (oaf-ui#265). Recording the step can be refused
 * after the provider passed its test (a second factor that is no longer recent and a cancelled code
 * prompt; the server briefly down). What the step saves is written into the cached provider list, so
 * whenever a passing provider exists (saved a moment ago, before a trip to Home and back, or found after
 * a reload) the step offers it as the way on, and the form stays closed until the person explicitly asks
 * to connect a different one. A form sent with the same kind, name and address (where the kind has one)
 * as a passing provider records the step with that one instead of creating a copy; a key typed for it
 * (it cannot be compared, being never read back) replaces the stored one first. A refused step reads the
 * list again, so a provider removed elsewhere stops being offered.
 */
import { useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { CircleCheck, ShieldBan } from "lucide-react";
import { addressOf, admits, changeAllowlist, neverAllowed, PROVIDER_ROUTE_KINDS, publicAddress, sameAddress } from "../../api/egress";
import { walkPages } from "../../api/paging";
import { TENANT_KEY, useApi } from "../../api/react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { Button } from "../../ds/components/button";
import { Field, Form } from "../../ds/components/form";
import { Input } from "../../ds/components/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../ds/components/select";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Banner } from "../../ds/patterns/Banner";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import connectionsScreenWords from "../../i18n/lazy/connectionsScreen.json";
import setupScreenWords from "../../i18n/lazy/setupScreen.json";
import { needsBaseUrl, needsKey, OFFERED_KINDS, type Provider, type ProviderKind } from "../connections/ProviderForm";
import { useCompleteStep } from "./setup";

addCatalogue(connectionsScreenWords);
addCatalogue(setupScreenWords);

/** The last of `list` that `pick` accepts: the cached list keeps what this screen saved at its end. */
function latest(list: readonly Provider[], pick: (x: Provider) => boolean): Provider | undefined {
  for (let i = list.length - 1; i >= 0; i--) if (pick(list[i])) return list[i];
  return undefined;
}

/** A provider's refused test, in the shape `ApiErrorMessage` shows. */
function testRefusal(code: string | null | undefined): ApiErrorBody {
  const known = code ?? "provider.unreachable";
  return { error: { code: known, message: "", message_key: `errors.${known}`, details: {}, request_id: "" } };
}

/** The providers step 4 knows of: read on arrival, and kept current by what the step itself saves. */
const PROVIDERS_KEY = ["setup", "providers"] as const;

export default function ProviderStep() {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const completeStep = useCompleteStep();
  const [kind, setKind] = useState<ProviderKind>("ollama");
  const [name, setName] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  /** Which action `busy` belongs to: its own button says so, the other waits. */
  const [acting, setActing] = useState<"adopt" | "submit" | "allow" | null>(null);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  /** A provider this screen stored whose test was refused: it exists, the step is not done, and a retry replaces it. */
  const [refused, setRefused] = useState<{ id: string; name: string } | null>(null);
  /** Counts the refusals that left a provider this screen saved as the way on: each moves the focus to it. */
  const [kept, setKept] = useState(0);
  /** The address the last refused test could not reach (`provider.unreachable`), as it was sent; `null` otherwise. */
  const [unreachable, setUnreachable] = useState<string | null>(null);
  /** The address ("host:port") this screen allowed, so a test that still fails says the list is not the cause. */
  const [allowed, setAllowed] = useState<string | null>(null);
  /** The person chose to connect a different provider than the passing one offered. */
  const [other, setOther] = useState(false);
  /** Providers already stored when the step was opened, for one that already passed its test. */
  const existing = useSuspenseQuery({
    queryKey: PROVIDERS_KEY,
    // Every page: one that passed may sit past a short or empty first page.
    queryFn: () =>
      walkPages(async (cursor) => {
        const { data, error: failed } = await client.GET("/v1/providers", { params: { query: { limit: 50, cursor } } });
        if (!data) throw failed;
        return data;
      }),
    // Read once per arrival. What the step saves or removes is written into this same cached list (not into
    // the step's own state, which a trip to Home and back would lose), and a refused step reads it again.
    staleTime: Infinity,
  }).data;
  /** The latest provider that passed its test: the one this screen saved last, or one found on arrival. */
  const passing: Provider | undefined = latest(existing, (x) => x.status === "ok");
  const formOpen = passing === undefined || other;
  const useButton = useRef<HTMLButtonElement>(null);
  // The form that held the focus closed when its provider was kept: the way on takes the focus, not the body.
  useEffect(() => {
    const at = document.activeElement;
    if (kept > 0 && (at === null || at === document.body)) useButton.current?.focus();
  }, [kept]);

  const remember = (provider: Provider) =>
    queryClient.setQueryData<Provider[]>(PROVIDERS_KEY, (list = []) => [...list.filter((x) => x.id !== provider.id), provider]);
  const forget = (id: string) => queryClient.setQueryData<Provider[]>(PROVIDERS_KEY, (list = []) => list.filter((x) => x.id !== id));
  /**
   * Records step 4. A refusal reads the providers again: the one offered may have been removed elsewhere (the
   * server then refuses the step for want of a passing provider), and the offer must follow what is stored.
   */
  const record = async () => {
    try {
      await completeStep(4, "done");
    } catch (thrown) {
      void queryClient.invalidateQueries({ queryKey: PROVIDERS_KEY });
      throw thrown;
    }
  };

  const adoptPassing = async () => {
    setBusy(true);
    setActing("adopt");
    setError(null);
    try {
      await record();
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };

  const wantsKey = needsKey(kind);
  const wantsBaseUrl = needsBaseUrl(kind);
  const ready = name.trim() !== "" && (!wantsBaseUrl || baseUrl.trim() !== "") && (!wantsKey || key.trim() !== "");

  const submit = async (as: "submit" | "allow" = "submit") => {
    setBusy(true);
    setActing(as);
    setError(null);
    setUnreachable(null);
    try {
      if (refused !== null) {
        // The failing one this screen stored goes first. Already gone (somebody removed it) is the
        // outcome wanted; any other refusal stops here, before a second provider is created.
        const { response, error: notDeleted } = await client.DELETE("/v1/providers/{provider_id}", { params: { path: { provider_id: refused.id } } });
        if (!response.ok && response.status !== 404) throw notDeleted;
        forget(refused.id);
        setRefused(null);
      }
      // The same connection as a provider that already passed (kind, name and, where there is one, address):
      // record the step with it, not a copy. The key cannot be compared (it is never read back), so the one typed
      // replaces the stored one first: the service tests it before storing it, and a refused key leaves the old
      // one in place and the step open, with the refusal shown.
      const address = wantsBaseUrl ? baseUrl.trim() : null;
      const same = latest(existing, (x) => x.status === "ok" && x.kind === kind && x.name === name.trim() && (!wantsBaseUrl || (x.base_url ?? null) === address));
      if (same) {
        if (wantsKey) {
          const { data: replaced, error: notReplaced } = await client.PUT("/v1/providers/{provider_id}/key", {
            params: { path: { provider_id: same.id } },
            body: { key },
          });
          // A refused key is an error answer (400 or 502), never a 200 with a failed test: the service tests first.
          if (!replaced) throw notReplaced;
          remember(replaced);
        }
        await record();
        return;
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
        remember(data);
        // Stored, and not working. Say which provider it was and why, and leave the step open.
        setRefused({ id: data.id, name: data.name });
        setError(testRefusal(data.test.error_code));
        if ((data.test.error_code ?? "provider.unreachable") === "provider.unreachable" && wantsBaseUrl) setUnreachable(baseUrl.trim());
        return;
      }
      try {
        await record();
      } catch (notRecorded) {
        // Saved and passing, the step refused: this provider, written into the cached list (which outlives this
        // screen), is now the way on. Written only now, so a step recorded at once never flashes the offer.
        remember(data);
        setOther(false);
        setKept((n) => n + 1);
        throw notRecorded;
      }
    } catch (thrown) {
      // What was typed stays: a refusal should cost a correction, not a retype.
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };

  /**
   * Adds the entry the offer names (unless one already lets this workspace's provider reach the address) and tests
   * again. `PUT` replaces the whole list, so `changeAllowlist` reads it first and keeps every other entry.
   */
  const allow = async (host: string, port: number) => {
    setBusy(true);
    setActing("allow");
    try {
      const { data: tenant, error: notRead } = await client.GET("/v1/tenant");
      if (!tenant) throw notRead;
      await changeAllowlist(client, (list) =>
        list.some((e) => sameAddress(e, host, port) && admits(e, tenant.id, PROVIDER_ROUTE_KINDS))
          ? list
          : [...list, { target: host, port, tenants: [tenant.id], route_kinds: [...PROVIDER_ROUTE_KINDS], reason: t("setup.provider.egress.reason") }],
      );
      setAllowed(`${host}:${port}`);
    } catch (thrown) {
      // The refusal stays on screen beside the offer, which is still the way on once the cause is fixed.
      setError(asErrorBody(thrown));
      setBusy(false);
      return;
    }
    await submit("allow");
  };

  const address = unreachable === null ? null : addressOf(unreachable);
  /** The offer's button is the way on while it is shown, so the form's own submit steps back to secondary: one primary. */
  const offerLeads = address !== null && !neverAllowed(address.host) && !publicAddress(address.host) && allowed !== `${address.host}:${address.port}`;

  return (
    <>
      <h2 className="text-lg font-semibold">{t("setup.provider.title")}</h2>
      <p className="text-sm text-fg-muted">{t("setup.provider.body")}</p>
      {error && (
        <ApiErrorMessage error={error}>
          {/* Saved, but its test did not pass: what that left behind and what a retry does, inside the same message. */}
          {refused !== null && (
            <p className="text-fg-muted" data-testid="provider-refused">
              {t("setup.provider.refused", { name: refused.name })}
            </p>
          )}
        </ApiErrorMessage>
      )}
      {address && (
        <EgressOffer
          host={address.host}
          port={address.port}
          still={allowed === `${address.host}:${address.port}`}
          busy={busy && acting === "allow"}
          blocked={busy && acting !== "allow"}
          onAllow={() => void allow(address.host, address.port)}
        />
      )}
      {passing && (
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2 rounded-md border border-border px-3 py-2">
          <p className="flex items-start gap-inline-xs text-sm text-fg">
            <CircleCheck aria-hidden className="mt-0.5 size-icon-sm shrink-0 text-success" />
            <span className="min-w-0">{t("setup.provider.already_passing", { name: passing.name })}</span>
          </p>
          {/* The one primary while the form is closed; beside an open form, "Connect and test" is. A long name
              wraps inside the button at large text sizes rather than spilling out of a fixed height. */}
          <Button
            ref={useButton}
            variant={formOpen ? "secondary" : "primary"}
            className="h-auto min-h-control-md w-fit max-w-full py-2 text-left"
            busy={busy && acting === "adopt"}
            busyLabel={t("ds.busy.saving")}
            disabled={busy && acting !== "adopt"}
            onClick={() => void adoptPassing()}
          >
            {t("setup.provider.use_existing", { name: passing.name })}
          </Button>
        </div>
      )}
      {!formOpen && (
        <Button
          variant="secondary"
          className="h-auto min-h-control-md w-fit max-w-full py-2 text-left"
          disabled={busy}
          onClick={() => {
            // A different provider starts from an empty form, not from the one already saved.
            setName("");
            setBaseUrl("");
            setKey("");
            setError(null);
            setOther(true);
          }}
        >
          {t("setup.provider.other")}
        </Button>
      )}
      {formOpen && (
        // The form's column and each field's may shrink: at 200 % text on a phone the address hint
        // ("http://10.0.0.20:11434") is wider than the line, and the page breaks it instead of scrolling sideways.
        <Form
          className="grid-cols-[minmax(0,1fr)]"
          onSubmit={(e) => {
            e.preventDefault();
            if (ready && !busy) void submit();
          }}
        >
          <Field className="grid-cols-[minmax(0,1fr)]" label={t("connections.provider_form.kind")}>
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
          <Field className="grid-cols-[minmax(0,1fr)]" label={t("connections.provider_form.name")} description={t("connections.provider_form.name_hint")}>
            {(p) => <Input {...p} autoComplete="off" autoFocus value={name} onChange={(e) => setName(e.target.value)} />}
          </Field>
          {wantsBaseUrl && (
            <Field className="grid-cols-[minmax(0,1fr)]" label={t("connections.provider_form.base_url")} description={t("setup.provider.base_url_hint")}>
              {(p) => <Input {...p} inputMode="url" autoComplete="off" value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} />}
            </Field>
          )}
          {wantsKey ? (
            <Field className="grid-cols-[minmax(0,1fr)]" label={t("connections.provider_form.key")} description={t("connections.provider_form.key_hint")}>
              {(p) => (
                <Input {...p} type="password" autoComplete="off" spellCheck={false} value={key} onChange={(e) => setKey(e.target.value)} />
              )}
            </Field>
          ) : (
            <p className="text-sm text-fg-muted">{t("connections.provider_form.key_not_needed")}</p>
          )}
          <Button
            type="submit"
            variant={offerLeads ? "secondary" : "primary"}
            busy={busy && acting === "submit"}
            busyLabel={t("ds.busy.testing")}
            disabled={(busy && acting !== "submit") || !ready}
          >
            {t("setup.provider.submit")}
          </Button>
        </Form>
      )}
    </>
  );
}

/**
 * What a refused test on a typed address offers (oaf-ui#377): the conditional entry and its button, the same address
 * still refused once allowed, for a public IP that the list is not the cause, or, for an address no entry can lift, what
 * to type instead.
 */
function EgressOffer({ host, port, still, busy, blocked, onAllow }: { host: string; port: number; still: boolean; busy: boolean; blocked: boolean; onAllow(): void }) {
  const t = useT();
  const client = useApi();
  // The workspace the entry is for, by name; the id it is written with is read again when the button is pressed.
  const tenant = useQuery({ queryKey: TENANT_KEY, queryFn: async () => (await client.GET("/v1/tenant")).data ?? null }).data;
  if (neverAllowed(host))
    return (
      <Banner tone="warning" icon={ShieldBan} title={t("setup.provider.egress.never_title", { host })} data-testid="egress-offer" data-offer="never">
        <p>{t("setup.provider.egress.never_body")}</p>
      </Banner>
    );
  if (publicAddress(host))
    return (
      <Banner tone="warning" title={t("setup.provider.egress.public_title", { host })} data-testid="egress-offer" data-offer="public">
        <p>{t("setup.provider.egress.public_body")}</p>
      </Banner>
    );
  if (still)
    return (
      <Banner tone="warning" title={t("setup.provider.egress.still_title", { address: `${host}:${port}` })} data-testid="egress-offer" data-offer="still">
        <p>{t("setup.provider.egress.still_body")}</p>
      </Banner>
    );
  const rows: [string, string][] = [
    [t("setup.provider.egress.entry_address"), t("setup.provider.egress.entry_address_value", { host, port })],
    [t("setup.provider.egress.entry_for"), t("setup.provider.egress.entry_for_value")],
    ...(tenant ? ([[t("setup.provider.egress.entry_from"), tenant.name]] as [string, string][]) : []),
    [t("setup.provider.egress.entry_reason"), t("setup.provider.egress.reason")],
  ];
  return (
    <Banner tone="info" title={t("setup.provider.egress.private_title", { host })} data-testid="egress-offer" data-offer="allow">
      <p className="text-fg-muted">{t("setup.provider.egress.private_body")}</p>
      <dl aria-label={t("setup.provider.egress.entry_label")} className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-inline-md gap-y-stack-xs rounded-md bg-inset px-inset-md py-inset-sm text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-fg-muted">{label}</dt>
            <dd className="m-0 min-w-0 wrap-anywhere text-fg">{value}</dd>
          </div>
        ))}
      </dl>
      <Button className="h-auto min-h-control-md w-fit max-w-full py-2 text-left" busy={busy} busyLabel={t("setup.provider.egress.allowing")} disabled={blocked} onClick={onAllow}>
        {t("setup.provider.egress.allow")}
      </Button>
      <p className="text-xs text-fg-muted">{t("setup.provider.egress.note")}</p>
    </Banner>
  );
}
