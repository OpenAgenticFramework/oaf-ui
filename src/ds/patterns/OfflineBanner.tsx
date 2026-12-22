// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { QueryClientContext } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { useContext, useEffect, useState } from "react";
import { requestReadAgain } from "../../api/networkStatus";
import { useT } from "../../i18n";
import { Button } from "../components/button";
import { toastDurationMs, useToastIfProvided } from "../components/toast";
import { Banner } from "./Banner";
import { useResendsWhenBackOnScreen } from "./offlineResend";
import { useNetworkStatus } from "./useNetworkStatus";

type Phase = "hidden" | "offline" | "back";

/**
 * The page banner while the service cannot be reached (feedback states, offline A). Mount it once, at
 * the top of the shell's main area; it draws nothing while all is well, so it may stay mounted always.
 *
 * - Offline: a full-bleed banner in the offline tone (amber, WifiOff): "You're offline", what happens to
 *   the person's work (only what is true: on the agent editor, whose autosave sends again by itself, the
 *   changes are saved when the connection is back; elsewhere they may need to be done again; see
 *   `useResendsWhenBack`), a "Reconnecting" line whose refresh icon turns once every 2.4 s (still under
 *   reduced motion: the words carry it), and **Try now**, which reads the page's data again, a page
 *   whose read failed included (`requestReadAgain`: its error boundary lets the error go).
 * - Back: "Back online" in the success tone, leaving by itself after the toast's stay. With
 *   `backOnline="toast"` (the approved look, d-state offline A) it is a success toast whose check draws in;
 *   by default, or without a `ToastProvider` around it, a success banner in the same place.
 *
 * What it says goes through one polite live region of its own, always mounted and empty while all is
 * well, with no `status` role: so a page's own `getByRole("status")` still finds the page's one, and the
 * banners are standing notes (`role="note"`), not live regions, so nothing is said twice. The wrapper
 * takes no room (`display: contents`) and the live region is visually hidden. `onTryNow` replaces the
 * default retry (every active query of the page's `QueryClient` reads again).
 */
export function OfflineBanner({ onTryNow, backOnline = "banner" }: { onTryNow?: () => Promise<unknown> | void; backOnline?: "toast" | "banner" }) {
  const t = useT();
  const { online } = useNetworkStatus();
  const queryClient = useContext(QueryClientContext);
  const provided = useToastIfProvided();
  const toast = backOnline === "toast" ? provided : null;
  const body = t(useResendsWhenBackOnScreen() ? "ds.offline.body_resends" : "ds.offline.body");
  const [phase, setPhase] = useState<Phase>(online ? "hidden" : "offline");
  const [wasOnline, setWasOnline] = useState(online);
  const [checking, setChecking] = useState(false);
  // Each return online said by a toast (its count, so the effect below shows one toast per return).
  const [returns, setReturns] = useState(0);
  if (online !== wasOnline) {
    setWasOnline(online);
    const back = online && phase === "offline";
    // With a toast to say it, the banner's part is over at once; else the success banner stays a while.
    setPhase(back ? (toast ? "hidden" : "back") : online ? "hidden" : "offline");
    if (back && toast) setReturns((n) => n + 1);
  }

  useEffect(() => {
    if (returns > 0) toast?.({ title: t("ds.offline.back_online"), tone: "success" });
    // Only a new return shows a toast, not a change of language or provider.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [returns]);

  useEffect(() => {
    if (phase !== "back") return;
    const id = setTimeout(() => setPhase("hidden"), toastDurationMs());
    return () => clearTimeout(id);
  }, [phase]);

  const tryNow = async () => {
    setChecking(true);
    requestReadAgain();
    try {
      await (onTryNow ? onTryNow() : queryClient?.refetchQueries({ type: "active" }));
    } finally {
      setChecking(false);
    }
  };

  const said = phase === "offline" ? `${t("ds.offline.title")}. ${body}` : phase === "back" ? t("ds.offline.back_online") : "";
  return (
    <div data-testid="offline-banner" data-phase={phase} className="contents">
      <p aria-live="polite" aria-atomic="true" className="sr-only" data-testid="offline-live">
        {said}
      </p>
      <Banner
        tone="offline"
        page
        note
        open={phase === "offline"}
        title={t("ds.offline.title")}
        actions={
          <Button size="sm" variant="secondary" busy={checking} busyLabel={t("ds.busy.checking")} onClick={() => void tryNow()}>
            {t("ds.offline.try_now")}
          </Button>
        }
      >
        <p>{body}</p>
        <p className="inline-flex items-center gap-inline-xs text-fg-muted">
          <RefreshCw aria-hidden data-reconnecting className="fb-spin-slow size-icon-sm shrink-0 text-offline" />
          {t("ds.offline.reconnecting")}
        </p>
      </Banner>
      <Banner tone="online" page note open={phase === "back"} title={t("ds.offline.back_online")} />
    </div>
  );
}
