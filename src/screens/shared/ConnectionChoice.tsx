// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Pick one of the workspace's connections, or be sent to where one is added.**
 *
 * The Templates form asked for a connection first (oaf-ui#68) and the definition import asks for the
 * same thing once per blank the file leaves (oaf-ui#73), so the control is one component rather than
 * two that drift. Both are lazily loaded screens, so its words load with them (`i18n/lazy`).
 *
 * **"No connection fits" is a link, not a disabled box.** A `Select` with nothing in it tells
 * somebody that something is wrong and not what to do about it; the link goes to the page where a
 * connection is added. The link carries the field's own id and description so the label still names
 * it and a screen reader still reads why it is there.
 *
 * `kinds` empty means every connection fits: a blank the export could not read a kind for
 * (`BundleConnectionBlank.kind` is `null`) must still be fillable, and the service checks the kind
 * whatever this offers.
 */
import { useQuery } from "@tanstack/react-query";
import { asErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import { type FieldControlProps } from "../../ds/components/form";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../ds/components/select";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/connectionChoice.json";
import { Link } from "../../shell/router";
import { connectionsQuery } from "../m05/data";

addCatalogue(words);

/** Where a connection is added: the services section of Connections. */
export const ADD_CONNECTION_PATH = "/connections/services";

const LINK = "text-accent underline underline-offset-4";

export function ConnectionChoice({
  control,
  kinds,
  value,
  onChange,
  noneText,
}: {
  control: FieldControlProps;
  /** The kinds that fit; empty offers every connection of the workspace. */
  kinds: readonly string[];
  value: string;
  onChange(connectionId: string): void;
  /** What to say when none fits, when the caller has better words than the general ones. */
  noneText?: string;
}) {
  const t = useT();
  const connections = useQuery(connectionsQuery(useApi()));
  if (connections.isError) return <ApiErrorMessage error={asErrorBody(connections.error)} />;
  if (!connections.data)
    return (
      <p id={control.id} className="text-sm text-fg-muted">
        {t("shell.loading")}
      </p>
    );
  const fitting = kinds.length === 0 ? connections.data : connections.data.filter((c) => kinds.includes(c.kind));
  if (fitting.length === 0)
    return (
      <p className="text-sm text-fg">
        {noneText ?? t("connection_choice.none")}{" "}
        <Link id={control.id} href={ADD_CONNECTION_PATH} className={LINK} aria-describedby={control["aria-describedby"]}>
          {t("connection_choice.add")}
        </Link>
      </p>
    );
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger {...control}>
        <SelectValue placeholder={t("connection_choice.choose")} />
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
