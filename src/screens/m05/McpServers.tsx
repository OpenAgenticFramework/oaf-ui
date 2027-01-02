// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * MCP servers (Phase 3 Task 2g, M05 section 3): register one, see the tools it imported, refresh it.
 *
 * **Every imported tool asks for approval unless the builder said it only reads** (P3S-5, C80): an
 * MCP tool is `write_act` unless it is named in `read_tools` at registration, and MCP's own
 * annotations never decide it. `registerMcpServer` is the only call that takes that list, so the
 * picker is part of the registration form: the builder names the tools that only read, one per line
 * (oaf-ui#13 ruling 3). After the import each tool is listed with the effect it was given, so a
 * wrong guess is visible at once.
 *
 * Each server is a row (oaf-ui#132): its name, its address and how many tools it brought, its import
 * state, Refresh and Remove… in its ⋯ (removing asks first), and its tools folded under it.
 *
 * A refused address, a DNS failure and a timeout are all `mcp_server.unreachable` (the endpoint is
 * no oracle for what the platform can reach), so this screen says only that.
 */
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { CircleAlert, CircleCheck, Eye, MoreHorizontal, PencilLine, Plus, RefreshCw, Trash2 } from "lucide-react";
import { Suspense, useState } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi, useMyActions } from "../../api/react";
import { Button } from "../../ds/components/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "../../ds/components/dialog";
import { Field, Form } from "../../ds/components/form";
import { Input, Textarea } from "../../ds/components/input";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "../../ds/components/menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../ds/components/select";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Badge } from "../../ds/patterns/Badge";
import { Disclosure } from "../../ds/patterns/Disclosure";
import { CardGridEmpty } from "../../ds/patterns/CardGrid";
import { EmptyState } from "../../ds/patterns/EmptyState";
import { RouteFallback } from "../../ds/patterns/Loading";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import mcpWords from "../../i18n/lazy/mcpServers.json";
import connectionsScreenWords from "../../i18n/lazy/connectionsScreen.json";
import { ConfirmRemove, ConnectionList, ConnectionRow, RowWhen, hostOf } from "../connections/ConnectionList";
import { SectionHead } from "../connections/SectionHead";
import { ResultLine, type ResultTone } from "./parts";
import { CONNECTIONS_KEY, MCP_KEY, MCP_TOOLS_KEY, PAGE, readAll, useConnections, type McpServer } from "./data";

// Its words load with this (lazily loaded) section, not with the first load (OpenAgenticFramework#598).
addCatalogue(mcpWords);
addCatalogue(connectionsScreenWords);

const MANAGE = "mcp_server.manage";
/** While a server is still importing its tools, the list is read again this often, so "Importing" ends by itself (F-009). */
export const IMPORTING_POLL_MS = 3000;
const NO_CONNECTION = "none";

export default function McpServers() {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const actions = useMyActions();
  const servers = useSuspenseQuery({
    queryKey: MCP_KEY,
    queryFn: () => readAll((cursor) => client.GET("/v1/mcp-servers", { params: { query: { limit: PAGE, cursor } } })),
    refetchInterval: (query) => (query.state.data?.some((s) => s.status === "importing") ? IMPORTING_POLL_MS : false),
  }).data;
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<McpServer | null>(null);
  const [notice, setNotice] = useState<{ text: string; tone: ResultTone }>({ text: "", tone: "success" });
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const mayManage = actions.has(MANAGE);

  const reload = () => Promise.all([queryClient.invalidateQueries({ queryKey: MCP_KEY }), queryClient.invalidateQueries({ queryKey: MCP_TOOLS_KEY })]);

  const refresh = async (server: McpServer) => {
    setError(null);
    setNotice({ text: t("ds.busy.updating"), tone: "activity" });
    try {
      const { data, error: refused } = await client.POST("/v1/mcp-servers/{mcp_server_id}/refresh", { params: { path: { mcp_server_id: server.id } } });
      if (!data) throw refused;
      await reload();
      setNotice({ text: t("connections.mcp.refreshed", { name: server.name, count: data.new_versions.length }), tone: "success" });
    } catch (thrown) {
      setNotice({ text: "", tone: "success" });
      setError(asErrorBody(thrown));
    }
  };

  const remove = async (server: McpServer) => {
    const { response, error: refused } = await client.DELETE("/v1/mcp-servers/{mcp_server_id}", { params: { path: { mcp_server_id: server.id } } });
    if (!response.ok) throw refused;
    setRemoving(null);
    await reload();
    setNotice({ text: t("connections.mcp.removed", { name: server.name }), tone: "success" });
  };

  const add = mayManage ? (
    <Button onClick={() => setAdding(true)}>
      <Plus aria-hidden />
      {t("connections.mcp.add")}
    </Button>
  ) : null;

  return (
    <>
      {/* One primary: the section's Add, in the empty state while there is nothing to list. */}
      <SectionHead title={t("connections.section.mcp")} action={servers.length > 0 ? add : null} />
      <ResultLine tone={notice.tone} text={notice.text} />
      {error && <ApiErrorMessage error={error} />}
      {servers.length === 0 ? (
        <CardGridEmpty>
          <EmptyState illustration="connections" titleKey="connections.mcp.empty_title" bodyKey="connections.mcp.empty_body" offerAssistant action={add} />
        </CardGridEmpty>
      ) : (
        <ConnectionList label={t("connections.section.mcp")}>
          {servers.map((s) => (
            <ConnectionRow
              key={s.id}
              title={s.name}
              meta={t("connections.list.mcp_meta", { host: hostOf(s.url), count: s.tool_count })}
              state={<ServerStatus status={s.status} />}
              when={<RowWhen at={s.updated_at} doneKey="connections.list.imported" neverKey="connections.list.never_used" />}
              side={
                mayManage && (
                  <Menu>
                    <MenuTrigger asChild>
                      <Button variant="ghost" size="icon" aria-label={t("connections.list.actions", { name: s.name })}>
                        <MoreHorizontal aria-hidden />
                      </Button>
                    </MenuTrigger>
                    <MenuContent align="end">
                      <MenuItem onSelect={() => void refresh(s)}>
                        <RefreshCw aria-hidden />
                        {t("connections.list.refresh")}
                      </MenuItem>
                      <MenuSeparator />
                      <MenuItem onSelect={() => setRemoving(s)}>
                        <Trash2 aria-hidden />
                        {t("connections.list.remove")}
                      </MenuItem>
                    </MenuContent>
                  </Menu>
                )
              }
              below={
                // What it brought, each tool with the effect it was given, folded: a wrong guess is one
                // click away rather than a wall of chips on every row.
                <Disclosure
                  bare
                  className="text-sm"
                  // As on Extensions (oaf-ui#468, #475): on a 320 px phone at 200 % text one word of the summary
                  // ("Herramientas") is wider than the row beside the chevron, so a word too long for the line breaks,
                  // hyphenated where the browser can; at the default size every word fits and nothing moves.
                  summary={<span className="min-w-0 hyphens-auto wrap-anywhere">{t("connections.mcp.tools_of", { name: s.name })}</span>}
                >
                  <Suspense fallback={<RouteFallback />}>
                    <ImportedTools server={s} />
                  </Suspense>
                </Disclosure>
              }
            />
          ))}
        </ConnectionList>
      )}
      {removing && (
        <ConfirmRemove
          title={t("connections.list.remove_title", { name: removing.name })}
          body={t("connections.list.mcp_remove_body")}
          submit={t("connections.list.mcp_remove_submit")}
          onConfirm={() => remove(removing)}
          onClose={() => setRemoving(null)}
        />
      )}
      {adding && (
        <Dialog open onOpenChange={(o) => !o && setAdding(false)}>
          <DialogContent>
            <Suspense fallback={<RouteFallback />}>
              <RegisterForm
                onCancel={() => setAdding(false)}
                onDone={async (server) => {
                  setAdding(false);
                  await reload();
                  setNotice({ text: t("connections.mcp.added", { name: server.name, count: server.tool_count }), tone: "success" });
                }}
              />
            </Suspense>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}

function ServerStatus({ status }: { status: McpServer["status"] }) {
  const t = useT();
  if (status === "ok")
    return (
      <Badge tone="ok" icon={CircleCheck}>
        {t("connections.mcp.status_ok")}
      </Badge>
    );
  if (status === "failed")
    return (
      <Badge tone="danger" icon={CircleAlert}>
        {t("connections.mcp.status_failed")}
      </Badge>
    );
  // Still importing its tools: the activity tone, its spinner turning (a still spinner under reduced motion).
  return <Badge tone="activity">{t("connections.mcp.status_importing")}</Badge>;
}

/** The tools this server imported, each with the effect it was given. */
function ImportedTools({ server }: { server: McpServer }) {
  const t = useT();
  const client = useApi();
  const tools = useSuspenseQuery({
    queryKey: [...MCP_TOOLS_KEY, server.id, server.current_snapshot_id],
    queryFn: async () => {
      const all = await readAll((cursor) => client.GET("/v1/tools", { params: { query: { source: "mcp", limit: PAGE, cursor } } }));
      return all.filter((tool) => tool.tool_id.startsWith(`${server.id}.`));
    },
  }).data;
  if (tools.length === 0) return <p className="text-sm text-fg-muted">{t("connections.mcp.no_tools")}</p>;
  return (
    <ul aria-label={t("connections.mcp.tools_of", { name: server.name })} className="flex flex-wrap gap-2">
      {tools.map((tool) => (
        // Never wider than the row: at 200 % text the effect wraps under the tool name, and a long name breaks.
        <li key={tool.tool_id} className="flex max-w-full flex-wrap items-center gap-inline-xs rounded-md border border-border px-2 py-1 text-xs">
          <span className="min-w-0 font-mono wrap-anywhere">{tool.name}</span>
          {tool.effect === "read" ? (
            <Badge tone="ok" icon={Eye}>
              {t("connections.mcp.effect_read")}
            </Badge>
          ) : (
            <Badge tone="neutral" icon={PencilLine}>
              {t("connections.mcp.effect_write")}
            </Badge>
          )}
        </li>
      ))}
    </ul>
  );
}

function RegisterForm({ onDone, onCancel }: { onDone(server: McpServer): void; onCancel(): void }) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const connections = useConnections();
  const [name, setName] = useState("");
  const [url, setUrl] = useState("https://");
  const [connection, setConnection] = useState(NO_CONNECTION);
  const [reads, setReads] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const readTools = [...new Set(reads.split(/[\n,]/).map((s) => s.trim()).filter(Boolean))];
  const ready = name.trim() !== "" && url.trim() !== "";

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const { data, error: refused } = await client.POST("/v1/mcp-servers", {
        body: { name: name.trim(), url: url.trim(), connection_id: connection === NO_CONNECTION ? null : connection, read_tools: readTools },
      });
      if (!data) throw refused;
      await queryClient.invalidateQueries({ queryKey: CONNECTIONS_KEY });
      onDone(data);
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <DialogTitle>{t("connections.mcp.add")}</DialogTitle>
      <DialogDescription>{t("connections.mcp.add_body")}</DialogDescription>
      {error && <ApiErrorMessage error={error} />}
      <Form
        onSubmit={(e) => {
          e.preventDefault();
          if (ready && !busy) void save();
        }}
      >
        <Field label={t("connections.mcp.name")}>{(p) => <Input {...p} value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" autoFocus />}</Field>
        <Field label={t("connections.mcp.url")} description={t("connections.mcp.url_hint")}>
          {(p) => <Input {...p} value={url} onChange={(e) => setUrl(e.target.value)} inputMode="url" autoComplete="off" spellCheck={false} />}
        </Field>
        <Field label={t("connections.mcp.connection")} description={t("connections.mcp.connection_hint")}>
          {(p) => (
            <Select value={connection} onValueChange={setConnection}>
              <SelectTrigger id={p.id} aria-describedby={p["aria-describedby"]}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_CONNECTION}>{t("connections.mcp.no_connection")}</SelectItem>
                {connections.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
        <Field label={t("connections.mcp.read_tools")} description={t("connections.mcp.read_tools_hint")}>
          {(p) => <Textarea {...p} rows={3} value={reads} onChange={(e) => setReads(e.target.value)} spellCheck={false} />}
        </Field>
        <DialogFooter>
          <Button variant="secondary" onClick={onCancel}>
            {t("ds.cancel")}
          </Button>
          <Button type="submit" disabled={!busy && !ready} busy={busy} busyLabel={t("ds.busy.importing")}>
            {t("connections.mcp.add_submit")}
          </Button>
        </DialogFooter>
      </Form>
    </>
  );
}
