// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The agent's `git` engine setting** (oaf-ui#105): the connection its run's checkout comes
 * through, and the ref that checkout starts from.
 *
 * Why this screen exists: publish refuses a built-in `files.*` or `git.*` tool on an agent with no `git`
 * setting (`agent.setting_unsupported`), and **no screen wrote the field**, so an agent given any
 * acting tool could never be published — it stayed a draft with "The chosen engine does not support
 * one of these settings." on it. Every acting built-in tool is one of those prefixes
 * (`files.write` is declared `read` and raises no approval), so without this the product cannot
 * give an agent a tool that acts.
 *
 * Three rules this control follows, each of them a refusal oaf-api would otherwise raise after the
 * person had finished:
 *
 * - **Only `github_token` connections are offered.** Any other kind is refused at publish, so it is
 *   never in the list (`useGitConnections`).
 * - **Both fields or neither.** `GitSetting` forbids extras and requires `connection_id` and
 *   `base_ref`, so a half-filled pair is held back from the draft rather than written and refused.
 * - **The ref is bounded as oaf-api bounds it** (`BASE_REF`): it reaches `git clone` in the box, so
 *   no leading `-`, no whitespace, no `..`, no `@{`.
 *
 * Shown only when the agent's engine declares `git` in `supported_settings`, and read-only once the
 * agent is published, like the rest of the profile.
 */
import { useId } from "react";
import { Field } from "../../ds/components/form";
import { Input } from "../../ds/components/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../ds/components/select";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import agentsScreenWords from "../../i18n/lazy/agentsScreen.json";
import type { Agent } from "./agents";
import { useTools } from "./catalogue";
import { useEngines, useGitConnections } from "./engineGit";
import { builtinToolIds, gitSettingProblem, gitStoredMalformed, type DraftValues, type GitContext } from "./draft";

addCatalogue(agentsScreenWords);

/** The value the Select carries for "no checkout", since an empty string is not a valid item. */
const NONE = "__none__";

export function EngineGitSetting({
  agent,
  engineId,
  engineVersion,
  values,
  setValues,
  editable,
  hasGitKey = false,
}: {
  /** The agent as stored, for the one question the form's two strings cannot answer. */
  agent: Agent | null | undefined;
  engineId: string | null | undefined;
  engineVersion: string | null | undefined;
  values: DraftValues;
  setValues: (update: (values: DraftValues) => DraftValues) => void;
  editable: boolean;
  /** Whether the agent's stored `engine_settings` names `git` at all, however malformed. */
  hasGitKey?: boolean;
}) {
  const t = useT();
  const id = useId();
  const engines = useEngines();
  const connections = useGitConnections();
  const tools = useTools(values.tools.length > 0);

  const engine = (engines.data?.items ?? []).find(
    (candidate) => candidate.engine_id === engineId && candidate.version === engineVersion,
  );
  // **Nothing is rendered while the engines read is in flight or has failed**, because a control
  // that wrote `git` to an engine which does not support it would be refused at publish. That is a
  // deliberate silence and not a judgement that the engine lacks the setting: the two are
  // indistinguishable from here, and the quiet choice is the one that cannot write a bad value.
  if (!engine || !engine.supported_settings.includes("git")) return null;

  const chosen = values.gitConnectionId === "" ? NONE : values.gitConnectionId;
  const offered = connections.data ?? [];
  const none = offered.length === 0;

  // **One function decides, and this is its report.** `gitSettingProblem` is what the save gate
  // reads; the message below is the same verdict in words. The first form of this screen computed
  // its warnings separately, so it could warn about a value the save then wrote.
  const ctx: GitContext = {
    eligible: connections.isSuccess ? offered.map((c) => c.id) : null,
    engineSupportsGit: true, // this component only renders when the engine declares `git`
    storedMalformed: hasGitKey && gitStoredMalformed(agent),
    builtinTools: builtinToolIds(tools.data),
  };
  const problem = gitSettingProblem(values, ctx);
  const MESSAGE: Record<string, string> = {
    half_filled: "agents.profile.git_half",
    ref_invalid: "agents.profile.git_base_ref_bad",
    connection_not_eligible: "agents.profile.git_unknown_connection",
    tool_needs_checkout: "agents.profile.git_tool_needs_one",
    stored_malformed: "agents.profile.git_stored_malformed",
    engine_cannot_hold_git: "agents.profile.git_unknown_connection",
  };

  if (!editable) {
    return (
      <section aria-labelledby={`${id}-git`} className="grid gap-2 rounded-lg border border-border bg-surface p-4">
        <h3 id={`${id}-git`} className="font-medium">
          {t("agents.profile.git_setting")}
        </h3>
        <p className="text-sm text-fg-muted">
          {values.gitConnectionId === ""
            ? t("agents.profile.git_none")
            : t("agents.profile.git_shown", { connection: values.gitConnectionId, ref: values.gitBaseRef })}
        </p>
      </section>
    );
  }

  return (
    <section aria-labelledby={`${id}-git`} className="grid gap-3 rounded-lg border border-border bg-surface p-4">
      <h3 id={`${id}-git`} className="font-medium">
        {t("agents.profile.git_setting")}
      </h3>
      <p className="text-sm text-fg-muted">{t("agents.profile.git_body")}</p>

      {none && <p className="text-sm text-fg-muted">{t("agents.profile.git_no_connections")}</p>}
      {problem !== null && problem !== "ref_invalid" && problem !== "half_filled" && (
        <p className="text-sm text-fg-danger">{t(MESSAGE[problem])}</p>
      )}

      <div className="grid gap-3 sm:max-w-md">
        <Field
          label={t("agents.profile.git_connection")}
          error={problem === "half_filled" && values.gitConnectionId === "" ? t("agents.profile.git_half") : undefined}
        >
          {(p) => (
            <Select
              value={chosen}
              // **Never disabled.** With no eligible connection the picker still has to offer "No
              // repository", or somebody holding a wrong-kind or deleted connection cannot clear
              // it -- and clearing only the branch fails pair validation, so they would be stuck
              // with a draft that can never publish.
              onValueChange={(next) =>
                setValues((held) => ({ ...held, gitConnectionId: next === NONE ? "" : next }))
              }
            >
              <SelectTrigger id={p.id}>
                <SelectValue placeholder={t("ds.select.placeholder")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>{t("agents.profile.git_no_checkout")}</SelectItem>
                {(connections.data ?? []).map((connection) => (
                  <SelectItem key={connection.id} value={connection.id}>
                    {connection.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>

        {/* The design system has an `error` slot; the refusals oaf-api would raise at publish are
            shown there, on the field they are about, rather than as loose text under the section. */}
        <Field
          label={t("agents.profile.git_base_ref")}
          description={t("agents.profile.git_base_ref_hint")}
          error={
            problem === "ref_invalid"
              ? t("agents.profile.git_base_ref_bad")
              : problem === "half_filled" && values.gitBaseRef.trim() === ""
                ? t("agents.profile.git_half")
                : undefined
          }
        >
          {(p) => (
            <Input
              id={p.id}
              value={values.gitBaseRef}
              onChange={(e) => setValues((held) => ({ ...held, gitBaseRef: e.target.value }))}
            />
          )}
        </Field>
      </div>

    </section>
  );
}

export default EngineGitSetting;
