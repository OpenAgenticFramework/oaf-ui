// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Extensions (Phase 3 Task 2g, M05 section 3): the packages installed here, **read-only for a
 * workspace**. Installing is the installation operator's (a tenant-scope install is closed in phase 3,
 * P3S-3), so this lists what is there, who signed it and which tools it brings, and offers nothing
 * to change.
 */
import { useSuspenseQuery } from "@tanstack/react-query";
import { useApi } from "../../api/react";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "../../ds/components/table";
import { EmptyState } from "../../ds/patterns/EmptyState";
import { useT } from "../../i18n";
import { PACKAGES_KEY, PAGE, readAll } from "./data";
import { When } from "./parts";

export default function Extensions() {
  const t = useT();
  const client = useApi();
  const packages = useSuspenseQuery({
    queryKey: PACKAGES_KEY,
    queryFn: () => readAll((cursor) => client.GET("/v1/extension-packages", { params: { query: { limit: PAGE, cursor } } })),
  }).data;
  return (
    <>
      <h2 className="text-base font-semibold text-fg">{t("connections.section.extensions")}</h2>
      <p className="text-sm text-fg-muted">{t("connections.extensions.body")}</p>
      {packages.length === 0 ? (
        <EmptyState titleKey="connections.extensions.empty_title" bodyKey="connections.extensions.empty_body" />
      ) : (
        <Table stack>
          <TableCaption>{t("connections.extensions.caption")}</TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead>{t("connections.extensions.package")}</TableHead>
              <TableHead>{t("connections.extensions.version")}</TableHead>
              <TableHead>{t("connections.extensions.signer")}</TableHead>
              <TableHead>{t("connections.extensions.tools")}</TableHead>
              <TableHead>{t("connections.extensions.installed")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {packages.map((p) => (
              <TableRow key={p.id}>
                <TableCell slot="title" className="font-medium">{p.package}</TableCell>
                <TableCell label={t("connections.extensions.version")} className="font-mono text-xs">{p.version}</TableCell>
                <TableCell label={t("connections.extensions.signer")}>
                  <span className="grid">
                    <span>{p.signer.publisher}</span>
                    <span className="font-mono text-xs break-all text-fg-muted">{p.signer.key_id}</span>
                  </span>
                </TableCell>
                <TableCell label={t("connections.extensions.tools")}>
                  {p.tools.length === 0 ? (
                    <span className="text-fg-muted">{t("connections.extensions.no_tools")}</span>
                  ) : (
                    <span className="font-mono text-xs break-all">{p.tools.join(", ")}</span>
                  )}
                </TableCell>
                <TableCell label={t("connections.extensions.installed")}>
                  <When at={p.installed_at} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </>
  );
}
