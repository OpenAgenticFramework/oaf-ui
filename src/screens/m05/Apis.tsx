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
 * **Each added API has a ⋯ menu** (oaf-ui#62), for whoever may add one: **Choose operations** reads its
 * description again (`previewOpenApiDocument`, the only source of the full list and of a fresh digest) and
 * sends the whole new list with that digest (`setOpenApiImportOperations`); an API from the catalogue cannot
 * be cut down (the service refuses it), so its menu offers **Add operations**, the Add dialog on that entry.
 * **Remove** asks first: nothing restores an import, and the service does not say who uses it.
 *
 * **The catalogue's one setting is whether the workspace offers an entry** (`updateApiCatalogueEntrySettings`),
 * a switch per entry under the added APIs, drawn only for `api_catalogue.manage` (admins): the catalogue's
 * answer does not say whether the reader is one.
 *
 * Loaded behind `lazy()`, and its words (`i18n/lazy/apis.json`) with the Connections page: the first
 * load is at its budget.
 */
import { useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Eye, Globe, Link2, ListChecks, Lock, MoreHorizontal, PencilLine, Plus, Trash2 } from "lucide-react";
import { Suspense, useId, useState } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi, useMyActions } from "../../api/react";
import type { components } from "../../api/schema";
import { cn } from "../../ds/cn";
import { Button } from "../../ds/components/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "../../ds/components/dialog";
import { Field, Form } from "../../ds/components/form";
import { Input } from "../../ds/components/input";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "../../ds/components/menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../ds/components/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../../ds/components/tabs";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Badge } from "../../ds/patterns/Badge";
import { CardGridEmpty } from "../../ds/patterns/CardGrid";
import { EmptyState } from "../../ds/patterns/EmptyState";
import { RouteFallback } from "../../ds/patterns/Loading";
import { useT } from "../../i18n";
import { ConfirmRemove, ConnectionList, ConnectionRow, RowWhen, hostOf } from "../connections/ConnectionList";
import { SectionHead } from "../connections/SectionHead";
import { PAGE, readAll, useConnections } from "./data";
import { ResultLine } from "./parts";

type Schemas = components["schemas"];
type Entry = Schemas["ApiCatalogueEntryDetail"];
type Preview = Schemas["OpenApiPreview"];
type Import = Schemas["OpenApiImport"];
type CatalogueEntry = Schemas["ApiCatalogueEntry"];

/** `createOpenApiImport`, `importApiFromCatalogue` and the previews (M05 B3, B4). */
export const IMPORT_MANAGE = "openapi_import.manage";
export const IMPORTS_KEY = ["m05", "openapi-imports"] as const;
/** `updateApiCatalogueEntrySettings` (admin and up); the catalogue lists entries that are off only to them. */
export const CATALOGUE_MANAGE = "api_catalogue.manage";
const CATALOGUE_KEY = ["m05", "api-catalogue"] as const;
const NO_CONNECTION = "none";

/** What is open over the list: Add (from a row, on its catalogue entry), an API's operations, or its removal. */
type Open = { kind: "add"; slug?: string; connection?: string | null } | { kind: "operations"; item: Import } | { kind: "remove"; item: Import };

export default function Apis() {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const actions = useMyActions();
  const imports = useSuspenseQuery({
    queryKey: IMPORTS_KEY,
    queryFn: () => readAll((cursor) => client.GET("/v1/openapi-imports", { params: { query: { limit: PAGE, cursor } } })),
  }).data;
  const mayManage = actions.has(IMPORT_MANAGE);
  const mayOffer = actions.has(CATALOGUE_MANAGE);
  // Read here only when something needs it: the admins' switches, or a row from the catalogue whose entry
  // may be off (its Add operations then says so instead of opening on another entry).
  const catalogue = useQuery({
    queryKey: CATALOGUE_KEY,
    queryFn: () => readAll((cursor) => client.GET("/v1/api-catalogue", { params: { query: { limit: PAGE, cursor } } })),
    enabled: mayOffer || (mayManage && imports.some((i) => i.catalogue_entry)),
  }).data;
  const [open, setOpen] = useState<Open | null>(null);
  const [notice, setNotice] = useState("");

  const add = mayManage ? (
    <Button onClick={() => setOpen({ kind: "add" })}>
      <Plus aria-hidden />
      {t("apis.add")}
    </Button>
  ) : null;
  const entryOff = (slug: string) => catalogue !== undefined && !catalogue.some((e) => e.slug === slug && e.enabled);

  const added = async (title: string, count: number) => {
    setOpen(null);
    await Promise.all([queryClient.invalidateQueries({ queryKey: IMPORTS_KEY }), queryClient.invalidateQueries({ queryKey: CATALOGUE_KEY })]);
    setNotice(t("apis.added", { title, count }));
  };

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
              side={
                mayManage && (
                  <Menu>
                    <MenuTrigger asChild>
                      <Button variant="ghost" size="icon" aria-label={t("apis.actions", { name: i.name })}>
                        <MoreHorizontal aria-hidden />
                      </Button>
                    </MenuTrigger>
                    <MenuContent align="end">
                      {i.catalogue_entry ? (
                        <MenuItem
                          disabledReason={entryOff(i.catalogue_entry) ? t("apis.turned_off_by_admin") : undefined}
                          onSelect={() => setOpen({ kind: "add", slug: i.catalogue_entry ?? undefined, connection: i.connection_id })}
                        >
                          <Plus aria-hidden />
                          {t("apis.add_operations")}…
                        </MenuItem>
                      ) : (
                        <MenuItem onSelect={() => setOpen({ kind: "operations", item: i })}>
                          <ListChecks aria-hidden />
                          {t("apis.choose_operations")}…
                        </MenuItem>
                      )}
                      <MenuSeparator />
                      <MenuItem onSelect={() => setOpen({ kind: "remove", item: i })}>
                        <Trash2 aria-hidden />
                        {t("apis.remove")}…
                      </MenuItem>
                    </MenuContent>
                  </Menu>
                )
              }
            />
          ))}
        </ConnectionList>
      )}
      {mayOffer && catalogue && catalogue.length > 0 && <CatalogueOffer entries={catalogue} />}
      {open?.kind === "add" && (
        <Dialog open onOpenChange={(o) => !o && setOpen(null)}>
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
                  <FromCatalogue initialSlug={open.slug} initialConnection={open.connection} onCancel={() => setOpen(null)} onDone={added} />
                </TabsContent>
                <TabsContent value="description">
                  <FromDescription onCancel={() => setOpen(null)} onDone={added} />
                </TabsContent>
              </Suspense>
            </Tabs>
          </DialogContent>
        </Dialog>
      )}
      {open?.kind === "operations" && (
        <Dialog open onOpenChange={(o) => !o && setOpen(null)}>
          <DialogContent>
            <ChooseOperations
              item={open.item}
              onCancel={() => setOpen(null)}
              onDone={async (count) => {
                setOpen(null);
                await queryClient.invalidateQueries({ queryKey: IMPORTS_KEY });
                setNotice(t("apis.operations_saved", { name: open.item.name, count }));
              }}
            />
          </DialogContent>
        </Dialog>
      )}
      {open?.kind === "remove" && (
        <Suspense fallback={null}>
          <RemoveApi
            item={open.item}
            onClose={() => setOpen(null)}
            onRemoved={async () => {
              setOpen(null);
              await Promise.all([queryClient.invalidateQueries({ queryKey: IMPORTS_KEY }), queryClient.invalidateQueries({ queryKey: CATALOGUE_KEY })]);
              setNotice(t("apis.removed", { name: open.item.name }));
            }}
          />
        </Suspense>
      )}
    </>
  );
}

/**
 * **Removing an API asks first** (`deleteOpenApiImport`): nothing restores it. It says what the service does:
 * its tools leave the list, versions already published keep theirs, and when it goes through a connection
 * their calls stop (a withdrawn import has no route). The service does not say who uses it, so neither can this.
 */
function RemoveApi({ item, onClose, onRemoved }: { item: Import; onClose(): void; onRemoved(): Promise<void> }) {
  const t = useT();
  const client = useApi();
  const connections = useConnections();
  const count = item.tools.length || item.operations.length;
  const connection = item.connection_id ? (connections.find((c) => c.id === item.connection_id)?.name ?? t("apis.this_connection")) : null;
  return (
    <ConfirmRemove
      title={t("apis.remove_title", { name: item.name })}
      body={connection ? t("apis.remove_body_connection", { count, connection }) : t("apis.remove_body", { count })}
      submit={t("apis.remove")}
      onClose={onClose}
      onConfirm={async () => {
        const { error, response } = await client.DELETE("/v1/openapi-imports/{openapi_import_id}", { params: { path: { openapi_import_id: item.id } } });
        if (!response.ok) throw error;
        await onRemoved();
      }}
    />
  );
}

/**
 * **Choose operations** of an API added from a description. The import keeps only what was picked, so the
 * description is read again (`previewOpenApiDocument`) for the whole list and a fresh `document_digest`;
 * saving sends the new list whole with it (`setOpenApiImportOperations`), so a description that changed in
 * between is refused rather than applied unseen. What is picked today starts checked, each change says so in
 * words, and an operation no longer in the description is said to go.
 */
function ChooseOperations({ item, onCancel, onDone }: { item: Import; onCancel(): void; onDone(count: number): void | Promise<void> }) {
  const t = useT();
  const client = useApi();
  const source = item.document_url ?? item.name;
  const preview = useQuery({
    queryKey: ["m05", "openapi-preview", item.id],
    queryFn: async () => {
      const { data, error } = await client.POST("/v1/openapi-imports/preview", {
        body: { document_url: item.document_url, document_file_id: item.document_file_id, connection_id: item.connection_id },
      });
      if (!data) throw error;
      return data;
    },
    retry: false,
    gcTime: 0,
  });
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const read = preview.data;
  const now = new Set(item.operations);
  const importable = new Set(read?.operations.filter((o) => o.importable).map((o) => o.key) ?? []);
  const chosen = new Set([...(picked ?? now)].filter((k) => importable.has(k)));
  const gone = read ? item.operations.filter((k) => !read.operations.some((o) => o.key === k)) : [];
  // Nothing is a change until the description has been read: before that, nothing is known to go.
  const adding = read ? [...chosen].filter((k) => !now.has(k)).length : 0;
  const removing = read ? item.operations.filter((k) => !chosen.has(k)).length : 0;
  const changed = adding + removing > 0;

  const save = async () => {
    if (!read) return;
    setBusy(true);
    setError(null);
    try {
      // In the description's order, as the preview lists them.
      const operations = read.operations.filter((o) => chosen.has(o.key)).map((o) => o.key);
      const { data, error: refused } = await client.PUT("/v1/openapi-imports/{openapi_import_id}/operations", {
        params: { path: { openapi_import_id: item.id } },
        body: { operations, expected_digest: read.document_digest },
      });
      if (!data) throw refused;
      await onDone(data.tool_count);
    } catch (thrown) {
      const body = asErrorBody(thrown);
      setError(body);
      // The description changed since it was read: read it again, so what is shown is what will be saved.
      if (body.error.code === "openapi_import.document_changed") void preview.refetch();
    } finally {
      setBusy(false);
    }
  };

  const summary = [adding > 0 && t("apis.to_add", { count: adding }), removing > 0 && t("apis.to_remove", { count: removing })].filter(Boolean).join(", ");

  return (
    <Form
      onSubmit={(e) => {
        e.preventDefault();
        if (read && changed && chosen.size > 0 && !busy) void save();
      }}
    >
      <DialogTitle>{t("apis.operations_of", { name: item.name })}</DialogTitle>
      {preview.isPending ? (
        <ResultLine tone="activity" text={t("apis.reading")} />
      ) : preview.isError ? (
        <>
          <ApiErrorMessage error={asErrorBody(preview.error)} />
          <DialogDescription className="wrap-anywhere">{t("apis.read_failed", { url: source })}</DialogDescription>
        </>
      ) : (
        <>
          <DialogDescription className="wrap-anywhere">{t("apis.read_again", { url: source })}</DialogDescription>
          {error && <ApiErrorMessage error={error} />}
          <fieldset className="grid gap-2">
            <legend className="sr-only">{t("apis.operations")}</legend>
            <ul className="grid max-h-72 gap-2 overflow-y-auto">
              {read!.operations.map((op) => (
                <Operation
                  key={op.key}
                  method={op.method}
                  path={op.path}
                  summary={op.summary}
                  writes={op.effect !== "read"}
                  checked={chosen.has(op.key)}
                  disabled={!op.importable}
                  why={op.importable ? undefined : t("apis.not_importable")}
                  change={chosen.has(op.key) && !now.has(op.key) ? t("apis.will_add") : !chosen.has(op.key) && now.has(op.key) ? t("apis.will_remove") : undefined}
                  onChange={(on) => setPicked(toggle(chosen, op.key, on))}
                />
              ))}
            </ul>
          </fieldset>
          {gone.length > 0 && <p className="text-sm text-fg-muted">{t("apis.gone", { count: gone.length })}</p>}
          <p className="text-xs text-fg-muted">{chosen.size === 0 ? t("apis.keep_one") : t("apis.versions_kept")}</p>
        </>
      )}
      <DialogFooter>
        {summary && (
          <p role="status" className="me-auto self-center text-sm text-fg-muted">
            {summary}
          </p>
        )}
        <Button variant="secondary" onClick={onCancel}>
          {t("ds.cancel")}
        </Button>
        {preview.isError ? (
          <Button onClick={() => void preview.refetch()} busy={preview.isFetching} busyLabel={t("ds.busy.loading")}>
            {t("ds.retry")}
          </Button>
        ) : (
          <Button type="submit" disabled={!busy && (!read || !changed || chosen.size === 0)} busy={busy} busyLabel={t("ds.busy.saving")}>
            {t("apis.save_operations")}
          </Button>
        )}
      </DialogFooter>
    </Form>
  );
}

/**
 * **Which catalogue entries the workspace offers** (admins): a switch per entry, in a list row as the HIG
 * draws one (`toggles.md`). The switch moves at once and settles on what the service answers: a refusal
 * puts it back and says why. Turning one off stops new additions only; what was added keeps running.
 */
function CatalogueOffer({ entries }: { entries: CatalogueEntry[] }) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const headingId = useId();
  const [moving, setMoving] = useState<Record<string, boolean>>({});
  const [notice, setNotice] = useState("");
  const [error, setError] = useState<ApiErrorBody | null>(null);

  const offer = async (entry: CatalogueEntry, enabled: boolean) => {
    setMoving((m) => ({ ...m, [entry.slug]: enabled }));
    setError(null);
    setNotice("");
    try {
      const { data, error: refused } = await client.PUT("/v1/api-catalogue/{slug}/settings", { params: { path: { slug: entry.slug } }, body: { enabled } });
      if (!data) throw refused;
      await queryClient.invalidateQueries({ queryKey: CATALOGUE_KEY });
      setNotice(t(enabled ? "apis.turned_on" : "apis.turned_off", { title: entry.title }));
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setMoving((m) => Object.fromEntries(Object.entries(m).filter(([slug]) => slug !== entry.slug)));
    }
  };

  return (
    <section aria-labelledby={headingId} className="grid gap-stack-md">
      <div className="grid gap-stack-xs">
        <h2 id={headingId} className="oaf-plate justify-self-start text-title font-semibold text-fg">
          {t("apis.catalogue_title")}
        </h2>
        <p className="oaf-plate max-w-prose justify-self-start text-ui text-fg-muted">{t("apis.catalogue_intro")}</p>
      </div>
      <ResultLine text={notice} />
      {error && <ApiErrorMessage error={error} />}
      <ConnectionList label={t("apis.catalogue_title")}>
        {entries.map((e) => {
          const on = moving[e.slug] ?? e.enabled;
          return (
            <ConnectionRow
              key={e.slug}
              title={e.title}
              meta={`${e.server_host} · ${on ? (e.imports.length > 0 ? t("apis.already_added") : t("apis.not_added_yet")) : t("apis.off_note")}`}
              state={null}
              side={
                // The native `role="switch"` checkbox, drawn as a switch (the approved mockup; `toggles.md`: a switch in
                // a list row). The knob moves, so the state is not in the colour alone: on, `fg-on-accent` on the accent
                // (6.7:1 light, 7.6:1 dark); off, white ringed in `border-strong` on the inset. No coloured border.
                <label className="relative inline-flex min-h-target min-w-target cursor-pointer items-center justify-end">
                  <input
                    type="checkbox"
                    role="switch"
                    className="peer absolute inset-0 m-0 cursor-pointer appearance-none opacity-0 disabled:cursor-progress"
                    checked={on}
                    disabled={e.slug in moving}
                    aria-label={t("apis.offer", { title: e.title })}
                    onChange={(ev) => void offer(e, ev.target.checked)}
                  />
                  <span
                    aria-hidden
                    className={cn(
                      "relative h-6 w-10 shrink-0 rounded-full border transition-colors duration-fast peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus motion-reduce:transition-none",
                      on ? "border-transparent bg-accent" : "border-border-strong bg-inset",
                    )}
                  >
                    <span
                      className={cn(
                        "absolute top-0.5 left-0.5 size-[18px] rounded-full transition-transform duration-fast motion-reduce:transition-none",
                        on ? "translate-x-4 bg-fg-on-accent" : "bg-[var(--oaf-ref-gray-0)] ring-1 ring-border-strong",
                      )}
                    />
                  </span>
                </label>
              }
            />
          );
        })}
      </ConnectionList>
      <p className="oaf-plate justify-self-start text-xs text-fg-muted">{t("apis.admins_only")}</p>
    </section>
  );
}

interface Done {
  onDone(title: string, count: number): void | Promise<void>;
  onCancel(): void;
}

/** One operation as a checkbox: its method, path and summary, and why it cannot be picked. */
function Operation(props: { method: string; path: string; summary?: string | null; writes: boolean; checked: boolean; disabled: boolean; why?: string; change?: string; onChange(on: boolean): void }) {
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
            {/* A change from what the API has today, in words (not a colour): "Will be added", "Will be removed". */}
            {props.change && <span className="text-xs font-semibold text-fg">{props.change}</span>}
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

function FromCatalogue({ onDone, onCancel, initialSlug, initialConnection }: Done & { initialSlug?: string; initialConnection?: string | null }) {
  const t = useT();
  const client = useApi();
  const entries = useSuspenseQuery({
    queryKey: CATALOGUE_KEY,
    queryFn: () => readAll((cursor) => client.GET("/v1/api-catalogue", { params: { query: { limit: PAGE, cursor } } })),
  }).data.filter((e) => e.enabled);
  const [slug, setSlug] = useState((entries.some((e) => e.slug === initialSlug) ? initialSlug : entries[0]?.slug) ?? "");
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
        <EntryForm key={slug} slug={slug} initialConnection={slug === initialSlug ? initialConnection : null} onDone={onDone} onCancel={onCancel} />
      </Suspense>
    </div>
  );
}

function EntryForm({ slug, initialConnection, onDone, onCancel }: Done & { slug: string; initialConnection?: string | null }) {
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
  const [connection, setConnection] = useState(initialConnection && usable.some((c) => c.id === initialConnection) ? initialConnection : NO_CONNECTION);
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
