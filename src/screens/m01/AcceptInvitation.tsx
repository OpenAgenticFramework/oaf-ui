// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * `/auth/invitation#token=…` for somebody already signed in (oaf-ui#28; M01 `acceptInvitation`):
 * the link `createInvitation` hands out. Signed out, the same address is the sign-up form with the
 * token (`SignUp`), which is how a new person joins.
 *
 * Nothing is joined on arrival: the person is offered the workspace and joins it with a button, so
 * opening a link is never a decision made for them. The token is taken out of the address bar and
 * kept in memory, so a failed attempt can be tried again from the page. Joining adds the workspace
 * to the switcher and leaves the person's other workspaces as they were; "Open workspace" then
 * moves them into it.
 */
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { MEMBERSHIPS_KEY, useApi, useSession } from "../../api/react";
import { ENROLMENT_REQUIRED } from "../../api/session";
import { Button } from "../../ds/components/button";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Page, PageHeader } from "../../ds/patterns/Page";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/workspaces.json";
import { redirect } from "../../shell/router";
import { SetUpTwoFactor } from "../../shell/SetUpTwoFactor";
import { useLinkToken } from "./signed-out";

addCatalogue(words);

interface Joined {
  membership: string;
  name: string | null;
}

export default function AcceptInvitation() {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const { switchTenant } = useSession();
  const token = useLinkToken("token");
  const [joined, setJoined] = useState<Joined | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);

  // Kept in memory once read: the address bar no longer holds it, so a failed attempt can be tried
  // again from here without the original link.
  const accept = useCallback(async () => {
    if (token === null) return;
    setBusy(true);
    setError(null);
    try {
      const { data, error: refused } = await client.POST("/v1/invitations/acceptance", { body: { token } });
      if (!data) throw refused;
      await queryClient.invalidateQueries({ queryKey: MEMBERSHIPS_KEY });
      // The workspace's name, from the person's own list: the acceptance answers the membership only.
      const list = await client.GET("/v1/me/memberships", { params: { query: { limit: 100 } } });
      const row = list.data?.items.find((m) => m.membership_id === data.membership_id);
      setJoined({ membership: data.membership_id, name: row?.workspace_name ?? null });
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  }, [client, queryClient, token]);

  return (
    <Page width="form" className="gap-4">
      <PageHeader title={t("auth.invitation.title")} />
      {token === null && <p className="text-sm text-fg-muted">{t("auth.invitation.no_token")}</p>}
      {error && <ApiErrorMessage error={error} />}
      {/* Joined, but the workspace requires two-factor: say where it is set up. */}
      {joined && error?.error.code === ENROLMENT_REQUIRED && (
        <p className="text-sm text-fg">
          <SetUpTwoFactor />
        </p>
      )}
      {token !== null && !joined && (
        <>
          <p className="text-sm text-fg">{t("workspaces.join.invited")}</p>
          <p className="text-sm text-fg-muted">{t("workspaces.join.note")}</p>
          <Button className="w-fit" disabled={busy} onClick={() => void accept()}>
            {error ? t("auth.invitation.retry") : t("workspaces.join.submit")}
          </Button>
        </>
      )}
      {joined && (
        <>
          <p role="status" className="text-sm text-fg">
            {joined.name ? t("workspaces.join.joined", { name: joined.name }) : t("workspaces.join.joined_unnamed")}
          </p>
          <Button
            className="w-fit"
            onClick={() =>
              void switchTenant(joined.membership)
                .then(() => redirect("/"))
                .catch((thrown: unknown) => setError(asErrorBody(thrown)))
            }
          >
            {t("workspaces.join.open")}
          </Button>
        </>
      )}
    </Page>
  );
}
