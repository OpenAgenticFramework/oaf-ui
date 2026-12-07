// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { Lock } from "lucide-react";
import { useT } from "../../i18n";
import { Button } from "../components/button";

/** M16: "Ana is editing" — the read-only state while someone else holds the edit lock (6.14). */
export function EditLockBanner(props: { holder: string; canTakeOver: boolean; onTakeOver(): void }) {
  const t = useT();
  return (
    <div role="status" className="flex flex-wrap items-center gap-3 rounded-md border border-status-waiting_for_person bg-status-waiting_for_person-bg px-4 py-3 text-sm text-status-waiting_for_person-fg">
      <Lock aria-hidden className="size-4 shrink-0" />
      <p className="flex-1">{t("ds.edit_lock.message", { holder: props.holder })}</p>
      {props.canTakeOver && (
        <Button size="sm" variant="secondary" onClick={props.onTakeOver}>
          {t("ds.edit_lock.take_over")}
        </Button>
      )}
    </div>
  );
}
