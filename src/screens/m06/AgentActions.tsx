// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The agent's lifecycle actions** (one lifecycle: draft → published → its next version, changed
 * by Edit next version while the live one serves, OpenAgenticFramework#597):
 *
 * - **Unpublish** (`stopAgent`; the button said "Stop" until OpenAgenticFramework#593, which read like
 *   halting a run): the agent is a draft again and its entry points go off; running runs
 *   finish unless the person also asks to cancel them. Versions that published workflows pin keep
 *   working for them.
 * - **Copy** (`copyAgent`): a new draft of this person's, opened at once; the original is untouched. The copy gets a
 *   robot of its own (intent 3.12), shown and changeable in the dialog as in New agent, and sent as `avatar_seed`.
 * - **Delete** (`deleteAgent`): refused with `agent.referenced` while anything pins one of its
 *   versions, and the dialog then lists what does.
 *
 * Each is asked in a dialog, shows a refusal by its key inside the dialog, and leaves the dialog open
 * until it succeeds or is closed. Publish is the profile's own button (the tests panel's publish
 * dialog, oaf-ui#18, replaces it).
 */
import { useQueryClient } from "@tanstack/react-query";
import { Copy, CircleStop, Trash2 } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { isNeverPublished } from "../../api/liveVersion";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import { Button } from "../../ds/components/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "../../ds/components/dialog";
import { Field } from "../../ds/components/form";
import { Input } from "../../ds/components/input";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import feedbackWords from "../../i18n/lazy/agentFeedback.json";
import agentsScreenWords from "../../i18n/lazy/agentsScreen.json";
import { navigate } from "../../shell/router";
import type { Agent } from "./agents";
import { RobotRow } from "./RobotChoice";
import { noteRobotTaken, robotWasTaken, useNewRobot } from "./robotSeeds";

addCatalogue(feedbackWords);
addCatalogue(agentsScreenWords);

type Referrer = { kind: string; id: string; version: number };

function referrersOf(error: ApiErrorBody | null): Referrer[] {
  const list = error?.error.code === "agent.referenced" ? error.error.details?.referrers : undefined;
  return Array.isArray(list) ? (list as Referrer[]) : [];
}

/**
 * Opened from its own button (`trigger`), or from outside (`open` + `onOpenChange`: the agent page's ⋯
 * menu, whose items cannot hold a dialog that must outlive the menu).
 */
interface Controlled {
  open?: boolean;
  onOpenChange?(open: boolean): void;
}

function ActionDialog(props: Controlled & {
  trigger(open: () => void): ReactNode;
  title: string;
  description: string;
  confirm: string;
  /** Why confirming cannot be done yet (shown under the button, which stays focusable). */
  disabledReason?: string;
  /** The gerund the confirm button says while its call runs ("Deleting", `ds.busy.*`). */
  busyLabel: string;
  onConfirm(): Promise<ApiErrorBody | null>;
  children?: ReactNode;
  onOpen?(): void;
}) {
  const t = useT();
  const [ownOpen, setOwnOpen] = useState(false);
  const controlled = props.open !== undefined;
  const open = controlled ? props.open : ownOpen;
  const setOpen = (next: boolean) => (controlled ? props.onOpenChange?.(next) : setOwnOpen(next));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const referrers = referrersOf(error);
  return (
    <>
      {!controlled &&
        props.trigger(() => {
          setError(null);
          props.onOpen?.();
          setOpen(true);
        })}
      {open && (
        <Dialog open onOpenChange={(isOpen) => !isOpen && !busy && setOpen(false)}>
          <DialogContent>
            <DialogTitle>{props.title}</DialogTitle>
            <DialogDescription>{props.description}</DialogDescription>
            {props.children}
            {/* What pins the agent is part of the refusal: listed inside its notice, not after it. */}
            {error && (
              <ApiErrorMessage error={error}>
                {referrers.length > 0 && (
                  <ul aria-label={t("agents.profile.referrers")} className="grid gap-1 text-sm">
                    {referrers.map((r) => (
                      <li key={`${r.kind}:${r.id}:${r.version}`}>{t("agents.profile.referrer", { kind: r.kind, id: r.id, version: r.version })}</li>
                    ))}
                  </ul>
                )}
              </ApiErrorMessage>
            )}
            <DialogFooter>
              {/* Held only while the confirm's own call runs; the busy button beside it says why. */}
              <Button variant="secondary" onClick={() => setOpen(false)} disabled={busy}>
                {t("ds.cancel")}
              </Button>
              <Button
                variant="primary"
                busy={busy}
                busyLabel={props.busyLabel}
                disabledReason={props.disabledReason}
                onClick={async () => {
                  setBusy(true);
                  setError(null);
                  const refused = await props.onConfirm();
                  setBusy(false);
                  if (refused) setError(refused);
                  else setOpen(false);
                }}
              >
                {props.confirm}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}

export function StopAgent({ agent, onStopped, ...controlled }: Controlled & { agent: Agent; onStopped(): Promise<void> }) {
  const t = useT();
  const client = useApi();
  const [cancelRunning, setCancelRunning] = useState(false);
  return (
    <ActionDialog
      {...controlled}
      trigger={(open) => (
        <Button size="sm" variant="secondary" onClick={open}>
          <CircleStop aria-hidden />
          {t("agents.profile.stop")}
        </Button>
      )}
      onOpen={() => setCancelRunning(false)}
      title={t("agents.profile.stop_title", { name: agent.name })}
      description={t("agents.profile.stop_body")}
      confirm={t("agents.profile.stop")}
      busyLabel={t("ds.busy.updating")}
      onConfirm={async () => {
        const { data, error } = await client.POST("/v1/agents/{agent_id}/stop", {
          params: { path: { agent_id: agent.id } },
          body: { cancel_running: cancelRunning },
        });
        if (!data) return asErrorBody(error);
        await onStopped();
        return null;
      }}
    >
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" className="size-4 accent-accent" checked={cancelRunning} onChange={(e) => setCancelRunning(e.target.checked)} />
        {t("agents.profile.stop_cancel_running")}
      </label>
    </ActionDialog>
  );
}

export function CopyAgent({ agent, ...controlled }: Controlled & { agent: Agent }) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  // Opened from outside, the dialog mounts open: the default name is its first value.
  const [name, setName] = useState(() => (controlled.open ? t("agents.profile.copy_default_name", { name: agent.name }) : ""));
  // The robot the copy will have, as the dialog's robot row shows it; none while the first one is read (the API then
  // picks a free one).
  const robot = useRef<string | null>(null);
  // While the copy is made the robot row holds still, as New agent's does.
  const [copying, setCopying] = useState(false);
  return (
    <ActionDialog
      {...controlled}
      trigger={(open) => (
        <Button size="sm" variant="secondary" onClick={open}>
          <Copy aria-hidden />
          {t("agents.profile.copy")}
        </Button>
      )}
      onOpen={() => setName(t("agents.profile.copy_default_name", { name: agent.name }))}
      title={t("agents.profile.copy_title")}
      description={t("agents.profile.copy_body")}
      confirm={t("agents.profile.copy")}
      busyLabel={t("ds.busy.creating")}
      disabledReason={name.trim() === "" ? t("agent_feedback.copy_name_first") : undefined}
      onConfirm={async () => {
        // The seed sent is the one the answer is compared with, whatever the row shows by the time it comes back.
        const sent = robot.current;
        setCopying(true);
        try {
          const { data, error } = await client.POST("/v1/agents/{agent_id}/copy", {
            params: { path: { agent_id: agent.id } },
            body: { name: name.trim().slice(0, 120), avatar_seed: sent ?? undefined },
          });
          if (!data) return asErrorBody(error);
          // Another agent took the robot just before: the copy's page says so beside its robot.
          if (sent !== null && robotWasTaken(sent, data.avatar_seed)) noteRobotTaken(data.id, sent);
          void queryClient.invalidateQueries({ queryKey: ["agents"] });
          navigate(`/agents/${encodeURIComponent(data.id)}`);
          return null;
        } finally {
          setCopying(false);
        }
      }}
    >
      <Field label={t("agents.profile.copy_name")}>{(p) => <Input {...p} value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />}</Field>
      <CopyRobot
        pictured={(agent.avatar_file_id ?? null) !== null}
        disabled={copying}
        onSeed={(seed) => {
          robot.current = seed;
        }}
      />
    </ActionDialog>
  );
}

/** The copy's robot row (mounted with the dialog's body, so its batch is read only once the dialog opens). */
function CopyRobot({ pictured, disabled, onSeed }: { pictured: boolean; disabled: boolean; onSeed(seed: string | null): void }) {
  const t = useT();
  const label = useId();
  const robot = useNewRobot();
  useEffect(() => {
    onSeed(robot.seed);
  }, [robot.seed, onSeed]);
  return (
    <div className="grid gap-stack-sm">
      <span id={label} className="text-sm font-medium text-fg">
        {t("agents.new_agent.robot")}
      </span>
      {/* A copy keeps the original's picture: its robot shows only where there is none. */}
      <RobotRow agentId="" labelledBy={label} disabled={disabled} idle={t(pictured ? "agents.new_agent.robot_hint_picture" : "agents.new_agent.robot_hint")} {...robot} />
    </div>
  );
}

/**
 * Delete, or for an agent never published, Discard draft: the same call, said as what is lost (a draft
 * and everything set in it), as the builders' Discard says it (`DiscardBuild`). A stopped agent reads
 * `state: "draft"` too, but it was published and keeps its versions: it is deleted, never discarded
 * (`isNeverPublished`). Either way Home's lists are read again; a discarded draft goes Home, as from the
 * builder, where it was listed; a deleted agent goes back to Agents.
 */
export function DeleteAgent({ agent, ...controlled }: Controlled & { agent: Agent }) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const draft = isNeverPublished(agent);
  return (
    <ActionDialog
      {...controlled}
      trigger={(open) => (
        <Button size="sm" variant="ghost" onClick={open}>
          <Trash2 aria-hidden />
          {t(draft ? "agents.profile.discard_draft" : "agents.profile.delete")}
        </Button>
      )}
      title={t(draft ? "agents.profile.discard_title" : "agents.profile.delete_title", { name: agent.name })}
      description={draft ? t("agents.profile.discard_body", { name: agent.name }) : t("agents.profile.delete_body")}
      confirm={t(draft ? "agents.profile.discard" : "agents.profile.delete")}
      busyLabel={t(draft ? "ds.busy.discarding" : "ds.busy.deleting")}
      onConfirm={async () => {
        const { response, error } = await client.DELETE("/v1/agents/{agent_id}", { params: { path: { agent_id: agent.id } } });
        if (response.status !== 204) return asErrorBody(error);
        void queryClient.invalidateQueries({ queryKey: ["agents"] });
        void queryClient.invalidateQueries({ queryKey: ["home"] });
        void queryClient.invalidateQueries({ queryKey: ["assistant"] });
        navigate(draft ? "/" : "/agents");
        return null;
      }}
    />
  );
}
