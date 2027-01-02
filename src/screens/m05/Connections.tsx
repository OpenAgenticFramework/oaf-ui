// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The Connections page by address (Phase 3 Task 2g): AI providers (P1-30, unchanged), the
 * workspace's connections to other services, MCP servers, OAuth apps and extensions.
 *
 * The services section lists what the person may **read** (`listConnections` answers only that,
 * M01's `filter_authorized`), each with its status as an icon and a label: `ok`, `needs_attention`
 * with **Reconnect** as the row's action (a secondary with the warning icon: the section's Add is the
 * one primary, mockup V4, oaf-ui#132), `untested`. Every other row's action is its Settings page.
 *
 * **What is offered is a hint; the server decides every call.** Changing a connection is offered to
 * its creator and to an admin (`connection.manage`, and `secret_hosts` is the creator's or an
 * admin's, R29). A connection somebody else created and shared with a builder shows that they can
 * use it, and none of its settings or controls (oaf-ui#13 ruling 2). An admin is recognised by
 * `connection.enters_box`, the admin-only M05 action `listRoles` reports for their role.
 */
import { Info, Plus, TriangleAlert, Users } from "lucide-react";
import { Suspense, useState } from "react";
import { lazyRoute } from "../../lazyRoute";
import { useMyActions } from "../../api/react";
import { Button } from "../../ds/components/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "../../ds/components/dialog";
import { Field } from "../../ds/components/form";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../ds/components/select";
import { Badge } from "../../ds/patterns/Badge";
import { CardGridEmpty } from "../../ds/patterns/CardGrid";
import { EmptyState } from "../../ds/patterns/EmptyState";
import { RouteFallback } from "../../ds/patterns/Loading";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import connectionsScreenWords from "../../i18n/lazy/connectionsScreen.json";
import NotFoundPage from "../../shell/Blocked";
import { Link } from "../../shell/router";
import { ConnectionList, ConnectionRow, RowWhen } from "../connections/ConnectionList";
import { ConnectionsFrame, type ConnectionsSection } from "../connections/ConnectionsFrame";
import { SectionHead } from "../connections/SectionHead";
import Providers from "../connections/Providers";
import { ConnectionSetup } from "./ConnectionSetup";
import { CONNECTION_MANAGE, ConnectionStatus, ResultLine, useMayManage, type ResultTone } from "./parts";
import { connectionPage, useConnectionKinds, useConnections, type Connection } from "./data";
import { waitsForRequests } from "./requestRules";
import Extensions from "./Extensions";
import McpServers from "./McpServers";
import OAuthApps from "./OAuthApps";

addCatalogue(connectionsScreenWords);

// Its own chunk, loaded when the section opens (OpenAgenticFramework#598).
const Apis = lazyRoute(() => import("./Apis"));
// One connection's page, its own chunk too (oaf-ui#103).
const ConnectionPage = lazyRoute(() => import("./ConnectionPage"));


const SECTION_OF: Record<string, ConnectionsSection> = {
  "/connections/services": "services",
  "/connections/mcp": "mcp",
  "/connections/apis": "apis",
  "/connections/oauth-apps": "oauth_apps",
  "/connections/extensions": "extensions",
};

/**
 * One service connection's page: `/connections/services/<id>` (OpenAgenticFramework#671 slice 1c). A
 * page of its own since oaf-ui#103, with its own heading and a link back to the list; it was a modal
 * over the list before (decision 20: settings are not a modal).
 */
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
  if (page) {
    return (
      <Suspense fallback={<RouteFallback />}>
        <ConnectionPage key={page[1]} connectionId={pageId(page[1])} />
      </Suspense>
    );
  }
  // `/connections` is AI providers. An address under it that names no section leads nowhere (oaf-ui#164); a
  // section this person may not open (OAuth apps without `oauth_app.manage`) still falls back to providers.
  const section = path === "/connections" ? "providers" : SECTION_OF[path];
  if (!section) return <NotFoundPage path={path} />;
  if (section === "providers" || (section === "oauth_apps" && !actions.has("oauth_app.manage"))) return <Providers />;
  return (
    <ConnectionsFrame current={section}>
      <Suspense fallback={<RouteFallback />}>
        {section === "services" && <Services />}
        {section === "mcp" && <McpServers />}
        {section === "apis" && <Apis />}
        {section === "oauth_apps" && <OAuthApps />}
        {section === "extensions" && <Extensions />}
      </Suspense>
    </ConnectionsFrame>
  );
}

type Open = { at: "add" } | { at: "reconnect"; connection: Connection };

function Services() {
  const t = useT();
  const actions = useMyActions();
  const connections = useConnections();
  const mayManage = useMayManage();
  const [open, setOpen] = useState<Open | null>(null);
  const [notice, setNotice] = useState<{ text: string; tone: ResultTone }>({ text: "", tone: "success" });

  const finished = (connection: Connection) => {
    setOpen(null);
    // Saved but usable by nothing until its requests are chosen: a warning, with what to do next.
    const waits = waitsForRequests(connection);
    setNotice({ text: t(waits ? "connection_limits.ready" : "connections.services.ready", { name: connection.name }), tone: waits ? "warning" : "success" });
  };

  const add = actions.has(CONNECTION_MANAGE) ? (
    <Button onClick={() => setOpen({ at: "add" })}>
      <Plus aria-hidden />
      {t("connections.services.add")}
    </Button>
  ) : null;

  return (
    <>
      {/* One primary: the section's Add, in the empty state while there is nothing to list. */}
      <SectionHead
        title={t("connections.section.services")}
        intro={connections.length > 0 ? t("connections.list.services_body") : undefined}
        action={connections.length > 0 ? add : null}
      />
      <ResultLine tone={notice.tone} text={notice.text} />
      {connections.length === 0 ? (
        <CardGridEmpty>
          <EmptyState illustration="connections" titleKey="connections.services.empty_title" bodyKey="connections.services.empty_body" offerAssistant action={add} />
        </CardGridEmpty>
      ) : (
        <ConnectionList label={t("connections.section.services")}>
          {connections.map((c) => {
            const manage = mayManage(c);
            const attention = manage && c.status === "needs_attention";
            return (
              <ConnectionRow
                key={c.id}
                title={
                  manage ? (
                    // The name opens its settings page too, as the row's Settings does.
                    <Link href={connectionPage(c.id)} className="text-fg underline-offset-4 hover:underline">
                      {c.name}
                    </Link>
                  ) : (
                    c.name
                  )
                }
                meta={t(`connections.kind.${c.kind}`, { defaultValue: c.kind })}
                state={
                  <>
                    <ConnectionStatus status={c.status} />
                    {manage && waitsForRequests(c) && (
                      <Badge tone="neutral" icon={Info}>
                        {t("connection_limits.badge")}
                      </Badge>
                    )}
                    {!manage && (
                      <Badge tone="neutral" icon={Users}>
                        {t("connections.services.shared_use")}
                      </Badge>
                    )}
                  </>
                }
                when={<RowWhen at={c.last_used_at} doneKey="connections.list.used" neverKey="connections.list.never_used" />}
                side={
                  attention ? (
                    // What needs doing is the row's action: a secondary with the warning icon, so the
                    // section's Add stays the one primary. The name is the row's own first cell.
                    <Button size="sm" variant="secondary" aria-label={t("connections.services.reconnect", { name: c.name })} onClick={() => setOpen({ at: "reconnect", connection: c })}>
                      <TriangleAlert aria-hidden />
                      {t("connections.detail.reconnect")}
                    </Button>
                  ) : manage ? (
                    // A link: the settings are the connection's own page, and open in a new tab too.
                    <Button asChild size="sm" variant="ghost">
                      <Link href={connectionPage(c.id)} aria-label={t("connections.services.settings", { name: c.name })}>
                        {t("connection_limits.row_settings")}
                      </Link>
                    </Button>
                  ) : null
                }
              />
            );
          })}
        </ConnectionList>
      )}

      {open?.at === "add" && (
        <Dialog open onOpenChange={(o) => !o && setOpen(null)}>
          <DialogContent>
            <DialogTitle>{t("connections.services.add")}</DialogTitle>
            <DialogDescription>{t("connections.services.add_body")}</DialogDescription>
            <Suspense fallback={<RouteFallback />}>
              <AddConnection onDone={finished} onCancel={() => setOpen(null)} />
            </Suspense>
          </DialogContent>
        </Dialog>
      )}
      {open?.at === "reconnect" && (
        <Dialog open onOpenChange={(o) => !o && setOpen(null)}>
          <DialogContent>
            <DialogTitle className="sr-only">{t("connections.services.reconnect", { name: open.connection.name })}</DialogTitle>
            <Suspense fallback={<RouteFallback />}>
              <ConnectionSetup kind={open.connection.kind} connection={open.connection} onDone={finished} onCancel={() => setOpen(null)} />
            </Suspense>
          </DialogContent>
        </Dialog>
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

