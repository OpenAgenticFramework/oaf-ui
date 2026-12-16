// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** Small pieces the M05 screens share: a connection's status, a time, and who may change one. */
import { CircleCheck, CircleDashed, TriangleAlert } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useMe, useMyActions } from "../../api/react";
import { Badge } from "../../ds/patterns/Badge";
import { useT } from "../../i18n";
import type { Connection } from "./data";

export const CONNECTION_MANAGE = "connection.manage";
export const ENTERS_BOX = "connection.enters_box";

/** May the viewer change `connection`? A hint from their role and the creator; never the check. */
export function useMayManage(): (connection: Connection) => boolean {
  const actions = useMyActions();
  const me = useMe();
  return (connection) => actions.has(CONNECTION_MANAGE) && (connection.created_by === me.user_id || actions.has(ENTERS_BOX));
}

/** A connection's status: icon plus label, never colour alone. */
export function ConnectionStatus({ status }: { status: Connection["status"] }) {
  const t = useT();
  if (status === "ok")
    return (
      <Badge tone="ok" icon={CircleCheck}>
        {t("connections.status.ok")}
      </Badge>
    );
  if (status === "needs_attention")
    return (
      // Something to do rather than something broken for good: the warning tone, as the row's Reconnect.
      <Badge tone="warning" icon={TriangleAlert}>
        {t("connections.status.needs_attention")}
      </Badge>
    );
  return (
    <Badge tone="neutral" icon={CircleDashed}>
      {t("connections.status.untested")}
    </Badge>
  );
}

export function When({ at }: { at: string | null }) {
  const t = useT();
  const { i18n } = useTranslation();
  if (!at) return <span className="text-fg-muted">{t("connections.services.never")}</span>;
  return <time dateTime={at}>{new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "short" }).format(new Date(at))}</time>;
}
