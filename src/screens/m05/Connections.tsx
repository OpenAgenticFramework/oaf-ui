// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The Connections page by address (Phase 3 Task 2g): AI providers (P1-30, unchanged), the
 * workspace's connections to other services, MCP servers, OAuth apps and extensions.
 *
 * The services section lists what the person may **read** (`listConnections` answers only that,
 * M01's `filter_authorized`), each with its status as an icon and a label: `ok`, `needs_attention`
 * with **Reconnect**, `untested`.
 *
 * **What is offered is a hint; the server decides every call.** Changing a connection is offered to
 * its creator and to an admin (`connection.manage`, and `secret_hosts` is the creator's or an
 * admin's, R29). A connection somebody else created and shared with a builder shows that they can
 * use it, and none of its settings or controls (oaf-ui#13 ruling 2). An admin is recognised by
 * `connection.enters_box`, the admin-only M05 action `listRoles` reports for their role.
 */
import { redirect } from "../../shell/router";
import { CircleAlert, Plus, RefreshCw, Settings2, Users } from "lucide-react";
import { Suspense, useState } from "react";
import { lazyRoute } from "../../lazyRoute";
import { useMyActions } from "../../api/react";
import { Button } from "../../ds/components/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "../../ds/components/dialog";
import { Field } from "../../ds/components/form";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../ds/components/select";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "../../ds/components/table";
import { Badge } from "../../ds/patterns/Badge";
import { EmptyState } from "../../ds/patterns/EmptyState";
import { useT } from "../../i18n";
import { ConnectionsFrame, type ConnectionsSection } from "../connections/ConnectionsFrame";
import Providers from "../connections/Providers";
import { ConnectionDetail } from "./ConnectionDetail";
import { ConnectionSetup } from "./ConnectionSetup";
import { CONNECTION_MANAGE, ConnectionStatus, When, useMayManage } from "./parts";
import { useConnectionKinds, useConnections, type Connection } from "./data";
import { waitsForRequests } from "./requestRules";
import Extensions from "./Extensions";
import McpServers from "./McpServers";
import OAuthApps from "./OAuthApps";

// Its own chunk, loaded when the section opens (OpenAgenticFramework#598).
const Apis = lazyRoute(() => import("./Apis"));


const SECTION_OF: Record<string, ConnectionsSection> = {
  "/connections/services": "services",
  "/connections/mcp": "mcp",
  "/connections/apis": "apis",
  "/connections/oauth-apps": "oauth_apps",
  "/connections/extensions": "extensions",
};

/** One service connection's page: `/connections/services/<id>` (OpenAgenticFramework#671 slice 1c). */
const SERVICE_PAGE = /^\/connections\/services\/([^/]+)$/;

/** The id in a connection page's address; one that does not decode names nothing, and opens nothing. */
function pageId(segment: string): string | null {
  try {
    return decodeURIComponent(segment);
  } catch {
    return null;
  }
}

/** The Connections page for `path` (`/connections` and the section addresses under it). */
export default function Connections({ path }: { path: string }) {
  const actions = useMyActions();
  const page = SERVICE_PAGE.exec(path);
  const section = page ? "services" : (SECTION_OF[path] ?? "providers");
  if (section === "providers" || (section === "oauth_apps" && !actions.has("oauth_app.manage"))) return <Providers />;
  return (
    <ConnectionsFrame current={section}>
      <Suspense fallback={null}>
        {section === "services" && <Services key={page?.[1] ?? ""} openId={page ? pageId(page[1]) : null} />}
        {section === "mcp" && <McpServers />}
        {section === "apis" && <Apis />}
        {section === "oauth_apps" && <OAuthApps />}
        {section === "extensions" && <Extensions />}
      </Suspense>
    </ConnectionsFrame>
  );
}

type Open = { at: "add" } | { at: "detail"; id: string } | { at: "reconnect"; connection: Connection };

function Services({ openId }: { openId: string | null }) {
  const t = useT();
  const actions = useMyActions();
  const connections = useConnections();
  const mayManage = useMayManage();
  // A connection's own address opens its page; closing it goes back to the list's address.
  const [open, setOpenState] = useState<Open | null>(openId ? { at: "detail", id: openId } : null);
  const setOpen = (next: Open | null) => {
    setOpenState(next);
    if (next === null && openId !== null) redirect("/connections/services");
  };
  const [notice, setNotice] = useState("");

  const finished = (connection: Connection) => {
    setOpen(null);
    setNotice(t(waitsForRequests(connection) ? "connection_limits.ready" : "connections.services.ready", { name: connection.name }));
  };

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="mr-auto text-base font-semibold text-fg">{t("connections.section.services")}</h2>
        {actions.has(CONNECTION_MANAGE) && (
          <Button onClick={() => setOpen({ at: "add" })}>
            <Plus aria-hidden />
            {t("connections.services.add")}
          </Button>
        )}
      </div>
      <p role="status" className="text-sm text-fg-muted empty:hidden">
        {notice}
      </p>
      {connections.length === 0 ? (
        <EmptyState titleKey="connections.services.empty_title" bodyKey="connections.services.empty_body" offerAssistant />
      ) : (
        <Table>
          <TableCaption>{t("connections.services.caption")}</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead>{t("connections.services.column_name")}</TableHead>
              <TableHead>{t("connections.services.column_kind")}</TableHead>
              <TableHead>{t("connections.services.column_status")}</TableHead>
              <TableHead>{t("connections.services.column_tested")}</TableHead>
              <TableHead className="sr-only">{t("connections.services.column_actions")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {connections.map((c) => {
              const manage = mayManage(c);
              return (
                <TableRow key={c.id}>
                  <TableCell className="min-w-32 font-medium wrap-anywhere">{c.name}</TableCell>
                  <TableCell>{t(`connections.kind.${c.kind}`, { defaultValue: c.kind })}</TableCell>
                  <TableCell>
                    <span className="flex flex-wrap gap-1.5">
                      <ConnectionStatus status={c.status} />
                      {manage && waitsForRequests(c) && (
                        <Badge tone="neutral" icon={CircleAlert}>
                          {t("connection_limits.badge")}
                        </Badge>
                      )}
                    </span>
                  </TableCell>
                  <TableCell>
                    <When at={c.last_tested_at} />
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex flex-wrap justify-end gap-2">
                      {manage && c.status === "needs_attention" && (
                        // The name is the row's own first cell: in the button it ran out of its box when it was long.
                        <Button size="sm" aria-label={t("connections.services.reconnect", { name: c.name })} onClick={() => setOpen({ at: "reconnect", connection: c })}>
                          <RefreshCw aria-hidden />
                          {t("connections.detail.reconnect")}
                        </Button>
                      )}
                      {manage ? (
                        <Button size="sm" variant="secondary" aria-label={t("connections.services.settings", { name: c.name })} onClick={() => setOpen({ at: "detail", id: c.id })}>
                          <Settings2 aria-hidden />
                          {t("connection_limits.row_settings")}
                        </Button>
                      ) : (
                        <Badge tone="neutral" icon={Users}>
                          {t("connections.services.shared_use")}
                        </Badge>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}

      {open?.at === "add" && (
        <Dialog open onOpenChange={(o) => !o && setOpen(null)}>
          <DialogContent>
            <DialogTitle>{t("connections.services.add")}</DialogTitle>
            <DialogDescription>{t("connections.services.add_body")}</DialogDescription>
            <Suspense fallback={null}>
              <AddConnection onDone={finished} onCancel={() => setOpen(null)} />
            </Suspense>
          </DialogContent>
        </Dialog>
      )}
      {open?.at === "reconnect" && (
        <Dialog open onOpenChange={(o) => !o && setOpen(null)}>
          <DialogContent>
            <DialogTitle className="sr-only">{t("connections.services.reconnect", { name: open.connection.name })}</DialogTitle>
            <Suspense fallback={null}>
              <ConnectionSetup kind={open.connection.kind} connection={open.connection} onDone={finished} onCancel={() => setOpen(null)} />
            </Suspense>
          </DialogContent>
        </Dialog>
      )}
      {open?.at === "detail" && (
        <ConnectionDetail
          connectionId={open.id}
          onClose={() => setOpen(null)}
          onRemoved={(name) => {
            setOpen(null);
            setNotice(t("connections.detail.removed", { name }));
          }}
        />
      )}
    </>
  );
}

/** Pick a kind, then set it up. */
function AddConnection({ onDone, onCancel }: { onDone(c: Connection): void; onCancel(): void }) {
  const t = useT();
  const kinds = useConnectionKinds();
  const [kind, setKind] = useState<string | null>(null);
  if (kind) return <ConnectionSetup key={kind} kind={kind} onDone={onDone} onCancel={() => setKind(null)} />;
  return (
    <div className="grid gap-4">
      <Field label={t("connections.services.kind")} description={t("connections.services.kind_hint")}>
        {(p) => (
          <Select onValueChange={setKind}>
            <SelectTrigger id={p.id} aria-describedby={p["aria-describedby"]}>
              <SelectValue placeholder={t("connections.services.kind_placeholder")} />
            </SelectTrigger>
            <SelectContent>
              {kinds.map((k) => (
                <SelectItem key={k.kind} value={k.kind}>
                  {t(`connections.kind.${k.kind}`, { defaultValue: k.kind })}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </Field>
      <div className="flex justify-end">
        <Button variant="secondary" onClick={onCancel}>
          {t("ds.cancel")}
        </Button>
      </div>
    </div>
  );
}

