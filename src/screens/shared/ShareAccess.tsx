// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Share an agent or a workflow** (oaf-api#154). An agent or a workflow is seen by whoever made it,
 * by admins and owners, and by the people and teams it is shared with (M01 6.1). This is the way to
 * share it from its page.
 *
 * - The button is offered to whoever may change who sees it: its creator, an admin or an owner
 *   (`setResourceAccess`). It is a hint; the service decides the call either way.
 * - The dialog reads `getResourceAccess` and lists the people by name and the teams by name. A person
 *   is added as **Can use** or **Can edit**. The actions behind each are the shareable ones M06 and M08
 *   declare: for an agent, use is read and run, edit adds edit and test (the tests an editor writes need
 *   `agent.test` to run). For a workflow, starting a run asks `workflow.edit`, so the first level only
 *   lets the person see it and its runs and is worded "Can see"; edit is read and edit.
 * - Save sends the whole list (`PUT` replaces it), with every team share and every share whose
 *   actions match neither level exactly as they came, unless the person changed that row.
 * - A refusal is shown by its code's own words, inside the dialog, which stays open.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { LoaderCircle, Share2, Users, X } from "lucide-react";
import { useState } from "react";
import { walkPages } from "../../api/paging";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi, useMe } from "../../api/react";
import type { components } from "../../api/schema";
import { Button } from "../../ds/components/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "../../ds/components/dialog";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { DrawIcon } from "../../ds/patterns/DrawIcon";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/share.json";
import { useMemberNames } from "../m06/catalogue";

addCatalogue(words);

type Share = components["schemas"]["ShareView"];
type Access = components["schemas"]["ResourceAccess"];
export type ShareKind = "agent" | "workflow";
type Level = "use" | "edit";

/** The actions behind each level, from the shareable actions of M06 (agents) and M08 (workflows). */
export const SHARE_LEVELS: Record<ShareKind, Record<Level, readonly string[]>> = {
  agent: { use: ["agent.read", "agent.run"], edit: ["agent.read", "agent.run", "agent.edit", "agent.test"] },
  workflow: { use: ["workflow.read"], edit: ["workflow.read", "workflow.edit"] },
};

// Disabled is the DS's own look (bg-disabled, fg-disabled), not a faded copy (feedback states, 7a).
const SELECT = "h-9 min-w-0 rounded-md border border-border-strong bg-surface px-2 text-sm text-fg disabled:border-border disabled:bg-disabled disabled:text-fg-disabled";
const TEAMS_PAGE = 200;

/**
 * Whether this person may change who sees it: an admin, an owner, or its creator unless they are a
 * viewer now. The service lets a creator share whatever their role; a viewer is offered no edit,
 * and changing who may use a thing is one.
 */
export function mayShare(me: { user_id: string; role: string }, createdBy: string): boolean {
  if (me.role === "admin" || me.role === "owner") return true;
  return me.role !== "viewer" && me.user_id === createdBy;
}

function levelOf(kind: ShareKind, actions: readonly string[]): Level | "other" {
  const same = (list: readonly string[]) => list.length === actions.length && list.every((a) => actions.includes(a));
  if (same(SHARE_LEVELS[kind].edit)) return "edit";
  if (same(SHARE_LEVELS[kind].use)) return "use";
  return "other";
}

const accessKey = (kind: ShareKind, id: string) => ["access", kind, id] as const;

interface Props {
  kind: ShareKind;
  id: string;
  name: string;
  createdBy: string;
}

export function ShareButton(props: Props) {
  const t = useT();
  const me = useMe();
  const [open, setOpen] = useState(false);
  if (!mayShare(me, props.createdBy)) return null;
  return (
    <>
      <Button variant="ghost" size="sm" onClick={() => setOpen(true)}>
        <Share2 aria-hidden />
        {t("share.button")}
      </Button>
      {open && <ShareDialog {...props} onClose={() => setOpen(false)} />}
    </>
  );
}

export function ShareDialog({ kind, id, name, onClose }: Props & { onClose(): void }) {
  const t = useT();
  const client = useApi();
  const access = useQuery({
    queryKey: accessKey(kind, id),
    retry: false,
    // Read afresh each time the dialog opens and forgotten when it closes: the form starts from this
    // answer and Save sends the whole list, so an earlier answer would put back a share removed since.
    gcTime: 0,
    refetchOnWindowFocus: false,
    queryFn: async (): Promise<Access> => {
      const { data, error } = await client.GET("/v1/access/{target_kind}/{target_id}", { params: { path: { target_kind: kind, target_id: id } } });
      if (!data) throw error;
      return data;
    },
  });
  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent>
        <DialogTitle>{t("share.title", { name })}</DialogTitle>
        <DialogDescription>{t(kind === "agent" ? "share.body_agent" : "share.body_workflow")}</DialogDescription>
        {access.error ? (
          <>
            <ApiErrorMessage error={asErrorBody(access.error)} />
            <DialogFooter>
              <Button variant="secondary" onClick={onClose}>
                {t("ds.cancel")}
              </Button>
            </DialogFooter>
          </>
        ) : access.data ? (
          <ShareForm kind={kind} id={id} access={access.data} onClose={onClose} />
        ) : (
          // Loading (d-activity loading A): the spinner and the words in the activity tone, said politely.
          <p role="status" aria-busy="true" className="inline-flex items-center gap-inline-xs text-sm font-medium text-activity">
            <LoaderCircle aria-hidden className="size-icon-sm shrink-0 fb-spin" />
            {t("share.loading")}
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}

function ShareForm({ kind, id, access, onClose }: { kind: ShareKind; id: string; access: Access; onClose(): void }) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const members = useMemberNames(true);
  const teamShares = access.shares.filter((s) => s.user_id == null);
  const teams = useQuery({
    queryKey: ["teams"],
    enabled: teamShares.length > 0,
    staleTime: 60_000,
    // Every page of the largest size, so a team past a short or empty first page is still named. A team
    // the read does not reach (it failed, or ran past its bound) is shown as "A team", and its share is kept.
    queryFn: async () => {
      const all = await walkPages(async (cursor) => {
        const { data, error } = await client.GET("/v1/teams", { params: { query: { limit: TEAMS_PAGE, cursor } } });
        if (!data) throw error;
        return data;
      });
      return new Map(all.map((team) => [team.team_id, team.name]));
    },
  });
  // The person shares, in the order they came; a row keeps its actions until its level is changed.
  const [people, setPeople] = useState<{ user_id: string; actions: readonly string[] }[]>(() =>
    access.shares.flatMap((s) => (s.user_id ? [{ user_id: s.user_id, actions: s.actions }] : [])),
  );
  const [pick, setPick] = useState("");
  const [pickLevel, setPickLevel] = useState<Level>("use");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);

  const nameOf = (userId: string) => members.data?.get(userId) ?? t("share.a_member");
  const levelWord = (level: Level | "other") => t(level === "use" ? `share.level.use_${kind}` : `share.level.${level}`);
  const candidates = [...(members.data ?? new Map<string, string>()).entries()]
    .filter(([userId]) => userId !== access.created_by && !people.some((p) => p.user_id === userId))
    .sort((a, b) => a[1].localeCompare(b[1]));

  const add = () => {
    if (pick === "") return;
    setPeople((rows) => [...rows, { user_id: pick, actions: SHARE_LEVELS[kind][pickLevel] }]);
    setPick("");
  };
  const save = async () => {
    setBusy(true);
    setError(null);
    const shares: Share[] = [...teamShares, ...people.map((p) => ({ user_id: p.user_id, actions: [...p.actions] }))];
    try {
      const { data, error: refused } = await client.PUT("/v1/access/{target_kind}/{target_id}", {
        params: { path: { target_kind: kind, target_id: id } },
        body: { shares },
      });
      if (!data) throw refused;
      queryClient.setQueryData(accessKey(kind, id), data);
      onClose();
    } catch (thrown) {
      setError(asErrorBody(thrown));
      setBusy(false);
    }
  };

  return (
    <>
      <p className="text-sm text-fg-muted">{t("share.made_by", { name: nameOf(access.created_by) })}</p>
      {people.length === 0 && teamShares.length === 0 ? (
        // Empty (empty A, compact for a dialog): the empty tone's mark, drawn once, beside the words.
        <p className="flex items-center gap-inline-xs text-sm" data-testid="share-nobody">
          <span aria-hidden className="inline-grid size-7 shrink-0 place-items-center rounded-pill bg-empty-bg text-empty">
            <DrawIcon icon={Users} illustrate className="size-icon-sm" />
          </span>
          {t("share.nobody")}
        </p>
      ) : (
        <ul className="grid gap-2">
          {teamShares.map((s) => (
            <li key={`team:${s.team_id}`} className="flex items-center justify-between gap-2 text-sm">
              <span>{t("share.team", { name: (s.team_id && teams.data?.get(s.team_id)) || t("share.a_team") })}</span>
              <span className="text-fg-muted">{levelWord(levelOf(kind, s.actions))}</span>
            </li>
          ))}
          {people.map((p) => {
            const who = nameOf(p.user_id);
            const level = levelOf(kind, p.actions);
            return (
              <li key={`user:${p.user_id}`} className="flex items-center justify-between gap-2 text-sm">
                <span className="min-w-0 truncate">{who}</span>
                <span className="flex items-center gap-1">
                  <select
                    aria-label={t("share.level_label", { name: who })}
                    className={SELECT}
                    value={level}
                    disabled={busy}
                    onChange={(e) => {
                      const next = e.target.value as Level;
                      setPeople((rows) => rows.map((r) => (r.user_id === p.user_id ? { ...r, actions: SHARE_LEVELS[kind][next] } : r)));
                    }}
                  >
                    {level === "other" && <option value="other">{levelWord("other")}</option>}
                    <option value="use">{levelWord("use")}</option>
                    <option value="edit">{levelWord("edit")}</option>
                  </select>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={t("share.remove", { name: who })}
                    disabled={busy}
                    onClick={() => setPeople((rows) => rows.filter((r) => r.user_id !== p.user_id))}
                  >
                    <X aria-hidden />
                  </Button>
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {members.error && <ApiErrorMessage error={asErrorBody(members.error)} />}
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label={t("share.add_person")} className={`${SELECT} flex-1`} value={pick} disabled={busy} onChange={(e) => setPick(e.target.value)}>
          <option value="">{t("share.choose_person")}</option>
          {candidates.map(([userId, who]) => (
            <option key={userId} value={userId}>
              {who}
            </option>
          ))}
        </select>
        <select aria-label={t("share.add_level")} className={SELECT} value={pickLevel} disabled={busy} onChange={(e) => setPickLevel(e.target.value as Level)}>
          <option value="use">{levelWord("use")}</option>
          <option value="edit">{levelWord("edit")}</option>
        </select>
        <Button
          variant="secondary"
          size="sm"
          disabledReason={busy ? t("ds.disabled.busy") : pick === "" ? t("share.pick_first") : undefined}
          onClick={add}
        >
          {t("share.add")}
        </Button>
      </div>
      {error && <ApiErrorMessage error={error} />}
      <DialogFooter>
        <Button variant="secondary" onClick={onClose} disabledReason={busy ? t("ds.disabled.busy") : undefined}>
          {t("ds.cancel")}
        </Button>
        <Button variant="primary" onClick={() => void save()} busy={busy} busyLabel={t("ds.busy.saving")}>
          {t("share.save")}
        </Button>
      </DialogFooter>
    </>
  );
}
