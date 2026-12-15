// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The workflow builder's routes** (Phase 4 Task 8c; oaf-ui#120).
 *
 * - `/workflows/build` (`WorkflowBuildStart`) asks for the workflow in a sentence, opens a `build_workflow`
 *   conversation and sends that sentence as its first message.
 * - `/workflows/build/<conversation>` is the builder's canvas (`WorkflowBuilderCanvas`): the workflow page's
 *   canvas with ONE right panel, Assistant · Edit · Steps · History, as the agent builder has it.
 */
import { Workflow as WorkflowIcon } from "lucide-react";
import { useState } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi, useMyActions } from "../../api/react";
import { Button } from "../../ds/components/button";
import { Field, Form } from "../../ds/components/form";
import { Textarea } from "../../ds/components/input";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Page, PageHeader } from "../../ds/patterns/Page";
import { BuilderModelLine } from "./BuilderModelLine";
import { useT } from "../../i18n";
import { navigate } from "../../shell/router";
import { WORKFLOW_EDIT } from "../m08/workflows";
import { ASSISTANT_CONVERSE, BUILD_WORKFLOW_PATH, rememberUnstored } from "./assistant";
import { BuildWithoutAskingStart, switchOnBeforeFirstMessage } from "./buildWithoutAsking";
import { addCatalogue } from "../../i18n/lazy";
import builderWords from "../../i18n/lazy/builderWords.json";

// The builders' own words (OpenAgenticFramework#643): the log, the card and a change conversation.
addCatalogue(builderWords);

/** `/workflows/build`: the workflow in one sentence, then the split view. */
export function WorkflowBuildStart() {
  const t = useT();
  const client = useApi();
  const actions = useMyActions();
  const mayBuild = actions.has(WORKFLOW_EDIT) && actions.has(ASSISTANT_CONVERSE);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [withoutAsking, setWithoutAsking] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);

  const start = async () => {
    const sentence = text.trim();
    if (sentence === "" || busy) return;
    setBusy(true);
    setError(null);
    try {
      const opened = await client.POST("/v1/assistant/conversations", { body: { mode: "build_workflow" } });
      if (!opened.data) throw opened.error;
      // The build's switch goes on before its first message, so that request already runs under it.
      if (withoutAsking) await switchOnBeforeFirstMessage(client, opened.data.id);
      const sent = await client.POST("/v1/assistant/conversations/{conversation_id}/messages", {
        params: { path: { conversation_id: opened.data.id } },
        body: { text: sentence },
      });
      if (!sent.data) throw sent.error;
      // The chat shows it at once, though the engine stores it only when the turn ends (oaf-ui#123).
      rememberUnstored(opened.data.id, sentence, 0);
      navigate(`${BUILD_WORKFLOW_PATH}/${encodeURIComponent(opened.data.id)}`);
    } catch (thrown) {
      // What was typed stays: a refusal costs a correction, not a retype.
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Page width="form">
      <PageHeader title={t("assistant.workflow_builder.start_title")} />
      <BuilderModelLine />
      <p className="text-sm text-fg-muted">{t("assistant.workflow_builder.start_body")}</p>
      {error && <ApiErrorMessage error={error} />}
      {mayBuild ? (
        <Form
          onSubmit={(e) => {
            e.preventDefault();
            void start();
          }}
        >
          <Field label={t("assistant.workflow_builder.describe")}>{(p) => <Textarea {...p} value={text} onChange={(e) => setText(e.target.value)} maxLength={20_000} />}</Field>
          <div className="flex flex-wrap items-center gap-4">
            <Button type="submit" className="w-fit" disabled={busy || text.trim() === ""}>
              <WorkflowIcon aria-hidden />
              {busy ? t("assistant.workflow_builder.starting") : t("assistant.workflow_builder.start")}
            </Button>
            <BuildWithoutAskingStart on={withoutAsking} onChange={setWithoutAsking} disabled={busy} />
          </div>
        </Form>
      ) : (
        <p className="text-sm text-fg-muted">{t("assistant.workflow_builder.not_allowed")}</p>
      )}
    </Page>
  );
}

/** `/workflows/build/<conversation>`: the builder's canvas (oaf-ui#120, `WorkflowBuilderCanvas`). */
export { default } from "./WorkflowBuilderCanvas";
export { listAllChanges, workflowOf } from "./builderChanges";
