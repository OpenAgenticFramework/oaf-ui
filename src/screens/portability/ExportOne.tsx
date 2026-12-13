// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The Export action on one agent's page and on one workflow's** (oaf-ui#73), beside Copy and
 * Delete.
 *
 * It is a link to the export screen with this one already ticked, rather than a dialog of its own:
 * what has to be read before a download — what else goes in because it is used, what is left out,
 * the warning about typed values — is the same for one item as for ten, and a second copy of it
 * would be a second thing to keep right.
 *
 * Loaded lazily by both hosts, although both are already lazy chunks: it brings the export and
 * import words with it (89 keys in two languages), and the agent profile is the largest screen in
 * the app. One of these costs a chunk nobody fetches unless they open the page.
 */
import { Download } from "lucide-react";
import { Button } from "../../ds/components/button";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/portability.json";
import { Link } from "../../shell/router";
import { exportOneAgentPath, exportOneWorkflowPath } from "./paths";

addCatalogue(words);

export default function ExportOne({ kind, id, size }: { kind: "agent" | "workflow"; id: string; size?: "sm" }) {
  const t = useT();
  return (
    <Button size={size} variant="secondary" asChild>
      <Link href={kind === "agent" ? exportOneAgentPath(id) : exportOneWorkflowPath(id)}>
        <Download aria-hidden />
        {t("portability.export")}
      </Link>
    </Button>
  );
}
