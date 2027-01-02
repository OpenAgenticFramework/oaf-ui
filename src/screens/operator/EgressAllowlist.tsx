// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Operator console → Egress (oaf-ui#377): the egress allowlist, listed, added to and removed from.
 *
 * Until this section a provider refused with `provider.unreachable` was pointed at a list nothing in the UI could show
 * or change. The list is the runner service's (M10), forwarded by oaf-api; `src/api/egress.ts` holds its shape and the
 * read-then-write that every change goes through, because `PUT` replaces the whole list.
 *
 * **Layout follows Trust** (`TrustPolicy.tsx`): the table at the list width, stacked on a phone, and the add form below
 * it in the page rather than in a dialog (decision 20; HIG `modality.md`). Removing asks in the row itself, with Cancel,
 * because it is irreversible for the calls in flight: agents already published stop reaching the address at once
 * (HIG `feedback.md`, "Warn people when they initiate a task that can cause data loss that's unexpected and
 * irreversible").
 *
 * **What can never be allowed is said at the field, while typing**: loopback, link-local and metadata addresses are
 * refused by the runner before it reads the list, so an entry for `localhost` would save and change nothing.
 *
 * The workspace names come from the operator directory; an id the directory no longer lists is shown as the id.
 */
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { ChevronRight, CircleCheck, Globe, Plus, ShieldBan, Trash2 } from "lucide-react";
import { Suspense, useEffect, useRef, useState } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { workspaceId } from "../../api/ids";
import { useApi } from "../../api/react";
import {
  changeAllowlist,
  COMMON_ROUTE_KINDS,
  EGRESS_KEY,
  neverAllowed,
  normalTarget,
  OFFERED_ROUTE_KINDS,
  publicAddress,
  readAllowlist,
  REASON_MAX,
  ROUTE_KINDS,
  sameAddress,
  type EgressEntry,
  type RouteKind,
} from "../../api/egress";
import { Button } from "../../ds/components/button";
import { Field, Form, Label } from "../../ds/components/form";
import { Input } from "../../ds/components/input";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "../../ds/components/table";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Badge } from "../../ds/patterns/Badge";
import { DrawIcon } from "../../ds/patterns/DrawIcon";
import { ReadErrorBoundary } from "../../ds/patterns/ErrorBoundary";
import { RouteFallback } from "../../ds/patterns/Loading";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/egressAllowlist.json";
import connectionsScreenWords from "../../i18n/lazy/connectionsScreen.json";
import { readAll } from "../m05/data";
import { OperatorFrame } from "./OperatorFrame";

addCatalogue(words);
addCatalogue(connectionsScreenWords);

/** The inline question takes the focus as it opens: its words are read first, and no button is the default (oaf-ui#437, COMPONENTS.md "Destructive button rule"). */
const focusOnMount = (el: HTMLElement | null) => el?.focus();
const WORKSPACES_KEY = ["operator", "egress-allowlist", "workspaces"] as const;
const MORE_KINDS = OFFERED_ROUTE_KINDS.filter((k) => !COMMON_ROUTE_KINDS.includes(k));

/** The same entry, field by field: what Remove looks for in the list it reads again, so it drops that one and no other. */
function sameEntry(a: EgressEntry, b: EgressEntry): boolean {
  const tenants = (x: EgressEntry) => (x.tenants === "all" ? "all" : [...x.tenants].sort().join());
  return sameAddress(a, b.target, b.port) && a.reason === b.reason && tenants(a) === tenants(b) && [...a.route_kinds].sort().join() === [...b.route_kinds].sort().join();
}

type Workspace = { id: string; name: string };

export default function EgressAllowlist() {
  const t = useT();
  // The heading and the intro first, outside the read: an operator read may first ask for a recent second factor, and
  // the page is still this page while that question is open.
  return (
    <OperatorFrame current="egress">
      <div className="oaf-plate grid max-w-content gap-stack-sm">
        <h2 className="text-base font-semibold text-fg">{t("operator.egress.title")}</h2>
        <p className="text-sm text-fg-muted">{t("operator.egress.intro")}</p>
        <p className="flex items-start gap-inline-xs text-sm text-fg-muted">
          <ShieldBan aria-hidden className="mt-0.5 size-icon-sm shrink-0" />
          <span>{t("operator.egress.never")}</span>
        </p>
      </div>
      <ReadErrorBoundary inPage>
        <Suspense fallback={<RouteFallback />}>
          <Allowlist />
        </Suspense>
      </ReadErrorBoundary>
    </OperatorFrame>
  );
}

function Allowlist() {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const entries = useSuspenseQuery({ queryKey: EGRESS_KEY, queryFn: () => readAllowlist(client) }).data;
  const workspaces = useSuspenseQuery({
    queryKey: WORKSPACES_KEY,
    queryFn: async (): Promise<Workspace[]> =>
      // The directory lists plain UUIDs; an entry names workspaces by `ten_<hex>` (the kernel's `EgressAllowlistEntry`),
      // so each is turned into that form, and one in neither form is left out (oaf-api#221).
      (await readAll((cursor) => client.GET("/v1/operator/directory/workspaces", { params: { query: { limit: 200, cursor } } }))).flatMap((w) => {
        const id = workspaceId(w.id);
        return id === null ? [] : [{ id, name: w.name }];
      }),
  }).data;
  const nameOf = (id: string) => workspaces.find((w) => w.id === id)?.name;
  /** What is being sent: "add", or the index of the entry being removed (its button is the busy one). */
  const [busy, setBusy] = useState<"add" | number | null>(null);
  /** The entry whose removal is being confirmed in its row. */
  const [confirming, setConfirming] = useState<number | null>(null);
  /** A removal's outcome, said above the list; an add's is said beside Add (`AddEntry`), where the person is. */
  const [notice, setNotice] = useState("");
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const [added, setAdded] = useState("");
  const [addError, setAddError] = useState<ApiErrorBody | null>(null);
  /**
   * Where the keyboard focus goes once the row question closes: the confirmation row replaces the row whose Remove had
   * it, so without this it falls to the page (HIG `accessibility.md`). The index of the row whose Remove takes it (the
   * same row after Cancel, the next one after Remove, the last if it was the last), or the empty state.
   */
  const focusRow = useRef<number | null>(null);
  const removeButtons = useRef<(HTMLButtonElement | null)[]>([]);
  const emptyBox = useRef<HTMLDivElement>(null);
  // Runs once the question has closed and the list read again has drawn, which is when the buttons exist again.
  useEffect(() => {
    const row = focusRow.current;
    if (row === null || confirming !== null || busy !== null) return;
    focusRow.current = null;
    if (entries.length === 0) emptyBox.current?.focus();
    else removeButtons.current[Math.min(row, entries.length - 1)]?.focus();
  }, [confirming, busy, entries]);

  // Read again after every write, refused or not: another operator may have changed the list, and a refusal leaves it as
  // the server has it.
  const reread = () => queryClient.invalidateQueries({ queryKey: EGRESS_KEY });

  const remove = async (entry: EgressEntry, index: number) => {
    setBusy(index);
    setError(null);
    setNotice("");
    const address = `${entry.target}:${entry.port}`;
    try {
      let found = false;
      await changeAllowlist(client, (list) => {
        const at = list.findIndex((e) => sameEntry(e, entry));
        found = at >= 0;
        return found ? list.filter((_, i) => i !== at) : list;
      });
      setNotice(t(found ? "operator.egress.removed" : "operator.egress.already_gone", { address }));
      setConfirming(null);
      focusRow.current = index;
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      await reread();
      setBusy(null);
    }
  };

  const add = async (entry: EgressEntry): Promise<boolean> => {
    setBusy("add");
    setAddError(null);
    setAdded("");
    try {
      await changeAllowlist(client, (list) => [...list, entry]);
      setAdded(t("operator.egress.added", { address: `${entry.target}:${entry.port}` }));
      return true;
    } catch (thrown) {
      setAddError(asErrorBody(thrown));
      return false;
    } finally {
      await reread();
      setBusy(null);
    }
  };

  return (
    <>
      <p role="status" className="oaf-plate inline-flex w-fit items-center gap-inline-xs text-sm text-success empty:hidden">
        {notice && (
          <>
            <DrawIcon icon={CircleCheck} className="size-icon-sm shrink-0" />
            {notice}
          </>
        )}
      </p>
      {error && <ApiErrorMessage error={error} />}
      {entries.length === 0 ? (
        <div ref={emptyBox} tabIndex={-1} className="grid gap-stack-xs rounded-lg border border-border bg-surface p-inset-lg" data-testid="egress-empty">
          <p className="font-semibold text-fg">{t("operator.egress.empty_title")}</p>
          <p className="text-sm text-fg-muted">{t("operator.egress.empty_body")}</p>
        </div>
      ) : (
        <Table stack>
          <TableCaption>{t("operator.egress.count", { count: entries.length })}</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead>{t("operator.egress.address")}</TableHead>
              <TableHead>{t("operator.egress.kinds")}</TableHead>
              <TableHead>{t("operator.egress.workspaces")}</TableHead>
              <TableHead>{t("operator.egress.reason")}</TableHead>
              <TableHead className="sr-only">{t("connections.services.column_actions")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {entries.map((entry, i) => {
              const address = `${entry.target}:${entry.port}`;
              if (confirming === i)
                return (
                  <TableRow key={`${address}-${i}`} className="bg-surface-muted">
                    <TableCell slot="title" colSpan={5}>
                      <div
                        ref={focusOnMount}
                        tabIndex={-1}
                        role="group"
                        aria-labelledby={`egress-remove-${i}`}
                        className="flex flex-wrap items-center justify-between gap-x-inline-lg gap-y-stack-sm rounded-sm outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                      >
                        <div className="grid min-w-0 gap-stack-xs wrap-anywhere">
                          <p id={`egress-remove-${i}`} className="font-semibold text-fg">
                            {t("operator.egress.remove_question", { address })}
                          </p>
                          <p className="text-sm text-fg-muted">{t("operator.egress.remove_body")}</p>
                        </div>
                        <div className="flex flex-wrap gap-inline-sm">
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={busy !== null}
                            onClick={() => {
                              setConfirming(null);
                              focusRow.current = i;
                            }}
                          >
                            {t("operator.egress.cancel")}
                          </Button>
                          <Button
                            size="sm"
                            busy={busy === i}
                            busyLabel={t("ds.busy.deleting")}
                            disabled={busy !== null && busy !== i}
                            onClick={() => void remove(entry, i)}
                          >
                            <Trash2 aria-hidden />
                            {t("operator.egress.remove")}
                          </Button>
                        </div>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              return (
                <TableRow key={`${address}-${i}`}>
                  <TableCell slot="title" className="font-mono text-sm break-all">
                    <span className="font-medium text-fg">{entry.target}</span>
                    <span className="text-fg-muted">:{entry.port}</span>
                  </TableCell>
                  <TableCell label={t("operator.egress.kinds")}>
                    <span className="flex flex-wrap gap-1">
                      {entry.route_kinds.map((k) => (
                        <Badge key={k}>{t(`operator.egress.kind_short.${k}`)}</Badge>
                      ))}
                    </span>
                  </TableCell>
                  <TableCell label={t("operator.egress.workspaces")}>
                    {entry.tenants === "all" ? (
                      <Badge icon={Globe}>{t("operator.egress.all")}</Badge>
                    ) : (
                      <span className="wrap-anywhere">
                        {entry.tenants.map((id, n) => (
                          <span key={id}>
                            {n > 0 && ", "}
                            {nameOf(id) ?? <span className="font-mono text-xs">{id}</span>}
                          </span>
                        ))}
                      </span>
                    )}
                  </TableCell>
                  <TableCell label={t("operator.egress.reason")} className="text-fg-muted wrap-anywhere">
                    {entry.reason}
                  </TableCell>
                  <TableCell slot="actions" className="text-right">
                    <Button
                      ref={(el) => {
                        removeButtons.current[i] = el;
                      }}
                      size="sm"
                      variant="ghost"
                      aria-label={t("operator.egress.remove_label", { address })}
                      disabled={busy !== null || confirming !== null}
                      onClick={() => setConfirming(i)}
                    >
                      <Trash2 aria-hidden />
                      {t("operator.egress.remove")}
                    </Button>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}
      <AddEntry entries={entries} workspaces={workspaces} busy={busy === "add"} blocked={busy !== null && busy !== "add"} added={added} error={addError} onAdd={add} />
    </>
  );
}

function AddEntry({
  entries,
  workspaces,
  busy,
  blocked,
  added,
  error,
  onAdd,
}: {
  entries: EgressEntry[];
  workspaces: Workspace[];
  busy: boolean;
  blocked: boolean;
  /** What the last add did, said beside Add (HIG `writing.md`: "display it as close to the problem as possible"). */
  added: string;
  error: ApiErrorBody | null;
  onAdd(entry: EgressEntry): Promise<boolean>;
}) {
  const t = useT();
  const [target, setTarget] = useState("");
  const [port, setPort] = useState("");
  const [kinds, setKinds] = useState<RouteKind[]>([]);
  const [everyWorkspace, setEveryWorkspace] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [reason, setReason] = useState("");

  // Saved in the form the kernel takes a host name in (lower case, no trailing dot, no brackets), which is also the form
  // the runner compares a URL's host in; typed in any case, it is the same address.
  const cleanTarget = normalTarget(target);
  const portNumber = /^\d+$/.test(port.trim()) ? Number(port.trim()) : NaN;
  const portOk = Number.isInteger(portNumber) && portNumber >= 1 && portNumber <= 65535;
  const never = cleanTarget !== "" && neverAllowed(cleanTarget);
  const isPublic = cleanTarget !== "" && publicAddress(cleanTarget);
  const duplicate = cleanTarget !== "" && portOk && entries.some((e) => sameAddress(e, cleanTarget, portNumber));
  const ready =
    cleanTarget !== "" && !never && !isPublic && !duplicate && portOk && kinds.length > 0 && (everyWorkspace || picked.length > 0) && reason.trim() !== "" && reason.length <= REASON_MAX;

  const toggle = <T,>(list: T[], item: T, on: boolean) => (on ? [...list, item] : list.filter((x) => x !== item));
  const kindBox = (k: RouteKind) => (
    <div key={k} className="flex min-h-target items-start gap-inline-sm py-1">
      <input
        type="checkbox"
        id={`egress-kind-${k}`}
        className="mt-1 size-4 shrink-0 accent-accent"
        checked={kinds.includes(k)}
        onChange={(e) => setKinds((list) => toggle(list, k, e.target.checked))}
      />
      <Label htmlFor={`egress-kind-${k}`} className="grid font-normal">
        <span>{t(`operator.egress.kind.${k}`)}</span>
        <span className="font-mono text-xs text-fg-muted">{k}</span>
      </Label>
    </div>
  );

  return (
    <section aria-labelledby="egress-add-title" className="grid max-w-content gap-stack-md">
      <h2 id="egress-add-title" className="oaf-plate w-fit text-base font-semibold text-fg">
        {t("operator.egress.add_title")}
      </h2>
      <Form
        className="grid-cols-[minmax(0,1fr)]"
        onSubmit={(e) => {
          e.preventDefault();
          if (!ready || busy || blocked) return;
          const entry: EgressEntry = {
            target: cleanTarget,
            port: portNumber,
            tenants: everyWorkspace ? "all" : workspaces.filter((w) => picked.includes(w.id)).map((w) => w.id),
            route_kinds: ROUTE_KINDS.filter((k) => OFFERED_ROUTE_KINDS.includes(k) && kinds.includes(k)),
            reason: reason.trim(),
          };
          void onAdd(entry).then((added) => {
            if (!added) return;
            setTarget("");
            setPort("");
            setKinds([]);
            setPicked([]);
            setEveryWorkspace(false);
            setReason("");
          });
        }}
      >
        {/* Side by side only while the row is wide enough in the person's own text size: at 200 % on a phone the port's
            box would grow with the text and squeeze the address to nothing, so they stack. */}
        <div className="@container">
          <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-inline-md @min-[30rem]:grid-cols-[minmax(0,1fr)_7rem]">
          <Field
            className="grid-cols-[minmax(0,1fr)]"
            label={t("operator.egress.target")}
            description={never || isPublic || duplicate ? undefined : t("operator.egress.target_hint")}
            error={
              never
                ? t("operator.egress.target_never", { target: cleanTarget })
                : isPublic
                  ? t("operator.egress.target_public", { target: cleanTarget })
                  : duplicate
                    ? t("operator.egress.target_duplicate", { address: `${cleanTarget}:${portNumber}` })
                    : undefined
            }
          >
            {(p) => <Input {...p} className="font-mono" autoComplete="off" spellCheck={false} value={target} onChange={(e) => setTarget(e.target.value)} />}
          </Field>
          <Field
            className="grid-cols-[minmax(0,1fr)]"
            label={t("operator.egress.port")}
            description={port.trim() !== "" && !portOk ? undefined : t("operator.egress.port_hint")}
            error={port.trim() !== "" && !portOk ? t("operator.egress.port_invalid") : undefined}
          >
            {(p) => <Input {...p} className="font-mono tabular-nums" inputMode="numeric" autoComplete="off" value={port} onChange={(e) => setPort(e.target.value)} />}
          </Field>
          </div>
        </div>
        <fieldset className="grid min-w-0 gap-stack-xs" aria-describedby="egress-kinds-hint">
          <legend className="text-sm font-medium text-fg">{t("operator.egress.kinds_label")}</legend>
          <p id="egress-kinds-hint" className="text-xs text-fg-muted">
            {t("operator.egress.kinds_hint")}
          </p>
          <div className="grid gap-x-inline-lg sm:grid-cols-2">{COMMON_ROUTE_KINDS.map(kindBox)}</div>
          <details className="group" open={MORE_KINDS.some((k) => kinds.includes(k)) || undefined}>
            <summary className="inline-flex min-h-target cursor-pointer list-none items-center gap-inline-xs text-sm font-medium text-accent [&::-webkit-details-marker]:hidden">
              <ChevronRight aria-hidden className="size-icon-sm transition-transform group-open:rotate-90 motion-reduce:transition-none" />
              {t("operator.egress.more_kinds", { count: MORE_KINDS.length })}
            </summary>
            <div className="grid gap-x-inline-lg sm:grid-cols-2">{MORE_KINDS.map(kindBox)}</div>
          </details>
        </fieldset>
        <fieldset className="grid min-w-0 gap-stack-xs">
          <legend className="text-sm font-medium text-fg">{t("operator.egress.tenants_label")}</legend>
          <div className="flex min-h-target items-start gap-inline-sm py-1">
            <input type="radio" id="egress-tenants-some" name="egress-tenants" className="mt-1 size-4 shrink-0 accent-accent" checked={!everyWorkspace} onChange={() => setEveryWorkspace(false)} />
            <Label htmlFor="egress-tenants-some" className="font-normal">
              {t("operator.egress.tenants_some")}
            </Label>
          </div>
          {!everyWorkspace && (
            <div className="grid gap-0 ps-7">
              {workspaces.map((w) => (
                <div key={w.id} className="flex min-h-target items-start gap-inline-sm py-1">
                  <input
                    type="checkbox"
                    id={`egress-ws-${w.id}`}
                    className="mt-1 size-4 shrink-0 accent-accent"
                    checked={picked.includes(w.id)}
                    onChange={(e) => setPicked((list) => toggle(list, w.id, e.target.checked))}
                  />
                  <Label htmlFor={`egress-ws-${w.id}`} className="font-normal wrap-anywhere">
                    {w.name}
                  </Label>
                </div>
              ))}
            </div>
          )}
          <div className="flex min-h-target items-start gap-inline-sm py-1">
            <input type="radio" id="egress-tenants-all" name="egress-tenants" className="mt-1 size-4 shrink-0 accent-accent" checked={everyWorkspace} onChange={() => setEveryWorkspace(true)} aria-describedby="egress-tenants-all-body" />
            <div className="grid gap-stack-xs">
              <Label htmlFor="egress-tenants-all" className="font-normal">
                {t("operator.egress.tenants_all")}
              </Label>
              <p id="egress-tenants-all-body" className="text-xs text-fg-muted">
                {t("operator.egress.tenants_all_body")}
              </p>
            </div>
          </div>
        </fieldset>
        <Field
          className="grid-cols-[minmax(0,1fr)]"
          label={t("operator.egress.reason")}
          description={
            <span className="flex justify-between gap-inline-sm">
              <span>{t("operator.egress.reason_hint")}</span>
              <span className="tabular-nums">{t("operator.egress.reason_count", { count: reason.length, max: REASON_MAX })}</span>
            </span>
          }
        >
          {(p) => <Input {...p} maxLength={REASON_MAX} autoComplete="off" value={reason} onChange={(e) => setReason(e.target.value)} />}
        </Field>
        <div className="flex flex-wrap items-center gap-x-inline-md gap-y-stack-xs">
          <Button type="submit" busy={busy} busyLabel={t("ds.busy.saving")} disabled={blocked || !ready}>
            <Plus aria-hidden />
            {t("operator.egress.add")}
          </Button>
          <p className="text-xs text-fg-muted">{t("operator.egress.step_up_note")}</p>
        </div>
        <p role="status" className="inline-flex w-fit items-center gap-inline-xs text-sm text-success empty:hidden" data-testid="egress-added">
          {added && (
            <>
              <DrawIcon icon={CircleCheck} className="size-icon-sm shrink-0" />
              {added}
            </>
          )}
        </p>
        {error && <ApiErrorMessage error={error} />}
      </Form>
    </section>
  );
}
