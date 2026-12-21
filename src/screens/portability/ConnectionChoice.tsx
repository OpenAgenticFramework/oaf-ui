// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Pick one of the workspace's connections for a blank the file leaves, or be sent to where one is
 * added** (oaf-ui#73).
 *
 * **Why this is not the Templates form's control, although oaf-ui#73 asked for that.** It began as
 * that control, lifted out of `UseStarter` so one component served both. oaf-ui#78 then made the
 * template's version a different thing: it filters on the service's `base_url` as well as the kind,
 * and when the template declares a `key_connection` it stops offering a choice at all and takes the
 * person's key, making and testing the connection on the spot (`starters/KeyEntry`). An import has
 * no service to declare — a blank carries a kind and nothing else — so narrowing one component to
 * serve both would have cost the template that behaviour. What is shared is the **interaction**, and
 * it is the half that mattered: the connections that fit, or a link to the page where one is added,
 * never an empty box.
 *
 * `kinds` empty means every connection fits: `BundleConnectionBlank.kind` is `null` when the export
 * could not read the kind, and such a blank must still be fillable. The service checks the kind
 * whatever this offers, and says so by its own refusal.
 */
import { useQuery } from "@tanstack/react-query";
import { asErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import { type FieldControlProps } from "../../ds/components/form";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../ds/components/select";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { LoadingLabel } from "../../ds/patterns/Loading";
import { useT } from "../../i18n";
import { Link } from "../../shell/router";
import { connectionsQuery } from "../m05/data";

/** Where a connection is added: the services section of Connections. */
export const ADD_CONNECTION_PATH = "/connections/services";

const LINK = "text-accent underline underline-offset-4";

export function ConnectionChoice({
  control,
  kinds,
  value,
  onChange,
}: {
  control: FieldControlProps;
  /** The kinds that fit; empty offers every connection of the workspace. */
  kinds: readonly string[];
  value: string;
  onChange(connectionId: string): void;
}) {
  const t = useT();
  const connections = useQuery(connectionsQuery(useApi()));
  if (connections.isError) return <ApiErrorMessage error={asErrorBody(connections.error)} />;
  if (!connections.data)
    return (
      <div id={control.id} aria-busy="true">
        <LoadingLabel />
      </div>
    );
  const fitting = kinds.length === 0 ? connections.data : connections.data.filter((c) => kinds.includes(c.kind));
  if (fitting.length === 0)
    return (
      <p className="text-sm text-fg">
        {t("portability.no_account")}{" "}
        <Link id={control.id} href={ADD_CONNECTION_PATH} className={LINK} aria-describedby={control["aria-describedby"]}>
          {t("portability.add_account")}
        </Link>
      </p>
    );
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger {...control}>
        <SelectValue placeholder={t("portability.pick_account")} />
      </SelectTrigger>
      <SelectContent>
        {fitting.map((c) => (
          <SelectItem key={c.id} value={c.id}>
            {c.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
