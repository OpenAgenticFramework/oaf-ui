// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Connections → APIs (OpenAgenticFramework#598, M05 B4): the workspace's added APIs, and **Add an
 * API**, from the curated catalogue or from an OpenAPI description at an address.
 *
 * **What is offered is a hint; the server decides every call.** From the catalogue, an operation is
 * offered only while it can still be added in the chosen mode: with no connection, the entry's
 * `addable_public`; with one, its `addable_with_connection`. An operation that needs a connection is
 * offered only once one is chosen, and the connections listed are those of a kind the entry accepts.
 *
 * **An import is bound to what was previewed.** From a description, the operations come from
 * `previewOpenApiDocument`, and `createOpenApiImport` sends back its `document_digest` as
 * `expected_digest`, so a description that changed since is refused rather than imported unseen.
 * Only the operations the preview marks `importable` can be picked.
 *
 * Loaded behind `lazy()`, and its words (`i18n/lazy/apis.json`) with the Connections page: the first
 * load is at its budget.
 */
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Eye, Globe, Link2, Lock, PencilLine, Plus } from "lucide-react";
import { Suspense, useId, useState } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi, useMyActions } from "../../api/react";
import type { components } from "../../api/schema";
import { Button } from "../../ds/components/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "../../ds/components/dialog";
import { Field, Form } from "../../ds/components/form";
import { Input } from "../../ds/components/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../ds/components/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../../ds/components/tabs";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Badge } from "../../ds/patterns/Badge";
import { CardGridEmpty } from "../../ds/patterns/CardGrid";
import { EmptyState } from "../../ds/patterns/EmptyState";
import { RouteFallback } from "../../ds/patterns/Loading";
import { useT } from "../../i18n";
import { ConnectionList, ConnectionRow, RowWhen, hostOf } from "../connections/ConnectionList";
import { SectionHead } from "../connections/SectionHead";
import { PAGE, readAll, useConnections } from "./data";
import { ResultLine } from "./parts";

type Schemas = components["schemas"];
type Entry = Schemas["ApiCatalogueEntryDetail"];
type Preview = Schemas["OpenApiPreview"];

/** `createOpenApiImport`, `importApiFromCatalogue` and the previews (M05 B3, B4). */
export const IMPORT_MANAGE = "openapi_import.manage";
export const IMPORTS_KEY = ["m05", "openapi-imports"] as const;
const CATALOGUE_KEY = ["m05", "api-catalogue"] as const;
const NO_CONNECTION = "none";

export default function Apis() {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const actions = useMyActions();
  const imports = useSuspenseQuery({
    queryKey: IMPORTS_KEY,
    queryFn: () => readAll((cursor) => client.GET("/v1/openapi-imports", { params: { query: { limit: PAGE, cursor } } })),
  }).data;
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState("");

  const add = actions.has(IMPORT_MANAGE) ? (
    <Button onClick={() => setAdding(true)}>
      <Plus aria-hidden />
      {t("apis.add")}
    </Button>
  ) : null;

  return (
    <>
      {/* One primary: the section's Add, in the empty state while there is nothing to list. */}
      <SectionHead title={t("apis.imported_title")} action={imports.length > 0 ? add : null} />
      <ResultLine text={notice} />
      {imports.length === 0 ? (
        <CardGridEmpty>
          <EmptyState illustration="connections" titleKey="apis.empty_title" bodyKey="apis.empty_body" offerAssistant action={add} />
        </CardGridEmpty>
      ) : (
        <ConnectionList label={t("apis.imported_title")}>
          {imports.map((i) => (
            <ConnectionRow
              key={i.id}
              title={i.name}
              meta={
                i.server_url
                  ? t("connections.list.api_meta", { host: hostOf(i.server_url), count: i.operations.length })
                  : t("connections.list.api_operations", { count: i.operations.length })
              }
              state={
                <Badge tone="neutral" icon={i.connection_id ? Link2 : Globe}>
                  {i.connection_id ? t("apis.through_connection") : t("apis.public_only")}
                </Badge>
              }
              when={<RowWhen at={i.created_at} doneKey="connections.list.added" neverKey="connections.list.never_used" />}
            />
          ))}
        </ConnectionList>
      )}
      {adding && (
        <Dialog open onOpenChange={(o) => !o && setAdding(false)}>
          <DialogContent>
            <DialogTitle>{t("apis.add")}</DialogTitle>
            <DialogDescription>{t("apis.add_body")}</DialogDescription>
            <Tabs defaultValue="catalogue">
              <TabsList>
                <TabsTrigger value="catalogue">{t("apis.from_catalogue")}</TabsTrigger>
                <TabsTrigger value="description">{t("apis.from_description")}</TabsTrigger>
              </TabsList>
              <Suspense fallback={<RouteFallback />}>
                <TabsContent value="catalogue">
                  <FromCatalogue
                    onCancel={() => setAdding(false)}
                    onDone={async (title, count) => {
                      setAdding(false);
                      await Promise.all([queryClient.invalidateQueries({ queryKey: IMPORTS_KEY }), queryClient.invalidateQueries({ queryKey: CATALOGUE_KEY })]);
                      setNotice(t("apis.added", { title, count }));
                    }}
                  />
                </TabsContent>
                <TabsContent value="description">
                  <FromDescription
                    onCancel={() => setAdding(false)}
                    onDone={async (title, count) => {
                      setAdding(false);
                      await queryClient.invalidateQueries({ queryKey: IMPORTS_KEY });
                      setNotice(t("apis.added", { title, count }));
                    }}
                  />
                </TabsContent>
              </Suspense>
            </Tabs>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}

interface Done {
  onDone(title: string, count: number): void | Promise<void>;
  onCancel(): void;
}

/** One operation as a checkbox: its method, path and summary, and why it cannot be picked. */
function Operation(props: { method: string; path: string; summary?: string | null; writes: boolean; checked: boolean; disabled: boolean; why?: string; onChange(on: boolean): void }) {
  const t = useT();
  const whyId = useId();
  return (
    <li>
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          className="mt-0.5 size-4 accent-accent"
          checked={props.checked}
          disabled={props.disabled}
          aria-describedby={props.why ? whyId : undefined}
          onChange={(e) => props.onChange(e.target.checked)}
        />
        <span className="grid gap-stack-xs">
          <span className="font-mono text-xs">
            {props.method} {props.path}
          </span>
          {props.summary && <span className="text-fg-muted">{props.summary}</span>}
          <span className="flex flex-wrap gap-1">
            {props.writes ? (
              <Badge tone="neutral" icon={PencilLine}>
                {t("apis.writes")}
              </Badge>
            ) : (
              <Badge tone="ok" icon={Eye}>
                {t("apis.reads")}
              </Badge>
            )}
            {/* Why it cannot be picked (feedback states, blocked): the lock in the blocked tone and the reason. */}
            {props.why && (
              <span id={whyId} data-why="" className="inline-flex items-center gap-inline-xs text-xs text-fg-muted">
                <Lock aria-hidden className="size-3.5 shrink-0 text-blocked" />
                {props.why}
              </span>
            )}
          </span>
        </span>
      </label>
    </li>
  );
}

function toggle(set: Set<string>, key: string, on: boolean): Set<string> {
  const next = new Set(set);
  if (on) next.add(key);
  else next.delete(key);
  return next;
}

function FromCatalogue({ onDone, onCancel }: Done) {
  const t = useT();
  const client = useApi();
  const entries = useSuspenseQuery({
    queryKey: CATALOGUE_KEY,
    queryFn: () => readAll((cursor) => client.GET("/v1/api-catalogue", { params: { query: { limit: PAGE, cursor } } })),
  }).data.filter((e) => e.enabled);
  const [slug, setSlug] = useState(entries[0]?.slug ?? "");
  if (entries.length === 0) return <p className="text-sm text-fg-muted">{t("apis.catalogue_empty")}</p>;
  return (
    <div className="grid gap-4">
      <Field label={t("apis.pick_entry")}>
        {(p) => (
          <Select value={slug} onValueChange={setSlug}>
            <SelectTrigger id={p.id} aria-describedby={p["aria-describedby"]}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {entries.map((e) => (
                <SelectItem key={e.slug} value={e.slug}>
                  {e.title}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </Field>
      <Suspense fallback={<RouteFallback />}>
        <EntryForm key={slug} slug={slug} onDone={onDone} onCancel={onCancel} />
      </Suspense>
    </div>
  );
}

function EntryForm({ slug, onDone, onCancel }: Done & { slug: string }) {
  const t = useT();
  const client = useApi();
  const entry: Entry = useSuspenseQuery({
    queryKey: [...CATALOGUE_KEY, slug],
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/api-catalogue/{slug}", { params: { path: { slug } } });
      if (!data) throw error;
      return data;
    },
  }).data;
  const usable = useConnections().filter((c) => (entry.connection_kinds ?? []).includes(c.kind));
  const [connection, setConnection] = useState(NO_CONNECTION);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const viaConnection = connection !== NO_CONNECTION;
  const addable = new Set(viaConnection ? (entry.addable_with_connection ?? []) : (entry.addable_public ?? []));
  const chosen = [...picked].filter((k) => addable.has(k));

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const { data, error: refused } = await client.POST("/v1/api-catalogue/{slug}/import", {
        params: { path: { slug } },
        body: { operations: chosen, connection_id: viaConnection ? connection : null },
      });
      if (!data) throw refused;
      await onDone(entry.title, chosen.length);
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Form
      onSubmit={(e) => {
        e.preventDefault();
        if (chosen.length > 0 && !busy) void save();
      }}
    >
      {entry.description && <p className="text-sm text-fg-muted">{entry.description}</p>}
      <p className="font-mono text-xs text-fg-muted">{entry.server_host}</p>
      {error && <ApiErrorMessage error={error} />}
      {usable.length > 0 && (
        <Field label={t("apis.connection")} description={t("apis.connection_hint")}>
          {(p) => (
            <Select value={connection} onValueChange={setConnection}>
              <SelectTrigger id={p.id} aria-describedby={p["aria-describedby"]}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_CONNECTION}>{t("apis.no_connection")}</SelectItem>
                {usable.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
      )}
      <fieldset className="grid gap-2">
        <legend className="text-sm font-medium text-fg">{t("apis.operations")}</legend>
        <p className="text-xs text-fg-muted">{t("apis.operations_hint")}</p>
        <ul className="grid max-h-72 gap-2 overflow-y-auto">
          {entry.operations.map((op) => {
            const blocked = op.needs_connection && !viaConnection;
            const why = blocked ? t("apis.needs_connection") : addable.has(op.key) ? undefined : t("apis.already_added");
            return (
              <Operation
                key={op.key}
                method={op.method}
                path={op.path}
                summary={op.summary}
                writes={op.effect !== "read"}
                checked={picked.has(op.key) && addable.has(op.key)}
                disabled={!addable.has(op.key)}
                why={why}
                onChange={(on) => setPicked((s) => toggle(s, op.key, on))}
              />
            );
          })}
        </ul>
      </fieldset>
      <DialogFooter>
        <Button variant="secondary" onClick={onCancel}>
          {t("ds.cancel")}
        </Button>
        <Button type="submit" disabled={!busy && chosen.length === 0} busy={busy} busyLabel={t("ds.busy.importing")}>
          {t("apis.submit")}
        </Button>
      </DialogFooter>
    </Form>
  );
}

function FromDescription({ onDone, onCancel }: Done) {
  const t = useT();
  const client = useApi();
  const [url, setUrl] = useState("https://");
  const [name, setName] = useState("");
  const [preview, setPreview] = useState<{ url: string; read: Preview } | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  // A preview is of one address: editing the address drops it, so nothing is imported unseen.
  const current = preview && preview.url === url.trim() ? preview.read : null;
  const importable = new Set(current?.operations.filter((o) => o.importable).map((o) => o.key) ?? []);
  const chosen = [...picked].filter((k) => importable.has(k));

  const show = async () => {
    setBusy(true);
    setError(null);
    try {
      const address = url.trim();
      const { data, error: refused } = await client.POST("/v1/openapi-imports/preview", { body: { document_url: address } });
      if (!data) throw refused;
      setPreview({ url: address, read: data });
      setPicked(new Set());
      if (!name.trim()) setName(data.title);
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (!current) return;
    setBusy(true);
    setError(null);
    try {
      const { data, error: refused } = await client.POST("/v1/openapi-imports", {
        body: { document_url: url.trim(), operations: chosen, expected_digest: current.document_digest, name: name.trim() || null },
      });
      if (!data) throw refused;
      await onDone(data.name, chosen.length);
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Form
      onSubmit={(e) => {
        e.preventDefault();
        if (busy) return;
        if (!current) void show();
        else if (chosen.length > 0) void save();
      }}
    >
      {error && <ApiErrorMessage error={error} />}
      <Field label={t("apis.url")} description={t("apis.url_hint")}>
        {(p) => <Input {...p} value={url} onChange={(e) => setUrl(e.target.value)} inputMode="url" autoComplete="off" spellCheck={false} />}
      </Field>
      {current && (
        <>
          <p className="text-sm text-fg-muted">{t("apis.previewed", { title: current.title, host: current.server_host })}</p>
          <Field label={t("apis.name")}>{(p) => <Input {...p} value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />}</Field>
          <fieldset className="grid gap-2">
            <legend className="text-sm font-medium text-fg">{t("apis.operations")}</legend>
            <p className="text-xs text-fg-muted">{t("apis.operations_hint")}</p>
            <ul className="grid max-h-72 gap-2 overflow-y-auto">
              {current.operations.map((op) => (
                <Operation
                  key={op.key}
                  method={op.method}
                  path={op.path}
                  summary={op.summary}
                  writes={op.effect !== "read"}
                  checked={picked.has(op.key) && op.importable}
                  disabled={!op.importable}
                  why={op.importable ? undefined : t("apis.not_importable")}
                  onChange={(on) => setPicked((s) => toggle(s, op.key, on))}
                />
              ))}
            </ul>
          </fieldset>
        </>
      )}
      <DialogFooter>
        <Button variant="secondary" onClick={onCancel}>
          {t("ds.cancel")}
        </Button>
        {current ? (
          <Button type="submit" disabled={!busy && chosen.length === 0} busy={busy} busyLabel={t("ds.busy.importing")}>
            {t("apis.submit")}
          </Button>
        ) : (
          <Button type="submit" disabled={!busy && !url.trim()} busy={busy} busyLabel={t("ds.busy.checking")}>
            {t("apis.preview")}
          </Button>
        )}
      </DialogFooter>
    </Form>
  );
}
