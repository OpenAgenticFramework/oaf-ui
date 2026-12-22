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
import { findInPages } from "../../api/paging";
import { MEMBERSHIPS_KEY, useApi, useSession } from "../../api/react";
import { ENROLMENT_REQUIRED } from "../../api/session";
import { Button } from "../../ds/components/button";
import { CircleCheck } from "lucide-react";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Banner } from "../../ds/patterns/Banner";
import { DrawIcon } from "../../ds/patterns/DrawIcon";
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
  /** Opening the joined workspace (a switch) is in flight. */
  const [opening, setOpening] = useState(false);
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
      // Its row may be past a short or empty page, so the pages are read on until it is found. A read
      // that fails leaves the name out; the person has joined all the same.
      const row = await findInPages(
        async (cursor) => {
          const { data: page, error: unread } = await client.GET("/v1/me/memberships", { params: { query: { limit: 100, cursor } } });
          if (!page) throw unread;
          return page;
        },
        (m) => m.membership_id === data.membership_id,
      ).catch(() => null);
      setJoined({ membership: data.membership_id, name: row?.workspace_name ?? null });
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  }, [client, queryClient, token]);

  return (
    <Page width="form">
      <PageHeader title={t("auth.invitation.title")} />
      {token === null && <Banner tone="info" title={t("auth.invitation.no_token")} data-testid="invitation-no-token" />}
      {error && <ApiErrorMessage error={error} />}
      {/* Joined, but the workspace requires two-factor: say where it is set up. */}
      {/* Joined, but the workspace cannot be opened until two-factor is set up: the blocked tone (F-089). */}
      {joined && error?.error.code === ENROLMENT_REQUIRED && (
        <Banner tone="blocked" data-testid="invitation-needs-two-factor">
          <p>
            <SetUpTwoFactor />
          </p>
        </Banner>
      )}
      {token !== null && !joined && (
        <>
          <p className="text-sm text-fg">{t("workspaces.join.invited")}</p>
          <p className="text-sm text-fg-muted">{t("workspaces.join.note")}</p>
          <Button className="w-fit" busy={busy} busyLabel={t("ds.busy.working")} onClick={() => void accept()}>
            {error ? t("auth.invitation.retry") : t("workspaces.join.submit")}
          </Button>
        </>
      )}
      {joined && (
        <>
          {/* Joined, in the success look: the check draws once. */}
          <p role="status" data-testid="invitation-joined" className="inline-flex items-start gap-inline-xs text-sm text-fg">
            <DrawIcon icon={CircleCheck} className="mt-0.5 size-icon-sm shrink-0 text-success" />
            {joined.name ? t("workspaces.join.joined", { name: joined.name }) : t("workspaces.join.joined_unnamed")}
          </p>
          <Button
            className="w-fit"
            busy={opening}
            busyLabel={t("ds.busy.loading")}
            onClick={() => {
              setOpening(true);
              void switchTenant(joined.membership)
                .then(() => redirect("/"))
                .catch((thrown: unknown) => setError(asErrorBody(thrown)))
                .finally(() => setOpening(false));
            }}
          >
            {t("workspaces.join.open")}
          </Button>
        </>
      )}
    </Page>
  );
}
