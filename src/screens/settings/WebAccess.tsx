// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Settings → Web access** (oaf-ui#222, OpenAgenticFramework#55, M09 `getWebAccess` /
 * `updateWebAccess`): which websites agents may open in this workspace. Four choices, as the design
 * words them, and the one rule no choice changes: private and internal addresses are always blocked.
 *
 * - **Saved when picked**, as Runs is saved when its field is left: no Save button, one status at the
 *   head of the section. A refusal is said under the choices and the saved choice is shown again.
 * - **Only an admin changes it** (an admin's session; the service refuses anyone else). Everyone else
 *   sees the current choice as text (`ReadOnlyChoice`), with who can change it under it: never as
 *   disabled radios, whose greyed value could not be read (DS-5).
 * - A workspace that never chose reads `listed_only`; that is the service's answer, not a default here.
 *
 * Its words load with it (`lazy/settingsWebAccess.json`).
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleAlert, CircleCheck, ShieldCheck } from "lucide-react";
import { useId, useRef, useState } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi, useMe } from "../../api/react";
import type { components } from "../../api/schema";
import { ChoiceCard, ReadOnlyChoice } from "../../ds/components/choiceCard";
import { cn } from "../../ds/cn";
import { ApiErrorBanner, ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { DrawIcon } from "../../ds/patterns/DrawIcon";
import { ActivitySpinner, Loading } from "../../ds/patterns/Loading";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/settingsWebAccess.json";
import { mayInvite } from "./mayInvite";

addCatalogue(words);

export type WebAccessMode = components["schemas"]["WebAccessSettings"]["mode"];

/** The choices, in the design's order. */
export const WEB_ACCESS_MODES: readonly WebAccessMode[] = ["any_public", "ask", "listed_only", "none"];

export const WEB_ACCESS_KEY = ["settings", "web-access"] as const;

type SaveState = "idle" | "saving" | "saved" | "failed";

export default function WebAccess() {
  const t = useT();
  const client = useApi();
  const me = useMe();
  const query = useQuery({
    queryKey: WEB_ACCESS_KEY,
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/settings/web-access");
      if (!data) throw error;
      return data;
    },
  });
  const [save, setSave] = useState<SaveState>("idle");

  return (
    <section className="grid gap-4" aria-labelledby="settings-web-access-title">
      <div className="flex min-h-control-md flex-wrap items-center gap-3">
        <h2 id="settings-web-access-title" className="mr-auto text-base font-semibold text-fg">
          {t("settings.web_access.title")}
        </h2>
        <SaveStatus save={save} />
      </div>
      {query.isPending && <Loading />}
      {query.isError && <ApiErrorBanner error={asErrorBody(query.error)} onRetry={() => void query.refetch()} />}
      {query.data && <ModeChoice current={query.data.mode} editable={mayInvite(me.role)} onSave={setSave} />}
    </section>
  );
}

/** Saving in the activity tone, saved in success with its check drawn, failed in danger (feedback states, saving A). */
const SAVE_TONE: Record<SaveState, string> = { idle: "text-fg-muted", saving: "text-activity", saved: "text-success", failed: "text-danger" };

/** The section's one status: mounted always, only its words change (as Settings → Runs). */
function SaveStatus({ save }: { save: SaveState }) {
  const t = useT();
  return (
    <p role="status" data-state={save} className={cn("inline-flex items-center gap-inline-sm text-sm", SAVE_TONE[save])}>
      {save === "saving" && (
        <>
          <ActivitySpinner className="size-4" />
          {t("settings.web_access.saving")}
        </>
      )}
      {save === "saved" && (
        <>
          <DrawIcon icon={CircleCheck} className="size-4" />
          {t("settings.web_access.saved")}
        </>
      )}
      {save === "failed" && (
        <>
          <CircleAlert aria-hidden className="size-4 fb-pop" />
          {t("settings.web_access.failed")}
        </>
      )}
    </p>
  );
}

function ModeChoice({ current, editable, onSave }: { current: WebAccessMode; editable: boolean; onSave(state: SaveState): void }) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const name = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);

  // A pick made while another is saving is kept and sent next, so the last choice wins. A refused save
  // drops it: the error shows and the saved choice stays.
  const queued = useRef<WebAccessMode | null>(null);

  const pick = async (mode: WebAccessMode) => {
    if (busy) {
      queued.current = mode;
      return;
    }
    if (mode === current) return;
    setBusy(true);
    setError(null);
    onSave("saving");
    let next: WebAccessMode | null = mode;
    try {
      while (next !== null) {
        const sending: WebAccessMode = next;
        queued.current = null;
        // A read still on its way must not overwrite the answer to this save.
        await queryClient.cancelQueries({ queryKey: WEB_ACCESS_KEY });
        const { data, error: refused } = await client.PUT("/v1/settings/web-access", { body: { mode: sending } });
        if (!data) throw refused;
        // Nor a read started while the save was on its way.
        await queryClient.cancelQueries({ queryKey: WEB_ACCESS_KEY });
        queryClient.setQueryData(WEB_ACCESS_KEY, data);
        const savedMode: WebAccessMode = data.mode as WebAccessMode;
        next = queued.current !== null && queued.current !== savedMode ? queued.current : null;
      }
      onSave("saved");
    } catch (thrown) {
      queued.current = null;
      setError(asErrorBody(thrown));
      onSave("failed");
    } finally {
      setBusy(false);
    }
  };

  const privateBlocked = (
    <p className="mt-stack-xs inline-flex items-start gap-inline-sm text-ui text-fg">
      {/* as tall as one line of the text, so the icon sits on the first line however the text wraps or scales */}
      <span className="flex h-[1lh] shrink-0 items-center">
        <ShieldCheck aria-hidden className="size-icon-sm text-fg-muted" />
      </span>
      {t("settings.web_access.private_blocked")}
    </p>
  );

  if (!editable) {
    return (
      <div className="grid gap-stack-sm">
        <ReadOnlyChoice legend={t("settings.web_access.question")} reason={t("settings.web_access.admins_only")} data-testid="web-access-read-only">
          <ChoiceCard
            readOnly
            value={current}
            title={t(`settings.web_access.mode.${current}`)}
            description={t(`settings.web_access.mode_help.${current}`)}
          />
        </ReadOnlyChoice>
        {privateBlocked}
      </div>
    );
  }

  return (
    <fieldset className="grid gap-2">
      <legend className="mb-2 text-sm font-medium text-fg">{t("settings.web_access.question")}</legend>
      {WEB_ACCESS_MODES.map((mode) => (
        <ChoiceCard
          key={mode}
          name={name}
          value={mode}
          checked={current === mode}
          title={t(`settings.web_access.mode.${mode}`)}
          description={t(`settings.web_access.mode_help.${mode}`)}
          onChange={() => void pick(mode)}
        />
      ))}
      {privateBlocked}
      {error && (
        <ApiErrorMessage error={error}>
          <p className="text-fg">{t("settings.web_access.not_saved")}</p>
        </ApiErrorMessage>
      )}
    </fieldset>
  );
}
