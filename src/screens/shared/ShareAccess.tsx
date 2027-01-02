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
 * - Closing with unsaved changes asks first (oaf-ui#457; HIG Modality: "if closing the view could result in
 *   the loss of user-generated content, be sure to explain the situation"). Unsaved is anything that
 *   differs from what was read: a share added, a level changed, a share removed, or someone chosen in the
 *   picker and not added. Cancel, Esc, ×, a click outside and the Create a team link all ask; with nothing
 *   unsaved they close at once. The question takes the footer's place in the same dialog (one modal at a
 *   time), names what would be lost, and offers Keep editing and Discard changes, the normal primary as the
 *   person chose to close (COMPONENTS.md, Destructive button rule). It takes the focus itself; Esc keeps
 *   editing and gives the focus back to where it was, and a click outside does nothing while it asks.
 * - The browser's Back and Forward ask the same question while something is unsaved (oaf-ui#473): the address goes
 *   back to this page, Discard changes closes and finishes the step, Keep editing stays with the edits. With nothing
 *   unsaved they work as before. A reload or a closed tab gets the browser's own question, only while something is
 *   unsaved (`useLeaveGuard`). While it saves, neither is held: the save goes on either way.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleAlert, LoaderCircle, Share2, User, Users, X, type LucideIcon } from "lucide-react";
import { useEffect, useId, useRef, useState, type RefObject } from "react";
import { walkPages } from "../../api/paging";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi, useMe } from "../../api/react";
import { Link, navigate, useLeaveGuard } from "../../shell/router";
import type { components } from "../../api/schema";
import { Button } from "../../ds/components/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "../../ds/components/dialog";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { DrawIcon } from "../../ds/patterns/DrawIcon";
import { i18n, useT } from "../../i18n";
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

/** What the form says about itself, read when the person tries to close. */
interface FormState {
  dirty: boolean;
  busy: boolean;
}

/** The question about unsaved changes: where the focus goes back if the person keeps editing, and what closing does. */
interface Asking {
  back: HTMLElement | "cancel" | null;
  close(): void;
}

export function ShareDialog({ kind, id, name, onClose, opener: givenOpener }: Props & { onClose(): void; opener?: RefObject<HTMLElement | null> }) {
  const t = useT();
  const client = useApi();
  const form = useRef<FormState>({ dirty: false, busy: false });
  // Where the focus goes back on close: the given opener (⋯, when opened from a page's menu, whose item is gone by
  // then), else what held the focus when the dialog opened (Share). Radix gives it back only to a Dialog trigger,
  // and this dialog is opened by state.
  const [focused] = useState(() => (document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null));
  const [asking, setAsking] = useState<Asking | null>(null);
  // While it saves, × is inactive too: every close is ignored then.
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const backTo = useRef<Asking["back"]>(null);
  // Keep editing: once the form is usable again, the focus goes back to what asked (Cancel, ×, the link) or
  // to what held it when Esc was pressed or the person clicked outside.
  useEffect(() => {
    if (asking) return;
    const back = backTo.current;
    backTo.current = null;
    if (back === "cancel") cancelRef.current?.focus();
    else if (back?.isConnected) back.focus();
  }, [asking]);
  /** Close, unless there are unsaved changes: then ask first. While it saves or already asks, nothing happens. */
  const tryClose = (back: Asking["back"] | Element, close: () => void = onClose) => {
    if (asking || form.current.busy) return;
    if (!form.current.dirty) return close();
    setAsking({ back: back === "cancel" || back instanceof HTMLElement ? back : null, close });
  };
  // Back or Forward with something unsaved: the same question; Discard changes closes and finishes the step.
  useLeaveGuard(dirty && !saving, (leave) =>
    tryClose(document.activeElement, () => {
      onClose();
      leave();
    }),
  );
  const keepEditing = () => {
    backTo.current = asking?.back ?? null;
    setAsking(null);
  };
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
    <Dialog open onOpenChange={(isOpen) => !isOpen && tryClose(document.activeElement)}>
      {/* A narrower inset on a phone: at 200 % text the default one leaves "Puede editar" no room in its
          select, which cannot wrap. */}
      <DialogContent
        className="p-4 sm:p-6"
        closeDisabled={asking !== null || saving}
        onEscapeKeyDown={(event) => {
          if (!asking) return;
          event.preventDefault();
          keepEditing();
        }}
        onInteractOutside={(event) => asking && event.preventDefault()}
        onCloseAutoFocus={(event) => {
          const opener = givenOpener?.current?.isConnected ? givenOpener.current : focused;
          if (!opener?.isConnected) return;
          event.preventDefault();
          opener.focus();
        }}
      >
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
          <ShareForm
            kind={kind}
            id={id}
            access={access.data}
            onClose={onClose}
            onState={(state) => {
              form.current = state;
              setSaving(state.busy);
              setDirty(state.dirty);
            }}
            tryClose={tryClose}
            asking={asking}
            onKeep={keepEditing}
            cancelRef={cancelRef}
          />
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

const sameActions = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x) => b.includes(x));

interface ShareFormProps {
  kind: ShareKind;
  id: string;
  access: Access;
  onClose(): void;
  onState(state: FormState): void;
  tryClose(back: Asking["back"] | Element, close?: () => void): void;
  asking: Asking | null;
  onKeep(): void;
  cancelRef: RefObject<HTMLButtonElement | null>;
}

function ShareForm({ kind, id, access, onClose, onState, tryClose, asking, onKeep, cancelRef }: ShareFormProps) {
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
  const [start] = useState<Row[]>(() => [
    ...access.shares.flatMap((s): Row[] => (s.user_id == null && s.team_id ? [{ team_id: s.team_id, actions: s.actions }] : [])),
    ...access.shares.flatMap((s): Row[] => (s.user_id ? [{ user_id: s.user_id, actions: s.actions }] : [])),
  ]);
  const [rows, setRows] = useState<Row[]>(start);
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

  // Unsaved: what differs from the list as it was read, not the clicks (a share removed and added back at the
  // same level is no change), plus someone chosen in the picker and not added.
  const before = new Map(start.map((r) => [rowKey(r), r]));
  const added = rows.filter((r) => !before.has(rowKey(r)));
  const changed = rows.filter((r) => {
    const was = before.get(rowKey(r));
    return was !== undefined && !sameActions(was.actions, r.actions);
  });
  const removed = start.filter((r) => !rows.some((now) => rowKey(now) === rowKey(r)));
  const dirty = added.length + changed.length + removed.length > 0 || pick !== "";
  useEffect(() => {
    onState({ dirty, busy });
  }, [onState, dirty, busy]);
  const locked = busy || asking !== null;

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
                  {...{ level, levelWord }}
                  busy={locked}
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
                {...{ level, levelWord }}
                busy={locked}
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
        <label htmlFor={pickerId} className={`basis-full text-sm font-medium ${locked ? "text-fg-disabled" : ""}`}>
          {t("share.add_who")}
        </label>
        <select id={pickerId} className={`${SELECT} basis-full`} value={pick} disabled={locked} onChange={(e) => setPick(e.target.value)}>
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
        <select aria-label={t("share.add_level")} className={SELECT} value={pickLevel} disabled={locked} onChange={(e) => setPickLevel(e.target.value as Level)}>
          <option value="use">{levelWord("use")}</option>
          <option value="edit">{levelWord("edit")}</option>
        </select>
        <Button
          variant="secondary"
          size="sm"
          disabled={asking !== null}
          disabledReason={busy ? t("ds.disabled.busy") : pick === "" ? t("share.pick_first") : undefined}
          onClick={add}
        >
          {t("share.add")}
        </Button>
      </div>
      {teams.data?.size === 0 && (
        // No team to offer yet: say so, and point to where teams are made for whoever may make one.
        <p className="pt-1 text-xs text-fg-muted" data-testid="share-no-teams" inert={asking !== null}>
          {t("share.no_teams")}
          {mayInvite(me.role) && (
            <>
              {" "}
              <Link
                href="/settings/teams"
                onClick={(event) => {
                  // A click that opens a new tab or window (Ctrl, Cmd, Shift, Alt, not the main button) is the
                  // browser's: the dialog stays and nothing is lost, so it neither closes nor asks.
                  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                  // Leaving for Settings in this tab closes the dialog: with unsaved changes it asks first, and goes only on Discard.
                  event.preventDefault();
                  tryClose(event.currentTarget, () => {
                    onClose();
                    navigate("/settings/teams");
                  });
                }}
                className="hit-target font-medium text-accent underline underline-offset-4"
              >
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
      {asking ? (
        <DiscardQuestion words={discardWords()} onKeep={onKeep} onDiscard={asking.close} />
      ) : (
        <DialogFooter>
          <Button ref={cancelRef} variant="secondary" onClick={() => tryClose("cancel")} disabledReason={busy ? t("ds.disabled.busy") : undefined}>
            {t("ds.cancel")}
          </Button>
          <Button variant="primary" onClick={() => void save()} busy={busy} busyLabel={t("ds.busy.saving")}>
            {t("share.save")}
          </Button>
        </DialogFooter>
      )}
    </>
  );

  /**
   * What would be lost, in words: up to three changes by name, more as counts, then someone chosen and not
   * added, then that none of it is saved.
   */
  function discardWords(): string {
    const named = (r: Row) => ("team_id" in r ? teamName(r.team_id) : nameOf(r.user_id));
    const phrase = (what: "added" | "changed" | "removed", r: Row) => {
      const name = named(r);
      if (!("team_id" in r)) return t(`share.discard.${what}`, { name });
      return name ? t(`share.discard.${what}_team`, { name }) : t(`share.discard.${what}_unnamed`);
    };
    const count = added.length + changed.length + removed.length;
    const parts =
      count <= 3
        ? [...added.map((r) => phrase("added", r)), ...changed.map((r) => phrase("changed", r)), ...removed.map((r) => phrase("removed", r))]
        : [
            ...(added.length > 0 ? [t("share.discard.count_added", { count: added.length })] : []),
            ...(changed.length > 0 ? [t("share.discard.count_changed", { count: changed.length })] : []),
            ...(removed.length > 0 ? [t("share.discard.count_removed", { count: removed.length })] : []),
          ];
    const sentences: string[] = [];
    if (parts.length > 0) sentences.push(capital(t("share.discard.sentence", { list: new Intl.ListFormat(i18n.language, { type: "conjunction" }).format(parts) })));
    if (pick !== "") {
      const [what, pickedId] = [pick.slice(0, pick.indexOf(":")), pick.slice(pick.indexOf(":") + 1)];
      sentences.push(
        what === "team"
          ? t("share.discard.picked_team", { name: teams.data?.get(pickedId) ?? "" })
          : t("share.discard.picked", { name: nameOf(pickedId) }),
      );
    }
    sentences.push(t("share.discard.unsaved"));
    return sentences.join(" ");
  }
}

/** A stable callback, so the question takes the focus once, when it appears, not on every render. */
const focusOnMount = (el: HTMLElement | null) => el?.focus();

const capital = (text: string) => text.charAt(0).toLocaleUpperCase(i18n.language) + text.slice(1);

/**
 * The question about unsaved changes, in the footer's place. It takes the focus itself, not a button (HIG
 * Alerts: no default button; COMPONENTS.md, Destructive button rule, inline question); Discard changes is the
 * normal primary because the person chose to close.
 */
function DiscardQuestion({ words, onKeep, onDiscard }: { words: string; onKeep(): void; onDiscard(): void }) {
  const t = useT();
  const ids = useId();
  return (
    <div
      ref={focusOnMount}
      tabIndex={-1}
      role="group"
      aria-labelledby={`${ids}-q`}
      aria-describedby={`${ids}-d`}
      data-testid="share-discard"
      // On the subtle ground with the neutral border; under `sm` only a rule above it, so at 200 % text on a phone
      // the words and buttons keep the dialog's width (a box inside the dialog's inset left "Descartar" no room).
      className="fb-enter grid gap-stack-sm rounded-lg border border-border bg-subtle p-inset-md text-sm outline-none focus-visible:focus-ring max-sm:rounded-none max-sm:border-x-0 max-sm:border-b-0 max-sm:bg-transparent max-sm:px-0 max-sm:pb-0"
    >
      <h3 id={`${ids}-q`} className="font-semibold text-fg">
        {t("share.discard.title")}
      </h3>
      <p id={`${ids}-d`} className="wrap-break-word text-fg">
        {words}
      </p>
      <DialogFooter className="pt-1">
        <Button variant="secondary" onClick={onKeep}>
          {t("share.discard.keep")}
        </Button>
        <Button variant="primary" onClick={onDiscard}>
          {t("share.discard.discard")}
        </Button>
      </DialogFooter>
    </div>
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
