// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Account → Your role** (OpenAgenticFramework#153): which role this person has in the workspace they
 * are in, what it lets them do, and who to ask for more. For everybody, since Settings → People, which
 * has the same for the others, is in the menu of admins and owners only.
 */
import { useMe, useMemberships } from "../../api/react";
import { Info } from "lucide-react";
import { Page, PageHeader } from "../../ds/patterns/Page";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/roles.json";
import { Link } from "../../shell/router";
import RolesTable, { RoleAbilities } from "../settings/RolesTable";

addCatalogue(words);

export default function MyRole() {
  const t = useT();
  const me = useMe();
  const workspace = useMemberships().find((m) => m.membership_id === me.membership_id)?.workspace_name;
  const role = t(`settings.people.role_${me.role}`);
  return (
    <Page width="content">
      <PageHeader title={t("roles.mine_title")} />
      <section className="grid gap-4 rounded-lg border border-border bg-surface p-4" aria-labelledby="my-role">
        <h2 id="my-role" className="text-base font-semibold">
          {workspace ? t("roles.mine", { role, workspace }) : t("shell.your_role", { role })}
        </h2>
        <RoleAbilities role={me.role} />
        {/* Who to ask for more: a hint with the info mark, so a missing button has its answer (F-089). */}
        {me.role !== "owner" && (
          <p className="inline-flex items-start gap-inline-xs text-sm text-fg-muted">
            <Info aria-hidden className="mt-0.5 size-icon-sm shrink-0 text-info" />
            {t("roles.ask")}
          </p>
        )}
      </section>
      <RolesTable />
      <Link href="/account" className="w-fit text-sm text-accent underline underline-offset-4">
        {t("roles.back")}
      </Link>
    </Page>
  );
}
