// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * M15 section 3, *Acting without asking* (OpenAgenticFramework#572): the workspace setting that lets
 * the assistant carry out its own actions in the builders and onboarding without a card.
 *
 * - **One read, shared.** `getAssistantSettings` is read under one query key by the banner and the
 *   settings toggle, again on every mount of a screen that shows either, and replaced by the answer
 *   of every `updateAssistantSettings`. The value is the server's *effective* state: an admin who
 *   lost their role no longer answers for it, and the banner follows the server, not this screen.
 * - **Only an admin changes it.** The toggle and the banner's "Turn off" are shown for a role whose
 *   `listRoles` grant names `assistant.settings.manage`. That is a hint for hiding a control nobody
 *   else can use; the server refuses everyone else (`auth.forbidden`) and the refusal is shown.
 * - **A read that fails shows no banner.** The banner is a warning about a state the server
 *   reported; it has nothing true to say when the read did not answer.
 * - **It ends by itself** (amended 2026-12-02): the server switches it off 24 hours after it was
 *   turned on and answers `ends_at` while it is on; the banner says until when, in the viewer's
 *   language and time. An API without `ends_at` keeps the banner as it was.
 */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ShieldAlert } from "lucide-react";
import { useApi, useMyActions } from "../../api/react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import type { components } from "../../api/schema";
import { Button } from "../../ds/components/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "../../ds/components/dialog";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Banner as DsBanner } from "../../ds/patterns/Banner";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import assistantScreenWords from "../../i18n/lazy/assistantScreen.json";
import { useMemberNames } from "../m06/catalogue";

addCatalogue(assistantScreenWords);

export type AssistantSettings = components["schemas"]["AssistantSettings"];

/** M15's action for changing the setting (`min_role="admin"`, session only). */
export const ASSISTANT_SETTINGS_MANAGE = "assistant.settings.manage";

export const ASSISTANT_SETTINGS_KEY = ["assistant", "settings"] as const;

/** The workspace's assistant settings, read again whenever a screen that shows them mounts. */
export function useAssistantSettings() {
  const client = useApi();
  return useQuery({
    queryKey: ASSISTANT_SETTINGS_KEY,
    refetchOnMount: "always",
    retry: false,
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/assistant/settings", { signal });
      if (!data) throw error;
      return data;
    },
  });
}

/** Every change of the setting, from any screen, runs in this one scope: one at a time, in order. */
export const ASSISTANT_SETTINGS_SCOPE = "act-without-asking";

/**
 * `updateAssistantSettings`, storing the answer as the shared read so every screen follows it.
 *
 * The toggle and the banner each hold one of these, and the scope makes their PUTs wait for each
 * other, so the server applies them in the order they were asked. After each one settles the read
 * is invalidated and asked again, so what the server holds is what stays on screen, whatever order
 * the answers came back in.
 */
export function useSetActWithoutAsking() {
  const client = useApi();
  const queryClient = useQueryClient();
  const mutation = useMutation({
    scope: { id: ASSISTANT_SETTINGS_SCOPE },
    mutationFn: async (on: boolean) => {
      // A read in flight was asked before this change: its answer is older than the PUT's, and
      // landing after it would put the old value back on screen. Cancel it before and after the
      // call (a screen may mount while it is out), then store what the PUT answered.
      await queryClient.cancelQueries({ queryKey: ASSISTANT_SETTINGS_KEY });
      const { data, error } = await client.PUT("/v1/assistant/settings", { body: { act_without_asking: on } });
      if (!data) throw error;
      await queryClient.cancelQueries({ queryKey: ASSISTANT_SETTINGS_KEY });
      queryClient.setQueryData(ASSISTANT_SETTINGS_KEY, data);
      return data;
    },
    // Refused or not, the server's value wins: read it again once this change has settled.
    onSettled: () => queryClient.invalidateQueries({ queryKey: ASSISTANT_SETTINGS_KEY }),
  });
  const set = async (on: boolean): Promise<boolean> => {
    try {
      await mutation.mutateAsync(on);
      return true;
    } catch {
      return false;
    }
  };
  const error: ApiErrorBody | null = mutation.isError ? asErrorBody(mutation.error) : null;
  return { set, busy: mutation.isPending, error };
}

/** Home and both builders: shown while the assistant acts without asking, and nowhere else. */
export function ActWithoutAskingBanner() {
  const settings = useAssistantSettings();
  // A refetch that fails keeps the last answer, so a stale `true` keeps the banner up. That is the
  // safe direction, accepted on review: when unsure, say the assistant may be acting without asking.
  if (!settings.data?.act_without_asking) return null;
  return <Banner settings={settings.data} />;
}

function Banner({ settings }: { settings: AssistantSettings }) {
  const t = useT();
  const { i18n } = useTranslation();
  const mayManage = useMyActions().has(ASSISTANT_SETTINGS_MANAGE);
  const names = useMemberNames(settings.changed_by != null);
  const { set, busy, error } = useSetActWithoutAsking();
  // A role that may not list members still learns who: the id is the attribution the audit keeps.
  const who = settings.changed_by == null ? "" : (names.data?.get(settings.changed_by) ?? settings.changed_by);
  // The DS info notice (inventory F-078): its own tone, not the Needs you one, with the shield icon.
  return (
    <>
      <DsBanner
        tone="info"
        icon={ShieldAlert}
        data-testid="yolo-banner"
        title={
          settings.ends_at
            ? t("assistant.act_without_asking.banner_until", {
                name: who,
                ends: new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "short" }).format(new Date(settings.ends_at)),
              })
            : t("assistant.act_without_asking.banner", { name: who })
        }
        actions={
          mayManage ? (
            <Button size="sm" variant="secondary" data-testid="yolo-turn-off" busy={busy} busyLabel={t("ds.busy.updating")} onClick={() => void set(false)}>
              {t("assistant.act_without_asking.turn_off")}
            </Button>
          ) : undefined
        }
      >
        {!mayManage && <p>{t("assistant.act_without_asking.ask_admin")}</p>}
      </DsBanner>
      {error && <ApiErrorMessage error={error} />}
    </>
  );
}

/** Workspace settings: the toggle, for a role that may change it. Turning it on asks first. */
export function ActWithoutAskingSetting() {
  const t = useT();
  const settings = useAssistantSettings();
  const { set, busy, error } = useSetActWithoutAsking();
  const [confirming, setConfirming] = useState(false);
  const on = settings.data?.act_without_asking ?? false;
  return (
    <section className="grid gap-3" aria-labelledby="workspace-act-without-asking">
      <h2 id="workspace-act-without-asking" className="text-base font-semibold">
        {t("assistant.act_without_asking.title")}
      </h2>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          role="switch"
          data-testid="yolo-toggle"
          className="size-4 shrink-0 accent-accent"
          checked={on}
          disabled={!settings.data || busy}
          onChange={(e) => {
            if (e.target.checked) setConfirming(true);
            else void set(false);
          }}
        />
        {/* The words and the state wrap at large text (oaf-ui#467), 8 px apart on one line as before. */}
        <span className="flex min-w-0 flex-wrap gap-x-2">
          <span>{t("assistant.act_without_asking.toggle")}</span>
          <span className="text-fg-muted">({on ? t("assistant.act_without_asking.state_on") : t("assistant.act_without_asking.state_off")})</span>
        </span>
      </label>
      <p className="text-sm text-fg-muted">{t("assistant.act_without_asking.warning")}</p>
      <p className="text-sm text-fg-muted">{t("assistant.act_without_asking.ends_note")}</p>
      {settings.isError && <ApiErrorMessage error={asErrorBody(settings.error)} />}
      {error && <ApiErrorMessage error={error} />}
      {confirming && (
        <Dialog open onOpenChange={(isOpen) => !isOpen && setConfirming(false)}>
          <DialogContent>
            <DialogTitle>{t("assistant.act_without_asking.confirm_title")}</DialogTitle>
            <DialogDescription>{t("assistant.act_without_asking.warning")}</DialogDescription>
            <p className="text-sm text-fg">{t("assistant.act_without_asking.confirm_body")}</p>
            <DialogFooter>
              <Button variant="secondary" onClick={() => setConfirming(false)}>
                {t("ds.cancel")}
              </Button>
              <Button
                busy={busy}
                busyLabel={t("ds.busy.updating")}
                onClick={async () => {
                  await set(true);
                  setConfirming(false);
                }}
              >
                {t("assistant.act_without_asking.confirm_submit")}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </section>
  );
}
