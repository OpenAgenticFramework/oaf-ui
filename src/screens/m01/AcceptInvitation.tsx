// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * `/auth/invitation#token=…` for somebody already signed in (oaf-ui#28; M01 `acceptInvitation`):
 * the link `createInvitation` hands out. Signed out, the same address is the sign-up form with the
 * token (`SignUp`), which is how a new person joins.
 *
 * The token is spent once, on arrival, and then taken out of the address bar. Joined, the person is
 * moved into the workspace they joined, which is what following an invite means.
 */
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { MEMBERSHIPS_KEY, useApi, useSession } from "../../api/react";
import { Button } from "../../ds/components/button";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Page, PageHeader } from "../../ds/patterns/Page";
import { useT } from "../../i18n";
import { redirect } from "../../shell/router";
import { useLinkToken } from "./signed-out";

export default function AcceptInvitation() {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const { switchTenant } = useSession();
  const token = useLinkToken("token");
  const [membership, setMembership] = useState<string | null>(null);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (token === null || started.current) return;
    started.current = true;
    void (async () => {
      try {
        const { data, error: refused } = await client.POST("/v1/invitations/acceptance", { body: { token } });
        if (!data) throw refused;
        await queryClient.invalidateQueries({ queryKey: MEMBERSHIPS_KEY });
        setMembership(data.membership_id);
      } catch (thrown) {
        setError(asErrorBody(thrown));
      }
    })();
  }, [client, queryClient, token]);

  return (
    <Page className="gap-4">
      <PageHeader title={t("auth.invitation.title")} />
      {token === null && <p className="text-sm text-fg-muted">{t("auth.invitation.no_token")}</p>}
      {error && <ApiErrorMessage error={error} />}
      {token !== null && !error && !membership && <p className="text-sm text-fg-muted">{t("auth.invitation.working")}</p>}
      {membership && (
        <>
          <p role="status" className="text-sm text-fg">
            {t("auth.invitation.joined")}
          </p>
          <Button
            className="w-fit"
            onClick={() =>
              void switchTenant(membership)
                .then(() => redirect("/"))
                .catch((thrown: unknown) => setError(asErrorBody(thrown)))
            }
          >
            {t("auth.invitation.go")}
          </Button>
        </>
      )}
    </Page>
  );
}
