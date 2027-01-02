// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Share an agent or a workflow** (oaf-api#154). An agent or a workflow is seen by whoever made it,
 * by admins and owners, and by the people and teams it is shared with (M01 6.1). This is the way to
 * share it from its page.
 *
 * - The button is offered to whoever may change who sees it: its creator, an admin or an owner
 *   (`setResourceAccess`). It is a hint; the service decides the call either way.
 * - The dialog reads `getResourceAccess` and lists the teams, then the people, by name (oaf-ui#436). A
 *   team or a person is added from one picker, teams and people each under their own heading, as
 *   **Can use** or **Can edit**, and a team row has the same level choice and Remove as a person row.
 *   The actions behind each are the shareable ones M06 and M08 declare: for an agent, use is read and
 *   run, edit adds edit and test (the tests an editor writes need `agent.test` to run). For a workflow,
 *   starting a run asks `workflow.edit`, so the first level only lets the person see it and its runs
 *   and is worded "Can see"; edit is read and edit.
 * - Save sends the whole list (`PUT` replaces it), with every share whose actions match neither level
 *   exactly as it came, unless the person changed that row. A share to a team the read cannot name
 *   stays as "A team" and is kept.
 * - A team deleted while the dialog is open makes Save fail with `auth.team_not_found`: the dialog reads
 *   the teams again, marks that row and says what to do.
 * - A refusal is shown by its code's own words, inside the dialog, which stays open.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleAlert, LoaderCircle, Share2, User, Users, X, type LucideIcon } from "lucide-react";
import { useId, useState } from "react";
import { walkPages } from "../../api/paging";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi, useMe } from "../../api/react";
import { Link } from "../../shell/router";
import type { components } from "../../api/schema";
import { Button } from "../../ds/components/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "../../ds/components/dialog";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { DrawIcon } from "../../ds/patterns/DrawIcon";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/share.json";
import { useMemberNames } from "../m06/catalogue";
import { mayInvite } from "../settings/mayInvite";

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
      {/* A narrower inset on a phone: at 200 % text the default one leaves "Puede editar" no room in its
          select, which cannot wrap. */}
      <DialogContent className="p-4 sm:p-6">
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


/** A row of the list: a team share or a person share, with the actions it holds until its level is changed. */
type Row = { team_id: string; actions: readonly string[] } | { user_id: string; actions: readonly string[] };
const rowKey = (r: Row) => ("team_id" in r ? `team:${r.team_id}` : `user:${r.user_id}`);

function ShareForm({ kind, id, access, onClose }: { kind: ShareKind; id: string; access: Access; onClose(): void }) {
  const t = useT();
  const me = useMe();
  const client = useApi();
  const queryClient = useQueryClient();
  const members = useMemberNames(true);
  const teams = useQuery({
    queryKey: ["teams"],
    // Read afresh each time the dialog opens, so a team deleted in Settings a moment ago is not offered.
    staleTime: 0,
    // Every page of the largest size, so a team past a short or empty first page is still named and
    // offered. A team the read does not reach (it failed, or ran past its bound) is shown as "A team",
    // and its share is kept.
    queryFn: async () => {
      const all = await walkPages(async (cursor) => {
        const { data, error } = await client.GET("/v1/teams", { params: { query: { limit: TEAMS_PAGE, cursor } } });
        if (!data) throw error;
        return data;
      });
      return new Map(all.map((team) => [team.team_id, team.name]));
    },
  });
  // Teams first, then people, each in the order they came; a share naming neither is dropped, as the
  // service allows no such share.
  const [rows, setRows] = useState<Row[]>(() => [
    ...access.shares.flatMap((s): Row[] => (s.user_id == null && s.team_id ? [{ team_id: s.team_id, actions: s.actions }] : [])),
    ...access.shares.flatMap((s): Row[] => (s.user_id ? [{ user_id: s.user_id, actions: s.actions }] : [])),
  ]);
  const pickerId = useId();
  const [pick, setPick] = useState("");
  const [pickLevel, setPickLevel] = useState<Level>("use");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  // Teams deleted while the dialog was open, with the name they had, found after Save was refused.
  const [gone, setGone] = useState<{ team_id: string; name: string | undefined }[]>([]);

  const nameOf = (userId: string) => members.data?.get(userId) ?? t("share.a_member");
  const teamName = (teamId: string) => teams.data?.get(teamId) ?? gone.find((g) => g.team_id === teamId)?.name;
  const levelWord = (level: Level | "other") => t(level === "use" ? `share.level.use_${kind}` : `share.level.${level}`);
  const byName = (a: [string, string], b: [string, string]) => a[1].localeCompare(b[1]);
  const teamCandidates = [...(teams.data ?? new Map<string, string>()).entries()]
    .filter(([teamId]) => !rows.some((r) => "team_id" in r && r.team_id === teamId))
    .sort(byName);
  const personCandidates = [...(members.data ?? new Map<string, string>()).entries()]
    .filter(([userId]) => userId !== access.created_by && !rows.some((r) => "user_id" in r && r.user_id === userId))
    .sort(byName);
  const stillGone = gone.filter((g) => rows.some((r) => "team_id" in r && r.team_id === g.team_id));

  const add = () => {
    if (pick === "") return;
    const [what, pickedId] = [pick.slice(0, pick.indexOf(":")), pick.slice(pick.indexOf(":") + 1)];
    const actions = SHARE_LEVELS[kind][pickLevel];
    // A team goes after the other teams and above the people; a person goes last.
    setRows((list) =>
      what === "team"
        ? [...list.filter((r) => "team_id" in r), { team_id: pickedId, actions }, ...list.filter((r) => "user_id" in r)]
        : [...list, { user_id: pickedId, actions }],
    );
    setPick("");
  };
  const save = async () => {
    setBusy(true);
    setError(null);
    const shares: Share[] = rows.map((r) =>
      "team_id" in r ? { team_id: r.team_id, actions: [...r.actions] } : { user_id: r.user_id, actions: [...r.actions] },
    );
    try {
      const { data, error: refused } = await client.PUT("/v1/access/{target_kind}/{target_id}", {
        params: { path: { target_kind: kind, target_id: id } },
        body: { shares },
      });
      if (!data) throw refused;
      queryClient.setQueryData(accessKey(kind, id), data);
      onClose();
    } catch (thrown) {
      const body = asErrorBody(thrown);
      // A team in the list was deleted meanwhile: read the teams again and mark the rows whose team is
      // no longer there, so the person knows which one to remove. If none can be told, say it plainly.
      const missing = body.error.code === "auth.team_not_found" ? await findGone() : [];
      if (missing.length > 0) setGone(missing);
      else setError(body);
      setBusy(false);
    }
  };
  const findGone = async () => {
    const before = teams.data;
    const { data: now } = await teams.refetch();
    if (!now) return [];
    return rows.flatMap((r) => ("team_id" in r && !now.has(r.team_id) ? [{ team_id: r.team_id, name: before?.get(r.team_id) }] : []));
  };
  const setLevel = (key: string, next: Level) => setRows((list) => list.map((r) => (rowKey(r) === key ? { ...r, actions: SHARE_LEVELS[kind][next] } : r)));
  const remove = (key: string) => setRows((list) => list.filter((r) => rowKey(r) !== key));

  return (
    <>
      <p className="text-sm text-fg-muted">{t("share.made_by", { name: nameOf(access.created_by) })}</p>
      {rows.length === 0 ? (
        // Empty (empty A, compact for a dialog): the empty tone's mark, drawn once, beside the words.
        <p className="flex items-center gap-inline-xs text-sm" data-testid="share-nobody">
          <span aria-hidden className="inline-grid size-7 shrink-0 place-items-center rounded-pill bg-empty-bg text-empty">
            <DrawIcon icon={Users} illustrate className="size-icon-sm" />
          </span>
          {t("share.nobody")}
        </p>
      ) : (
        <ul className="grid gap-1">
          {rows.map((r) => {
            const key = rowKey(r);
            const level = levelOf(kind, r.actions);
            if ("user_id" in r) {
              const who = nameOf(r.user_id);
              return (
                <ShareRow
                  key={key}
                  icon={User}
                  name={who}
                  levelLabel={t("share.level_label", { name: who })}
                  removeLabel={t("share.remove", { name: who })}
                  {...{ level, busy, levelWord }}
                  onLevel={(next) => setLevel(key, next)}
                  onRemove={() => remove(key)}
                />
              );
            }
            const named = teamName(r.team_id);
            const isGone = stillGone.some((g) => g.team_id === r.team_id);
            const team = named ?? t("share.a_team");
            return (
              <ShareRow
                key={key}
                icon={Users}
                name={team}
                note={isGone ? t("share.team_gone") : named ? t("share.team_word") : undefined}
                noteDanger={isGone}
                levelLabel={named ? t("share.level_label_team", { name: named }) : t("share.level_label", { name: team })}
                removeLabel={named ? t("share.remove_team", { name: named }) : t("share.remove", { name: team })}
                {...{ level, busy, levelWord }}
                onLevel={(next) => setLevel(key, next)}
                onRemove={() => remove(key)}
              />
            );
          })}
        </ul>
      )}
      {members.error && <ApiErrorMessage error={asErrorBody(members.error)} />}
      {teams.error && <ApiErrorMessage error={asErrorBody(teams.error)} />}
      {/* The words sit above the picker, not in it: a native select cannot wrap, so at large text sizes a
          long prompt inside it would be cut. */}
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={pickerId} className="basis-full text-sm font-medium">
          {t("share.add_who")}
        </label>
        <select id={pickerId} className={`${SELECT} basis-full`} value={pick} disabled={busy} onChange={(e) => setPick(e.target.value)}>
          <option value="">{t("share.choose_who")}</option>
          {teamCandidates.length > 0 && (
            <optgroup label={t("share.group_teams")}>
              {teamCandidates.map(([teamId, team]) => (
                <option key={teamId} value={`team:${teamId}`}>
                  {team}
                </option>
              ))}
            </optgroup>
          )}
          {personCandidates.length > 0 && (
            <optgroup label={t("share.group_people")}>
              {personCandidates.map(([userId, who]) => (
                <option key={userId} value={`user:${userId}`}>
                  {who}
                </option>
              ))}
            </optgroup>
          )}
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
      {teams.data?.size === 0 && (
        // No team to offer yet: say so, and point to where teams are made for whoever may make one.
        <p className="pt-1 text-xs text-fg-muted" data-testid="share-no-teams">
          {t("share.no_teams")}
          {mayInvite(me.role) && (
            <>
              {" "}
              <Link href="/settings/teams" onClick={onClose} className="hit-target font-medium text-accent underline underline-offset-4">
                {t("share.no_teams_link")}
              </Link>
            </>
          )}
        </p>
      )}
      {stillGone.length > 0 && (
        // The same look as ApiErrorMessage, in words that name the team and the way out.
        <div role="alert" data-tone="danger" className="fb-enter flex items-start gap-2 rounded-md border border-border bg-surface px-3 py-2 text-sm text-danger">
          <CircleAlert aria-hidden className="fb-pop mt-0.5 size-4 shrink-0" />
          <p className="min-w-0 flex-1 wrap-anywhere">
            {stillGone.length === 1 && stillGone[0].name ? t("share.team_gone_named", { name: stillGone[0].name }) : t("share.team_gone_some")}
          </p>
        </div>
      )}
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

interface ShareRowProps {
  icon: LucideIcon;
  name: string;
  /** A short word under the name ("Team"), in the danger tone when `noteDanger`. */
  note?: string;
  noteDanger?: boolean;
  level: Level | "other";
  levelLabel: string;
  removeLabel: string;
  busy: boolean;
  levelWord(level: Level | "other"): string;
  onLevel(next: Level): void;
  onRemove(): void;
}

/**
 * One share: a mark (a person or a group), the name, the level and Remove. Side by side from `sm`; on a
 * phone Remove sits beside the name and the level takes the whole row under it.
 */
function ShareRow({ icon: Icon, name, note, noteDanger, level, levelLabel, removeLabel, busy, levelWord, onLevel, onRemove }: ShareRowProps) {
  return (
    <li className="grid min-h-11 grid-cols-[1.75rem_minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-1 py-1 text-sm sm:grid-cols-[1.75rem_minmax(0,1fr)_auto_auto] sm:py-0">
      <span aria-hidden className="inline-grid size-7 place-items-center rounded-pill bg-inset text-fg-muted">
        <Icon aria-hidden className="size-icon-sm" />
      </span>
      <span className="grid min-w-0">
        <span className="font-medium wrap-break-word">{name}</span>
        {note && <span className={`text-xs ${noteDanger ? "font-medium text-danger" : "text-fg-muted"}`}>{note}</span>}
      </span>
      {/* Under `sm` the level takes the whole row under the name, and Remove sits beside the name: a native
          select cannot wrap, so at large text sizes its words need the full width. */}
      <select
        aria-label={levelLabel}
        className={`${SELECT} col-span-3 row-start-2 w-full sm:col-span-1 sm:col-start-3 sm:row-start-1 sm:w-auto`}
        value={level}
        disabled={busy}
        onChange={(e) => onLevel(e.target.value as Level)}
      >
        {level === "other" && <option value="other">{levelWord("other")}</option>}
        <option value="use">{levelWord("use")}</option>
        <option value="edit">{levelWord("edit")}</option>
      </select>
      <Button variant="ghost" size="icon" className="col-start-3 row-start-1 sm:col-start-4" aria-label={removeLabel} disabled={busy} onClick={onRemove}>
        <X aria-hidden />
      </Button>
    </li>
  );
}
