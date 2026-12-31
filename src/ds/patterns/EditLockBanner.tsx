// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { Lock } from "lucide-react";
import { useT } from "../../i18n";
import { Button } from "../components/button";
import "./notices.css";

/**
 * M16: "Ana is editing" — the read-only state while someone else holds the edit lock (6.14). In the
 * blocked tone (feedback states, blocked B): amber with its stripe, and the lock settles once as it
 * arrives. Teal stays for info, empty and Needs you.
 */
export function EditLockBanner(props: { holder: string; canTakeOver: boolean; onTakeOver(): void }) {
  const t = useT();
  return (
    <div role="status" data-tone="blocked" className="oaf-notice flex flex-wrap items-center gap-3 rounded-md border border-transparent bg-blocked-bg px-4 py-3 text-sm text-fg">
      <Lock aria-hidden className="fb-settle size-4 shrink-0 text-blocked" />
      {/* The name wraps inside the banner as the shared Banner's text does (`min-w-0`, `wrap-anywhere`): a long unbroken name would otherwise run past the edge (oaf-ui#140). */}
      <p className="min-w-0 flex-1 wrap-anywhere">{t("ds.edit_lock.message", { holder: props.holder })}</p>
      {props.canTakeOver && (
        <Button size="sm" variant="secondary" onClick={props.onTakeOver}>
          {t("ds.edit_lock.take_over")}
        </Button>
      )}
    </div>
  );
}
