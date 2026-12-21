// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { QueryClientContext } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { useContext, useEffect, useState } from "react";
import { useT } from "../../i18n";
import { Button } from "../components/button";
import { Banner } from "./Banner";
import { useNetworkStatus } from "./useNetworkStatus";

type Phase = "hidden" | "offline" | "back";

/** The default stay of a notice that leaves by itself (`--oaf-toast-duration-default`). */
function noticeMs(): number {
  if (typeof document === "undefined") return 5000;
  const value = getComputedStyle(document.documentElement).getPropertyValue("--oaf-toast-duration-default").trim();
  const ms = value.endsWith("ms") ? Number.parseFloat(value) : value.endsWith("s") ? Number.parseFloat(value) * 1000 : Number.NaN;
  return Number.isFinite(ms) ? ms : 5000;
}

/**
 * The page banner while the service cannot be reached (feedback states, offline A). Mount it once, at
 * the top of the shell's main area; it draws nothing while all is well.
 *
 * - Offline: a full-bleed banner in the offline tone (amber, WifiOff): "You're offline", what happens to
 *   the person's work, a "Reconnecting" line whose refresh icon turns once every 2.4 s (still under
 *   reduced motion: the words carry it), and **Try now**, which reads the page's data again.
 * - Back: a success banner "Back online" that leaves by itself after the notice's stay, with a fade.
 *
 * Both are said once through one polite status that is always mounted (the banners themselves are not
 * live regions, so nothing is said twice). `onTryNow` replaces the default retry (every active query
 * of the page's `QueryClient` reads again).
 */
export function OfflineBanner({ onTryNow }: { onTryNow?: () => Promise<unknown> | void }) {
  const t = useT();
  const { online } = useNetworkStatus();
  const queryClient = useContext(QueryClientContext);
  const [phase, setPhase] = useState<Phase>(online ? "hidden" : "offline");
  const [wasOnline, setWasOnline] = useState(online);
  const [checking, setChecking] = useState(false);
  if (online !== wasOnline) {
    setWasOnline(online);
    setPhase(online ? (phase === "offline" ? "back" : "hidden") : "offline");
  }

  useEffect(() => {
    if (phase !== "back") return;
    const id = setTimeout(() => setPhase("hidden"), noticeMs());
    return () => clearTimeout(id);
  }, [phase]);

  const tryNow = async () => {
    setChecking(true);
    try {
      await (onTryNow ? onTryNow() : queryClient?.refetchQueries({ type: "active" }));
    } finally {
      setChecking(false);
    }
  };

  const said = phase === "offline" ? `${t("ds.offline.title")}. ${t("ds.offline.body")}` : phase === "back" ? t("ds.offline.back_online") : "";
  return (
    <div data-testid="offline-banner" data-phase={phase}>
      <p role="status" className="sr-only">
        {said}
      </p>
      <Banner
        tone="offline"
        page
        open={phase === "offline"}
        aria-live="off"
        title={t("ds.offline.title")}
        actions={
          <Button size="sm" variant="secondary" busy={checking} busyLabel={t("ds.busy.checking")} onClick={() => void tryNow()}>
            {t("ds.offline.try_now")}
          </Button>
        }
      >
        <p>{t("ds.offline.body")}</p>
        <p className="inline-flex items-center gap-inline-xs text-fg-muted">
          <RefreshCw aria-hidden data-reconnecting className="fb-spin-slow size-icon-sm shrink-0 text-offline" />
          {t("ds.offline.reconnecting")}
        </p>
      </Banner>
      <Banner tone="online" page open={phase === "back"} aria-live="off" title={t("ds.offline.back_online")} />
    </div>
  );
}
