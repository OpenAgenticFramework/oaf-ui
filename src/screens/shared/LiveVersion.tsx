// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The live version in a versions list** (OpenAgenticFramework#597), shared by the agent's and the
 * workflow's Versions:
 *
 * - The live version is marked **Live** (icon plus label), and offers **Reconnect entry points**:
 *   rolling back to the live version changes nothing and points its entry points (triggers) at it
 *   again.
 * - Every other retained version offers **Make this version live** (roll back), asked in a dialog:
 *   it changes what runs. The draft is untouched either way.
 *
 * Offered only while a version is live (a stopped target is published again by publishing) and to a
 * role with the publish action; the service decides the call, and a refusal is shown by its key.
 */
import { CheckCircle2, PlugZap, Undo2 } from "lucide-react";
import { useState } from "react";
import type { ApiErrorBody } from "../../api/errors";
import { Button } from "../../ds/components/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "../../ds/components/dialog";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Badge } from "../../ds/patterns/Badge";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/versions.json";

// Its words load with it: both versions lists are loaded with their screen, not the first page.
addCatalogue(words);

export function LiveBadge() {
  const t = useT();
  return (
    <Badge tone="ok" icon={CheckCircle2}>
      {t("versions.live")}
    </Badge>
  );
}

/**
 * The roll-back control for one row. `rollback` answers `null` once the version is live, or the
 * refusal to show.
 */
export function LiveVersionAction({ version, isLive, rollback }: { version: number; isLive: boolean; rollback(version: number): Promise<ApiErrorBody | null> }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const [reconnected, setReconnected] = useState(false);

  const run = async (): Promise<boolean> => {
    setBusy(true);
    setError(null);
    const refused = await rollback(version);
    setBusy(false);
    if (refused) setError(refused);
    return refused === null;
  };

  if (isLive) {
    return (
      <div className="grid gap-1">
        <Button
          size="sm"
          variant="secondary"
          disabled={busy}
          onClick={async () => {
            setReconnected(false);
            setReconnected(await run());
          }}
        >
          <PlugZap aria-hidden />
          {t("versions.reconnect")}
        </Button>
        {reconnected && (
          <p role="status" className="text-sm text-fg-muted">
            {t("versions.reconnected")}
          </p>
        )}
        {error && <ApiErrorMessage error={error} />}
      </div>
    );
  }
  return (
    <>
      <Button
        size="sm"
        variant="secondary"
        onClick={() => {
          setError(null);
          setOpen(true);
        }}
      >
        <Undo2 aria-hidden />
        {t("versions.make_live")}
      </Button>
      {open && (
        <Dialog open onOpenChange={(o) => !o && !busy && setOpen(false)}>
          <DialogContent>
            <DialogTitle>{t("versions.make_live_title", { version })}</DialogTitle>
            <DialogDescription>{t("versions.make_live_body")}</DialogDescription>
            {error && <ApiErrorMessage error={error} />}
            <DialogFooter>
              <Button variant="secondary" onClick={() => setOpen(false)} disabled={busy}>
                {t("ds.cancel")}
              </Button>
              <Button
                disabled={busy}
                onClick={async () => {
                  if (await run()) setOpen(false);
                }}
              >
                {t("versions.make_live")}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
