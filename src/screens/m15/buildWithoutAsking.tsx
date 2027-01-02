// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * M15 section 3, *A first build, and building without asking* (OpenAgenticFramework#591): the
 * per-build switch "Build and publish without asking", for this conversation only.
 *
 * - **Where.** A `build_agent` / `build_workflow` conversation only: never a change, explain or
 *   onboarding conversation, where the server refuses it (`assistant.build_switch_unavailable`).
 * - **Who.** The conversation's own user, with a role whose grants name `assistant.build_settings`
 *   (builder or higher). That is a hint for hiding a control nobody else can use; the server
 *   refuses everyone else and the refusal is shown.
 * - **What it is.** It never touches the workspace setting. Without it, a first build already asks
 *   nothing until its first publish; the switch removes that one card too, for this build.
 * - **The server's answer is what shows.** `updateAssistantConversationSettings` answers the
 *   conversation, which replaces the builder's read of it.
 * - **Beside the button that sends** (OpenAgenticFramework#610), one place per screen: beside
 *   **Start building** on the start form (`BuildWithoutAskingStart`, set before the first message
 *   and sent with it), and beside **Send** in the builder chat, showing the conversation's state and
 *   applying from the next message on.
 * - **In a change conversation too** (OpenAgenticFramework#634): the same switch, beside **Send** in
 *   a `change_agent` / `change_workflow` conversation, labelled "Change and publish without asking",
 *   off whenever the conversation starts, and shown only to a person whose grants also name the
 *   target's publish action (`agent.publish` / `workflow.publish`). The server asks the same of
 *   the target itself and refuses otherwise; the refusal is shown. A workflow whose latest test
 *   failed is still not published: the switch answers a card, never M08's publish gate.
 * - **While the workspace's *Act without asking* is on** (OpenAgenticFramework#572), M9 reads that
 *   setting first and it answers every card the switch would. The switch keeps its own value (it
 *   applies again once the workspace setting is off) and a line beside it says the workspace answers,
 *   so "(off)" is never read as "you will be asked".
 */
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ApiClient } from "../../api/client";
import { useApi, useMe, useMyActions } from "../../api/react";
import { asErrorBody } from "../../api/errors";
import type { components } from "../../api/schema";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import assistantScreenWords from "../../i18n/lazy/assistantScreen.json";
import { conversationKey } from "./AssistantStopped";
import { useAssistantSettings } from "./actWithoutAsking";
import { buildSwitchKey } from "./assistant";

addCatalogue(assistantScreenWords);

/** The conversation as `updateAssistantConversationSettings` answers it, with the switch. */
export type SwitchedConversation = components["schemas"]["Conversation"];

/** M15's action for the switch (`min_role="builder"`, session only). */
export const ASSISTANT_BUILD_SETTINGS = "assistant.build_settings";

const BUILD_MODES: ReadonlySet<string> = new Set(["build_agent", "build_workflow"]);

/** The change modes and the publish action their target needs (OpenAgenticFramework#634). */
const CHANGE_PUBLISH: Readonly<Record<string, string>> = { change_agent: "agent.publish", change_workflow: "workflow.publish" };


type ConversationLike = { id: string; user_id: string; mode: string; state: string; build_without_asking?: boolean };

/** Whether this person may use the switch at all (the conversation's own user is checked where it shows). */
export function useMaySwitch(): boolean {
  return useMyActions().has(ASSISTANT_BUILD_SETTINGS);
}

/** Beside either switch, while the workspace setting answers for it; nothing otherwise. */
function WorkspaceAnswers() {
  const t = useT();
  const settings = useAssistantSettings();
  if (!settings.data?.act_without_asking) return null;
  return (
    <p data-testid="build-switch-workspace-on" className="text-sm text-fg-muted">
      {t("assistant.act_without_asking.overrides_switch")}
    </p>
  );
}

/** The switch on the start form: chosen before the first message, nothing sent until Start building. */
export function BuildWithoutAskingStart({ on, onChange, disabled }: { on: boolean; onChange(on: boolean): void; disabled?: boolean }) {
  const t = useT();
  if (!useMaySwitch()) return null;
  return (
    <div className="grid gap-1">
      <label className="flex items-center gap-2 text-sm text-fg">
        <input type="checkbox" role="switch" data-testid="build-switch" className="size-4 accent-accent" checked={on} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
        {t("assistant.build_without_asking.toggle")}
      </label>
      <WorkspaceAnswers />
    </div>
  );
}

/**
 * Turns the new build's switch on before its first message is sent: the first request already runs
 * under it. A refusal is thrown, so the start form shows it and sends nothing.
 */
export async function switchOnBeforeFirstMessage(client: ApiClient, conversationId: string): Promise<void> {
  const { data, error } = await client.PUT("/v1/assistant/conversations/{conversation_id}/settings", {
    params: { path: { conversation_id: conversationId } },
    body: { build_without_asking: true },
  });
  if (!data) throw error;
}

export function BuildWithoutAskingSwitch({ conversation }: { conversation: ConversationLike }) {
  const me = useMe();
  const actions = useMyActions();
  const publish = CHANGE_PUBLISH[conversation.mode];
  if (!BUILD_MODES.has(conversation.mode) && publish === undefined) return null;
  if (conversation.user_id !== me.user_id || !actions.has(ASSISTANT_BUILD_SETTINGS)) return null;
  if (publish !== undefined && !actions.has(publish)) return null;
  return <Switch conversation={conversation} keys={publish === undefined ? "assistant.build_without_asking" : "assistant.change_without_asking"} />;
}

function Switch({ conversation, keys }: { conversation: ConversationLike; keys: string }) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const on = conversation.build_without_asking ?? false;
  const mutation = useMutation({
    mutationKey: buildSwitchKey(conversation.id),
    mutationFn: async (wanted: boolean) => {
      const { data, error } = await client.PUT("/v1/assistant/conversations/{conversation_id}/settings", {
        params: { path: { conversation_id: conversation.id } },
        body: { build_without_asking: wanted },
      });
      if (!data) throw error;
      return data;
    },
    onSuccess: (data) => queryClient.setQueryData(conversationKey(conversation.id), data),
    // Refused or not, the server's value wins.
    onSettled: () => queryClient.invalidateQueries({ queryKey: conversationKey(conversation.id) }),
  });
  const closed = conversation.state !== "open";
  return (
    <div className="grid gap-1 text-sm">
      <label className="flex items-center gap-2" title={on ? t(`${keys}.on_note`) : t(`${keys}.note`)}>
        <input
          id="build-without-asking"
          type="checkbox"
          role="switch"
          data-testid="build-switch"
          className="size-4 shrink-0 accent-accent"
          checked={on}
          disabled={mutation.isPending || closed}
          onChange={(e) => mutation.mutate(e.target.checked)}
        />
        {/* The words and the state wrap inside the panel at large text (oaf-ui#467), 8 px apart on one line as before. */}
        <span className="flex min-w-0 flex-wrap gap-x-2">
          <span>{t(`${keys}.toggle`)}</span>
          <span className="text-fg-muted">({on ? t("assistant.build_without_asking.state_on") : t("assistant.build_without_asking.state_off")})</span>
        </span>
      </label>
      <WorkspaceAnswers />
      {mutation.isError && <ApiErrorMessage error={asErrorBody(mutation.error)} />}
    </div>
  );
}
