// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Settings → Teams** (oaf-ui#60): the workspace's teams, a new team, and one team's page at its own address
 * (`/settings/teams/<id>`) where it is renamed or deleted and people are added and removed. A section of the
 * settings page (`Settings.tsx`), offered to admins and owners only: any member may read teams, but only they may
 * change one, and the issue asks for the section to be hidden from the roles the API refuses (the user's answer to
 * the mockup's question, 2027-01-01).
 *
 * What the service allows decides the screen (oaf-api `m01_identity/service.py`, the team operations):
 *
 * - **A team is a name and nothing else** (`Team`: `team_id`, `name`). Who is in it is `listMembers?team_id=`, so
 *   each row of the list reads its own people after the list is drawn, and says how many and the first names.
 * - **A name is 1 to 200 characters and unique in the workspace**: a taken one is `auth.team_name_taken`, shown by
 *   its own words under the field, on create and on rename alike.
 * - **Only people already in the workspace can be added** (`auth.membership_not_found` otherwise), so the choice
 *   offers them and no one else, and points to People for somebody who is not in yet.
 * - **Adding twice changes nothing** (the PUT is idempotent), so **Remove asks nothing**: it says what happened and
 *   offers Undo, which adds the person back (HIG `alerts.md`: "Avoid displaying alerts for common, undoable actions,
 *   even when they're destructive").
 * - **Deleting a team cannot be undone and takes every share to it with it** (ON DELETE CASCADE), which is not in
 *   sight here, so it asks first and says so, with Cancel as the safe way out. The confirm is the normal primary:
 *   the person chose to delete (HIG `alerts.md`, oaf-ui#437), and the dialog opens on itself, not on a button.
 *
 * Sharing an agent or a workflow with a team is still the Share dialog's to offer (oaf-ui#436).
 *
 * Loaded with its section, with its own words (`lazy/teams.json`).
 */
import { useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { ChevronLeft, CircleCheck, Pencil, Plus, Trash2, UserPlus } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type ReactNode, type RefObject } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { walkPages } from "../../api/paging";
import { useApi } from "../../api/react";
import type { components } from "../../api/schema";
import { Button } from "../../ds/components/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "../../ds/components/dialog";
import { Field, Form } from "../../ds/components/form";
import { Input } from "../../ds/components/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../ds/components/select";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow, TableRowLink } from "../../ds/components/table";
import { ActionLink } from "../../ds/patterns/ActionLink";
import { ApiErrorBanner, ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { DrawIcon } from "../../ds/patterns/DrawIcon";
import { Loading } from "../../ds/patterns/Loading";
import { Link, navigate } from "../../shell/router";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/teams.json";
import { LiveSentence } from "./LiveSentence";

addCatalogue(words);

type Team = components["schemas"]["Team"];
type Member = components["schemas"]["Member"];

/** Everything about teams; invalidating it also refreshes the names the Share dialog reads (`["teams"]`). */
const TEAMS_ROOT = ["teams"] as const;
export const TEAMS_KEY = ["teams", "all"] as const;
const teamKey = (id: string) => ["teams", "one", id] as const;
const teamMembersKey = (id: string) => ["teams", "members", id] as const;
/** The workspace's people, as People reads them (same key, same reads). */
const PEOPLE_KEY = ["members", "people"] as const;
/** The largest page each list allows. */
const PAGE = 200;
const NAME_MAX = 200;
export const TEAMS_PATH = "/settings/teams";
export const teamPath = (id: string) => `${TEAMS_PATH}/${encodeURIComponent(id)}`;

/**
 * What the last step on another address left to say here: a team just made (its page says so and its add choice is
 * where the focus goes) or one just deleted (the list says so). Read once by the page it was left for.
 */
let handOver: { kind: "created" | "deleted"; teamId: string; name: string } | null = null;
/** What was left for this page, if anything; looked at while drawing, so it changes nothing (a drawing may repeat). */
function peekHandOver(kind: "created" | "deleted", teamId?: string) {
  const left = handOver;
  return !left || left.kind !== kind || (teamId !== undefined && left.teamId !== teamId) ? null : left;
}
/** Once the page that was left the note has shown it, it is not shown again. */
function useHandOverTaken(taken: unknown) {
  useEffect(() => {
    if (taken && handOver === taken) handOver = null;
  }, [taken]);
}

export default function Teams({ teamId }: { teamId: string | null }) {
  return teamId === null ? <TeamList /> : <TeamPage key={teamId} teamId={teamId} />;
}

function useTeamMembers(teamId: string) {
  const client = useApi();
  return useQuery({
    queryKey: teamMembersKey(teamId),
    queryFn: () =>
      walkPages(async (cursor) => {
        const { data, error } = await client.GET("/v1/members", { params: { query: { team_id: teamId, limit: PAGE, cursor } } });
        if (!data) throw error;
        return data;
      }),
  });
}

/**
 * A short note of what just happened, with an optional action. Drawn, not live: the section's `LiveSentence` says the
 * same sentence to a screen reader, without the action in it.
 */
function Done({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <p className="inline-flex items-center gap-inline-xs text-sm text-success">
        <DrawIcon icon={CircleCheck} className="size-icon-sm shrink-0" />
        <span className="text-fg">{children}</span>
      </p>
      {action}
    </div>
  );
}

// ---- The list ---------------------------------------------------------------------------------------------------

function TeamList() {
  const t = useT();
  const client = useApi();
  const query = useSuspenseQuery({
    queryKey: TEAMS_KEY,
    queryFn: async () => {
      const all = await walkPages(async (cursor) => {
        const { data, error } = await client.GET("/v1/teams", { params: { query: { limit: PAGE, cursor } } });
        if (!data) throw error;
        return data;
      });
      return all.sort((a, b) => a.name.localeCompare(b.name));
    },
  });
  const teams = query.data;
  const [creating, setCreating] = useState(false);
  const [deleted] = useState(() => peekHandOver("deleted"));
  useHandOverTaken(deleted);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (deleted) heading.current?.focus();
  }, [deleted]);

  return (
    <section className="grid gap-4" aria-labelledby="teams-title">
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="teams-title" ref={heading} tabIndex={-1} className="mr-auto text-base font-semibold text-fg focus:outline-none focus-visible:outline-2">
          {t("teams.title")}
        </h2>
        {!creating && teams.length > 0 && (
          <Button onClick={() => setCreating(true)} className="max-sm:w-full">
            <Plus aria-hidden />
            {t("teams.new")}
          </Button>
        )}
      </div>
      <p className="max-w-prose text-sm text-fg-muted">{t("teams.intro")}</p>
      <LiveSentence text={deleted ? t("teams.deleted", { name: deleted.name }) : null} testId="teams-said" />
      {deleted && <Done>{t("teams.deleted", { name: deleted.name })}</Done>}
      {query.isRefetchError && (
        <>
          <ApiErrorBanner error={asErrorBody(query.error)} onRetry={() => void query.refetch()} />
          <p className="text-sm text-fg-muted">{t("teams.stale")}</p>
        </>
      )}
      {creating && <CreateTeam onCancel={() => setCreating(false)} />}
      {teams.length === 0 && !creating ? (
        <div className="grid justify-items-start gap-2 rounded-lg border border-border bg-surface p-6">
          <h3 className="text-base font-semibold text-fg">{t("teams.empty_title")}</h3>
          <p className="max-w-prose text-sm text-fg-muted">{t("teams.empty_body")}</p>
          <Button onClick={() => setCreating(true)}>
            <Plus aria-hidden />
            {t("teams.new")}
          </Button>
        </div>
      ) : (
        teams.length > 0 && (
          <Table stack>
            <TableCaption className="sr-only">{t("teams.caption")}</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead>{t("teams.column.team")}</TableHead>
                <TableHead>{t("teams.column.people")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {teams.map((team) => (
                <TeamRow key={team.team_id} team={team} />
              ))}
            </TableBody>
          </Table>
        )
      )}
      {teams.length > 0 && <p className="text-sm text-fg-muted">{t("teams.footnote")}</p>}
    </section>
  );
}

function TeamRow({ team }: { team: Team }) {
  const t = useT();
  const members = useTeamMembers(team.team_id);
  return (
    <TableRow rowLink data-team-id={team.team_id}>
      <TableCell slot="title" className="wrap-anywhere">
        <TableRowLink href={teamPath(team.team_id)}>{team.name}</TableRowLink>
      </TableCell>
      <TableCell label={t("teams.column.people")} className="text-sm">
        {members.data ? <PeopleLine members={members.data} /> : members.isPending ? (
          <span className="text-fg-muted">
            <span aria-hidden>…</span>
            <span className="sr-only">{t("teams.people_loading")}</span>
          </span>
        ) : null}
      </TableCell>
    </TableRow>
  );
}

/** "4 people · Ana Pérez, Luis Soto and 2 more", or "Nobody yet". */
function PeopleLine({ members }: { members: Member[] }) {
  const t = useT();
  if (members.length === 0) return <span className="text-fg-muted">{t("teams.nobody_yet")}</span>;
  const names = [...members].sort((a, b) => a.name.localeCompare(b.name)).map((m) => m.name);
  const line =
    names.length === 1
      ? t("teams.names_single", { first: names[0] })
      : names.length === 2
        ? t("teams.names_pair", { first: names[0], second: names[1] })
        : t("teams.names_more", { first: names[0], second: names[1], count: names.length - 2 });
  return (
    <span className="grid">
      <span className="text-fg">{t("teams.count", { count: members.length })}</span>
      <span className="text-fg-muted">{line}</span>
    </span>
  );
}

/** A name the service would refuse before anything else is looked at: empty, or past 200 characters. */
function nameProblem(name: string): "empty" | null {
  return name.trim() === "" ? "empty" : null;
}

/** The field's words for a refusal that is about the name; anything else is said by `ApiErrorMessage`. */
function useNameRefusal(error: ApiErrorBody | null): string | null {
  const t = useT();
  return error?.error.code === "auth.team_name_taken" ? t("errors.auth.team_name_taken") : null;
}

function CreateTeam({ onCancel }: { onCancel(): void }) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const taken = useNameRefusal(error);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (nameProblem(name)) return setMissing(true);
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const { data, error: refused } = await client.POST("/v1/teams", { body: { name: name.trim() } });
      if (!data) throw refused;
      queryClient.setQueryData(teamKey(data.team_id), data);
      queryClient.setQueryData(teamMembersKey(data.team_id), []);
      await queryClient.invalidateQueries({ queryKey: TEAMS_ROOT });
      handOver = { kind: "created", teamId: data.team_id, name: data.name };
      navigate(teamPath(data.team_id));
    } catch (thrown) {
      setError(asErrorBody(thrown));
      setBusy(false);
    }
  };

  return (
    <section className="grid max-w-content gap-4 rounded-lg border border-border bg-surface p-4" aria-labelledby="team-new">
      <h3 id="team-new" className="text-base font-semibold text-fg">
        {t("teams.form.title")}
      </h3>
      <Form onSubmit={(e) => void submit(e)}>
        <Field
          label={t("teams.form.name")}
          description={t("teams.form.name_help")}
          error={missing ? t("teams.form.name_needed") : (taken ?? undefined)}
          announceError
        >
          {(p) => (
            <Input
              {...p}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (e.target.value.trim() !== "") setMissing(false);
                if (taken) setError(null);
              }}
              maxLength={NAME_MAX}
              autoComplete="off"
              autoFocus
            />
          )}
        </Field>
        {error && !taken && <ApiErrorMessage error={error} />}
        <div className="flex flex-wrap gap-2 max-sm:flex-col-reverse max-sm:[&>button]:w-full">
          <Button type="submit" busy={busy} busyLabel={t("ds.busy.creating")}>
            {t("teams.form.create")}
          </Button>
          <Button variant="secondary" onClick={onCancel}>
            {t("ds.cancel")}
          </Button>
        </div>
      </Form>
    </section>
  );
}

// ---- One team ---------------------------------------------------------------------------------------------------

function TeamPage({ teamId }: { teamId: string }) {
  const t = useT();
  const client = useApi();
  const team = useQuery({
    queryKey: teamKey(teamId),
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/teams/{team_id}", { params: { path: { team_id: teamId } } });
      if (!data) throw error;
      return data;
    },
    retry: false,
  });
  const back = (
    <ActionLink href={TEAMS_PATH} className="w-fit">
      <ChevronLeft aria-hidden />
      {t("teams.back")}
    </ActionLink>
  );
  if (team.isPending) return <Loading />;
  if (team.isError) {
    const error = asErrorBody(team.error);
    return (
      <section className="grid gap-4">
        {back}
        {error.error.code === "auth.team_not_found" ? (
          <p className="text-sm text-fg">{t("teams.not_found")}</p>
        ) : (
          <ApiErrorBanner error={error} onRetry={() => void team.refetch()} />
        )}
      </section>
    );
  }
  return <TeamDetail team={team.data} back={back} />;
}

type Note = { kind: "created" } | { kind: "renamed" } | { kind: "added"; person: Member } | { kind: "removed"; person: Member };

function TeamDetail({ team, back }: { team: Team; back: ReactNode }) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const members = useTeamMembers(team.team_id);
  const people = useQuery({
    queryKey: PEOPLE_KEY,
    queryFn: () =>
      walkPages(async (cursor) => {
        const { data, error } = await client.GET("/v1/members", { params: { query: { limit: 100, cursor } } });
        if (!data) throw error;
        return data;
      }),
  });
  const [created] = useState(() => peekHandOver("created", team.team_id));
  useHandOverTaken(created);
  const [note, setNote] = useState<Note | null>(() => (created ? { kind: "created" } : null));
  const [renaming, setRenaming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const [working, setWorking] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const renameButton = useRef<HTMLButtonElement>(null);
  const deleteButton = useRef<HTMLButtonElement>(null);
  const picker = useRef<HTMLButtonElement>(null);

  // A team just made: the next thing to do is to add somebody, so the choice takes the focus once it can (it waits
  // for the workspace's people).
  const focused = useRef(false);
  useEffect(() => {
    if (!created || focused.current || !people.isSuccess) return;
    focused.current = true;
    picker.current?.focus();
  }, [created, people.isSuccess]);

  const inTeam = [...(members.data ?? [])].sort((a, b) => a.name.localeCompare(b.name));
  const inIds = new Set(inTeam.map((m) => m.membership_id));
  const candidates = [...(people.data ?? [])].filter((m) => !inIds.has(m.membership_id)).sort((a, b) => a.name.localeCompare(b.name));

  const refreshMembers = () => queryClient.invalidateQueries({ queryKey: teamMembersKey(team.team_id) });

  /** Adds or removes one person; answers whether the service took it. */
  const change = async (person: Member, add: boolean): Promise<boolean> => {
    setWorking(person.membership_id);
    setError(null);
    try {
      const path = { team_id: team.team_id, membership_id: person.membership_id };
      const { error: refused, response } = add
        ? await client.PUT("/v1/teams/{team_id}/members/{membership_id}", { params: { path } })
        : await client.DELETE("/v1/teams/{team_id}/members/{membership_id}", { params: { path } });
      if (!response.ok) throw refused;
      await refreshMembers();
      return true;
    } catch (thrown) {
      setError(asErrorBody(thrown));
      return false;
    } finally {
      setWorking(null);
    }
  };

  const noteText = (n: Note) => {
    switch (n.kind) {
      case "created":
        return t("teams.created", { name: team.name });
      case "renamed":
        return t("teams.renamed", { name: team.name });
      case "added":
        return t("teams.added", { person: n.person.name, team: team.name });
      case "removed":
        return t("teams.removed", { person: n.person.name, team: team.name });
    }
  };

  return (
    <section className="grid gap-4" aria-labelledby="team-title">
      {back}
      {renaming ? (
        <Rename
          team={team}
          onDone={(renamed) => {
            setRenaming(false);
            if (renamed) setNote({ kind: "renamed" });
            requestAnimationFrame(() => (renamed ? heading.current : renameButton.current)?.focus());
          }}
        />
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <h2
            id="team-title"
            ref={heading}
            tabIndex={-1}
            className="mr-auto text-base font-semibold text-fg wrap-anywhere focus:outline-none focus-visible:outline-2"
          >
            {team.name}
          </h2>
          <span className="flex flex-wrap gap-2 max-sm:w-full max-sm:[&>button]:flex-1">
            <Button ref={renameButton} variant="secondary" onClick={() => setRenaming(true)}>
              <Pencil aria-hidden />
              {t("teams.rename")}
            </Button>
            <Button ref={deleteButton} variant="secondary" onClick={() => setDeleting(true)}>
              <Trash2 aria-hidden />
              {t("teams.delete")}
            </Button>
          </span>
        </div>
      )}
      <LiveSentence text={note ? noteText(note) : null} testId="team-said" />
      {note && (
        <Done
          action={
            note.kind === "removed" ? (
              <Button
                size="sm"
                variant="ghost"
                busy={working === note.person.membership_id}
                onClick={async () => {
                  if (!(await change(note.person, true))) return;
                  setNote({ kind: "added", person: note.person });
                  // Undo is gone with the note it was in: the focus goes to the heading, not to the page.
                  requestAnimationFrame(() => heading.current?.focus());
                }}
              >
                {t("teams.undo")}
              </Button>
            ) : undefined
          }
        >
          {noteText(note)}
        </Done>
      )}
      {error && <ApiErrorMessage error={error} />}
      <AddPerson
        pickerRef={picker}
        candidates={candidates}
        loading={people.isPending}
        everyoneIn={people.isSuccess && candidates.length === 0}
        busy={working !== null}
        onAdd={async (person) => {
          if (await change(person, true)) setNote({ kind: "added", person });
        }}
      />
      {people.isError && <ApiErrorBanner error={asErrorBody(people.error)} onRetry={() => void people.refetch()} />}
      {members.isError && <ApiErrorBanner error={asErrorBody(members.error)} onRetry={() => void members.refetch()} />}
      {members.isPending && <Loading />}
      {members.data && inTeam.length === 0 && (
        <div className="grid justify-items-start gap-2 rounded-lg border border-border bg-surface p-6">
          <h3 className="text-base font-semibold text-fg">{t("teams.first_title", { name: team.name })}</h3>
          <p className="max-w-prose text-sm text-fg-muted">{t("teams.first_body")}</p>
        </div>
      )}
      {inTeam.length > 0 && (
        <>
          <h3 id="team-members" className="text-base font-semibold text-fg">
            {t("teams.in_team", { count: inTeam.length })}
          </h3>
          <Table stack aria-labelledby="team-members">
            <TableHeader>
              <TableRow>
                <TableHead>{t("teams.column.person")}</TableHead>
                <TableHead>{t("teams.column.role")}</TableHead>
                <TableHead>
                  <span className="sr-only">{t("teams.column.actions")}</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {inTeam.map((m) => (
                <TableRow key={m.membership_id} data-membership-id={m.membership_id}>
                  <TableCell slot="title" className="wrap-anywhere">
                    <span className="grid">
                      <span className="font-medium text-fg">{m.name}</span>
                      <span className="text-sm text-fg-muted">{m.email}</span>
                    </span>
                  </TableCell>
                  <TableCell label={t("teams.column.role")}>{t(`settings.people.role_${m.role}`)}</TableCell>
                  <TableCell slot="actions" className="text-right">
                    <Button
                      variant="secondary"
                      size="sm"
                      aria-label={t("teams.remove_named", { person: m.name })}
                      busy={working === m.membership_id}
                      disabled={working !== null && working !== m.membership_id}
                      onClick={async () => {
                        if (await change(m, false)) {
                          setNote({ kind: "removed", person: m });
                          // The row is gone: the focus goes to the heading, so it is not lost to the page.
                          requestAnimationFrame(() => heading.current?.focus());
                        }
                      }}
                    >
                      {t("teams.remove")}
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </>
      )}
      <p className="text-sm text-fg-muted">{t("teams.team_footnote")}</p>
      {deleting && (
        <DeleteTeam
          team={team}
          count={members.data?.length ?? null}
          onClose={(deleted) => {
            setDeleting(false);
            // Kept: back to the button that opened it. Deleted: the list takes it (its heading).
            if (!deleted) requestAnimationFrame(() => deleteButton.current?.focus());
          }}
        />
      )}
    </section>
  );
}

function AddPerson({
  pickerRef,
  candidates,
  loading,
  everyoneIn,
  busy,
  onAdd,
}: {
  pickerRef: RefObject<HTMLButtonElement | null>;
  candidates: Member[];
  loading: boolean;
  everyoneIn: boolean;
  busy: boolean;
  onAdd(person: Member): Promise<void>;
}) {
  const t = useT();
  const [pick, setPick] = useState("");
  const chosen = candidates.find((m) => m.membership_id === pick);
  return (
    <div className="grid min-w-0 max-w-content gap-stack-sm">
      <span id="team-add-label" className="text-sm font-medium text-fg">
        {t("teams.add_label")}
      </span>
      {everyoneIn ? (
        <p className="text-sm text-fg-muted">{t("teams.everyone_in")}</p>
      ) : (
        <form
          className="flex min-w-0 flex-wrap gap-2 max-sm:flex-col max-sm:[&>button]:w-full"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!chosen || busy) return;
            await onAdd(chosen);
            setPick("");
          }}
        >
          <Select value={pick} onValueChange={setPick} disabled={loading}>
            <SelectTrigger ref={pickerRef} aria-labelledby="team-add-label" aria-describedby="team-add-help" className="w-full min-w-0 max-w-full sm:w-80 [&>span]:truncate">
              <SelectValue placeholder={t("teams.add_placeholder")} />
            </SelectTrigger>
            <SelectContent>
              {candidates.map((m) => (
                <SelectItem key={m.membership_id} value={m.membership_id}>
                  {m.name} · {m.email}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button type="submit" variant="secondary" disabled={!chosen} busy={busy && chosen !== undefined}>
            <UserPlus aria-hidden />
            {t("teams.add")}
          </Button>
        </form>
      )}
      <p id="team-add-help" className="text-sm text-fg-muted">
        {t("teams.add_help")} <Link href="/settings/people" className="text-accent underline underline-offset-4">{t("teams.add_help_link")}</Link>.
      </p>
    </div>
  );
}

function Rename({ team, onDone }: { team: Team; onDone(renamed: boolean): void }) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const [name, setName] = useState(team.name);
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const taken = useNameRefusal(error);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (nameProblem(name)) return setMissing(true);
    if (busy) return;
    if (name.trim() === team.name) return onDone(false);
    setBusy(true);
    setError(null);
    try {
      const { data, error: refused } = await client.PATCH("/v1/teams/{team_id}", { params: { path: { team_id: team.team_id } }, body: { name: name.trim() } });
      if (!data) throw refused;
      queryClient.setQueryData(teamKey(team.team_id), data);
      await queryClient.invalidateQueries({ queryKey: TEAMS_KEY });
      onDone(true);
    } catch (thrown) {
      setError(asErrorBody(thrown));
      setBusy(false);
    }
  };

  return (
    <Form onSubmit={(e) => void submit(e)} className="max-w-content">
      <Field label={t("teams.rename_label")} error={missing ? t("teams.form.name_needed") : (taken ?? undefined)} announceError>
        {(p) => (
          <Input
            {...p}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (e.target.value.trim() !== "") setMissing(false);
              if (taken) setError(null);
            }}
            maxLength={NAME_MAX}
            autoComplete="off"
            autoFocus
          />
        )}
      </Field>
      {error && !taken && <ApiErrorMessage error={error} />}
      <div className="flex flex-wrap gap-2 max-sm:flex-col-reverse max-sm:[&>button]:w-full">
        <Button type="submit" busy={busy} busyLabel={t("ds.busy.saving")}>
          {t("teams.save")}
        </Button>
        <Button variant="secondary" onClick={() => onDone(false)}>
          {t("ds.cancel")}
        </Button>
      </div>
    </Form>
  );
}

function DeleteTeam({ team, count, onClose }: { team: Team; count: number | null; onClose(deleted: boolean): void }) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);

  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      const { error: refused, response } = await client.DELETE("/v1/teams/{team_id}", { params: { path: { team_id: team.team_id } } });
      if (!response.ok) throw refused;
      queryClient.removeQueries({ queryKey: teamKey(team.team_id) });
      await queryClient.invalidateQueries({ queryKey: TEAMS_ROOT });
      // Shares to it are gone too: every access list read before is out of date.
      await queryClient.invalidateQueries({ queryKey: ["access"] });
      handOver = { kind: "deleted", teamId: team.team_id, name: team.name };
      onClose(true);
      navigate(TEAMS_PATH);
    } catch (thrown) {
      setError(asErrorBody(thrown));
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && onClose(false)}>
      <DialogContent>
        <DialogTitle>{t("teams.delete_dialog.title", { name: team.name })}</DialogTitle>
        <DialogDescription>{count === null ? t("teams.delete_dialog.body_unknown") : count === 0 ? t("teams.delete_dialog.body_empty") : t("teams.delete_dialog.body", { count })}</DialogDescription>
        {error && <ApiErrorMessage error={error} />}
        <DialogFooter>
          <Button variant="secondary" onClick={() => onClose(false)}>
            {t("ds.cancel")}
          </Button>
          <Button busy={busy} busyLabel={t("ds.busy.deleting")} onClick={() => void remove()}>
            {t("teams.delete_dialog.submit")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
