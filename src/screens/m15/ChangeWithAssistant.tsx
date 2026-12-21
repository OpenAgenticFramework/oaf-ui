// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Change with the assistant** (OpenAgenticFramework#597): on every agent page and every workflow
 * page, whatever its state, a button that starts a `change_agent` or `change_workflow` conversation
 * about that target and opens it in the builder (`conversationPath`), where the person says what to
 * change.
 *
 * - **A published target keeps serving.** The assistant writes the draft of its next version; the
 *   live version changes only when somebody publishes. A risky change of a target that has ever been
 *   published asks a person first (the approval card in the builder): the platform decides, the UI
 *   never approves on anybody's behalf.
 * - **Who sees it.** A role with the target's edit action and `assistant.converse`, as the build
 *   buttons. That only hides a control nobody else could use; the server decides the call and a
 *   refusal is shown by its key beside the button.
 *
 * Loaded lazily from the agent page, with its own words (`check:bundle-size`).
 */
import { Bot } from "lucide-react";
import { useState } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi, useMyActions } from "../../api/react";
import { Button } from "../../ds/components/button";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/changeWithAssistant.json";
import { navigate } from "../../shell/router";
import { conversationPath } from "../m09/conversationRun";
import { ASSISTANT_CONVERSE } from "./assistant";

addCatalogue(words);

export type ChangeTarget = { kind: "agent" | "workflow"; id: string };

/** The action that lets a person change the target by hand, as `listRoles` names it. */
const EDIT_ACTION = { agent: "agent.edit", workflow: "workflow.edit" } as const;

/** `size` matches the row it sits in: the workflow page's buttons are full size, the agent page's small. */
export default function ChangeWithAssistantButton({ target, size = "sm" }: { target: ChangeTarget; size?: "sm" | "md" }) {
  const t = useT();
  const client = useApi();
  const actions = useMyActions();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  if (!actions.has(ASSISTANT_CONVERSE) || !actions.has(EDIT_ACTION[target.kind])) return null;

  const start = async () => {
    setBusy(true);
    setError(null);
    try {
      const mode = target.kind === "agent" ? "change_agent" : "change_workflow";
      const { data, error: refused } = await client.POST("/v1/assistant/conversations", { body: { mode, target_id: target.id } });
      if (!data) throw refused;
      const path = conversationPath(data);
      if (path) navigate(path);
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button variant="secondary" size={size} onClick={() => void start()} busy={busy} busyLabel={t("ds.busy.starting")}>
        <Bot aria-hidden />
        {t("assistant.change_with.button")}
      </Button>
      {error && (
        <div className="basis-full">
          <ApiErrorMessage error={error} />
        </div>
      )}
    </>
  );
}
