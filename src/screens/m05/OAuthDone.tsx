// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Where a connection's OAuth sign-in lands when it is finished (`redirect_after`). It runs in the
 * popup `ConnectionSetup` opened, holds no session and reads nothing: it closes its own window, and
 * says so in case the browser refuses (a window this page did not open cannot be closed by it).
 */
import { CircleCheck } from "lucide-react";
import { useEffect } from "react";
import { DrawIcon } from "../../ds/patterns/DrawIcon";
import { usePageTitle } from "../../ds/patterns/Page";
import { useT } from "../../i18n";

export function OAuthDone() {
  const t = useT();
  usePageTitle(t("connections.oauth_done.title"));
  useEffect(() => {
    window.close();
  }, []);
  return (
    <main className="grid min-h-screen place-items-center p-8">
      <div className="oaf-plate grid max-w-md gap-2 text-center">
        {/* Done: the success check draws once above the words (whole under reduced motion). */}
        <DrawIcon icon={CircleCheck} className="mx-auto size-8 text-success" />
        <h1 className="text-xl font-semibold text-fg">{t("connections.oauth_done.title")}</h1>
        <p className="text-sm text-fg-muted">{t("connections.oauth_done.body")}</p>
      </div>
    </main>
  );
}
