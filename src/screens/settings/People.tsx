// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Settings → People** (oaf-ui#28; M01 `createInvitation`, `listInvitations`, `revokeInvitation`):
 * invite someone by email and role, see who is still invited, and take an invite back.
 *
 * Only admins and owners may invite (the service refuses anyone else with `auth.forbidden`), and
 * nobody can hand out a role above their own (`auth.role_too_high`), so the role list offers only
 * those. The refusals are still the service's to make and are shown as it words them.
 *
 * **The link is shown when the server cannot send email, and always to the installation operator.**
 * That is when the service returns it, to be passed on by hand. It is shown once, with a copy button,
 * because the list never carries it again. Beside it is a one-time code, which the person types at
 * their first sign-in when no email can confirm their address.
 *
 * **An invite whose email was not delivered** says so in the list, with the reason the mail server
 * gave (`delivery_error`), and offers **Send again**: a new invite goes to the same address and role,
 * and the old one is taken back. On a server with no email that new one comes back as a link and a
 * code to pass on, as any invite does there. The operator has the same on every waiting invite, as
 * **Send new link**: the old link cannot be shown again, so a new one is the way to get it.
 *
 * **Members** lists who is in the workspace, with what an admin may do to anyone ranked no higher
 * than the caller: pick their **role** (`updateMemberRole`, applied as soon as it is picked), **Reset
 * password** (only for those ranked below, `createPasswordResetLink`, which emails a one-time link or hands it back to pass on,
 * as an invite does), and **Remove** (`removeMember`), which is asked first because the person
 * loses access to the workspace right away (oaf-ui#63).
 *
 * **Check access** beside each member asks the server again which role it has for them, and lists what
 * that role can and cannot do, so a change can be checked without asking the person.
 *
 * **What each role can do** is at the foot, for everybody: somebody who may not invite reaches this
 * page to find out why.
 *
 * **Admin → Invite people** (`/settings/people/invite`) opens this same screen on the invite form,
 * titled with the workspace's name: sharing a workspace is inviting people to it.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleCheck, Copy } from "lucide-react";
import { useState } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { walkPages } from "../../api/paging";
import { useApi, useMe, useMemberships } from "../../api/react";
import type { components } from "../../api/schema";
import { Button } from "../../ds/components/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "../../ds/components/dialog";
import { Field, Form, Label } from "../../ds/components/form";
import { Input } from "../../ds/components/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../ds/components/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../../ds/components/table";
import { ApiErrorBanner, ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Page, PageHeader } from "../../ds/patterns/Page";
import { useCopy } from "../../ds/patterns/SecretOnce";
import { Loading } from "../../ds/patterns/Loading";
import { DrawIcon } from "../../ds/patterns/DrawIcon";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import deliveryWords from "../../i18n/lazy/emailDelivery.json";
import memberWords from "../../i18n/lazy/members.json";
import words from "../../i18n/lazy/password.json";
import workspaceWords from "../../i18n/lazy/workspaces.json";
import settingsScreenWords from "../../i18n/lazy/settingsScreen.json";
import { mayInvite } from "./mayInvite";
import RolesTable, { RoleAbilities } from "./RolesTable";
import { Link } from "../../shell/router";

addCatalogue(words);
addCatalogue(workspaceWords);
addCatalogue(memberWords);
// The mail server's reasons, worded once for the operator's Email screen.
addCatalogue(deliveryWords);
addCatalogue(settingsScreenWords);
const REASONS = new Set(Object.keys(deliveryWords.en.email_delivery.reason));

type Invitation = components["schemas"]["InvitationView"];
type Member = components["schemas"]["Member"];
type ResetLink = components["schemas"]["ResetLinkView"];
type Role = Invitation["role"];

/** Lowest to highest, as the service orders them. */
const ROLE_ORDER: readonly Role[] = ["viewer", "operator", "builder", "admin", "owner"];
const INVITATIONS_KEY = ["invitations", "pending"] as const;
const MEMBERS_KEY = ["members", "people"] as const;
const PAGE = 100;


export default function People({ focusInvite = false }: { focusInvite?: boolean } = {}) {
  const t = useT();
  const me = useMe();
  const workspace = useMemberships().find((m) => m.membership_id === me.membership_id)?.workspace_name;
  const title = focusInvite && workspace ? t("workspaces.invite.title", { name: workspace }) : t("settings.people.title");
  // Invites taken back on this page; a link to one of them is no longer offered.
  const [takenBack, setTakenBack] = useState<readonly string[]>([]);
  if (!mayInvite(me.role)) {
    return (
      <Page width="list">
        <div className="grid gap-stack-xs">
          <PageHeader title={title} />
          <p className="oaf-plate w-fit text-sm text-fg-muted">{t("settings.people.admins_only")}</p>
        </div>
        <RolesTable />
      </Page>
    );
  }
  return (
    <Page width="list">
      <div className="grid gap-stack-xs">
        <PageHeader title={title} />
        <p className="oaf-plate w-fit text-sm text-fg-muted">{t("settings.people.intro")}</p>
        {/* Teams are a settings section (oaf-ui#60); this is where somebody looking for them among people is sent. */}
        <p className="oaf-plate w-fit text-sm text-fg-muted">
          {t("settings.people.teams_link")}{" "}
          <Link href="/settings/teams" className="text-accent underline underline-offset-4">
            {t("settings.people.teams_link_words")}
          </Link>
          .
        </p>
      </div>
      {/* Keyed on the membership, so a link made in one workspace is not left on screen in another. */}
      <InviteForm key={me.membership_id} myRole={me.role as Role} takenBack={takenBack} focus={focusInvite} />
      <PendingInvites key={`pending-${me.membership_id}`} onTakenBack={(id) => setTakenBack((ids) => [...ids, id])} />
      <Members key={`members-${me.membership_id}`} myRole={me.role as Role} myMembership={me.membership_id} />
      <RolesTable />
    </Page>
  );
}

function InviteForm({ myRole, takenBack, focus }: { myRole: Role; takenBack: readonly string[]; focus: boolean }) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const roles = ROLE_ORDER.slice(0, ROLE_ORDER.indexOf(myRole) + 1);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("builder");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const [made, setMade] = useState<Invitation | null>(null);

  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      const { data, error: refused } = await client.POST("/v1/invitations", { body: { email: email.trim(), role } });
      if (!data) throw refused;
      setMade(data);
      setEmail("");
      await queryClient.invalidateQueries({ queryKey: INVITATIONS_KEY });
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="grid gap-3 rounded-lg border border-border bg-surface p-4" aria-labelledby="people-invite">
      <h2 id="people-invite" className="text-base font-semibold">
        {t("settings.people.invite_title")}
      </h2>
      {error && <ApiErrorMessage error={error} />}
      <Form
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy && email.trim()) void send();
        }}
      >
        <Field label={t("settings.people.email")}>
          {(p) => <Input {...p} type="email" autoComplete="off" autoFocus={focus} disabled={busy} value={email} onChange={(e) => setEmail(e.target.value)} />}
        </Field>
        <div className="grid gap-stack-sm">
          <Label id="people-role-label">{t("settings.people.role")}</Label>
          <Select value={role} onValueChange={(v) => setRole(v as Role)}>
            <SelectTrigger aria-labelledby="people-role-label" className="w-full sm:w-60">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {roles.map((r) => (
                <SelectItem key={r} value={r}>
                  {t(`settings.people.role_${r}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Button type="submit" className="w-fit" busy={busy} busyLabel={t("ds.busy.sending")} disabled={!email.trim()}>
          {t("settings.people.send")}
        </Button>
      </Form>
      {made && !takenBack.includes(made.invitation_id) && <Made invitation={made} />}
    </section>
  );
}

/** What the person who invited needs next: nothing, or the link to pass on themselves. */
function Made({ invitation }: { invitation: Invitation }) {
  const t = useT();
  const [copied, copy] = useCopy();
  if (!invitation.link) {
    return (
      <p role="status" className="inline-flex items-center gap-inline-xs text-sm text-success">
        <DrawIcon icon={CircleCheck} className="size-icon-sm shrink-0" />
        {t("settings.people.sent", { email: invitation.email })}
      </p>
    );
  }
  // The service answers a path; the person receiving it needs the whole address of this UI.
  const link = new URL(invitation.link, window.location.origin).toString();
  return (
    <div role="status" className="grid gap-2">
      <p className="text-sm text-fg">{t(invitation.sent ? "settings.people.link_mailed" : "settings.people.link_body", { email: invitation.email })}</p>
      <div className="flex flex-wrap items-center gap-2">
        <Input readOnly aria-label={t("settings.people.link_label")} value={link} className="font-mono sm:w-[32rem]" onFocus={(e) => e.target.select()} />
        <Button variant="secondary" onClick={() => void copy(link)}>
          <Copy aria-hidden />
          {copied ? t("settings.people.copied") : t("settings.people.copy")}
        </Button>
      </div>
      {invitation.code && <InviteCode code={invitation.code} mailed={invitation.sent === true} />}
      <p className="text-xs text-fg-muted">{t("settings.people.link_once")}</p>
    </div>
  );
}

function usePendingInvites() {
  const client = useApi();
  return useQuery({
    queryKey: INVITATIONS_KEY,
    queryFn: () =>
      walkPages(async (cursor) => {
        const { data, error } = await client.GET("/v1/invitations", { params: { query: { state: "pending", limit: PAGE, cursor } } });
        if (!data) throw error;
        return data;
      }),
  });
}

/** The one-time code the invited person types at their first sign-in, when no email confirmed them. */
function InviteCode({ code, mailed }: { code: string; mailed: boolean }) {
  const t = useT();
  const [copied, copy] = useCopy();
  return (
    <div className="grid gap-1">
      <div className="flex flex-wrap items-center gap-2">
        <Input readOnly aria-label={t("settings.people.code_label")} value={code} className="font-mono sm:w-40" onFocus={(e) => e.target.select()} />
        <Button variant="secondary" onClick={() => void copy(code)}>
          <Copy aria-hidden />
          {copied ? t("settings.people.copied") : t("settings.people.copy_code")}
        </Button>
      </div>
      <p className="text-sm text-fg">{t(mailed ? "settings.people.code_body_mailed" : "settings.people.code_body")}</p>
    </div>
  );
}

function PendingInvites({ onTakenBack }: { onTakenBack(id: string): void }) {
  const t = useT();
  const client = useApi();
  const isOperator = useMe().is_operator;
  const queryClient = useQueryClient();
  const [revoking, setRevoking] = useState<Invitation | null>(null);
  const [resending, setResending] = useState<string | null>(null);
  const [resent, setResent] = useState<Invitation | null>(null);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const invites = usePendingInvites();

  // Send a new invite to the same address and role, then take the old one back. In that order, so a
  // refusal leaves the person with the invite they had.
  const resend = async (inv: Invitation) => {
    setResending(inv.invitation_id);
    setError(null);
    setResent(null);
    try {
      const body = inv.team_ids.length > 0 ? { email: inv.email, role: inv.role, team_ids: inv.team_ids } : { email: inv.email, role: inv.role };
      const { data, error: notMade } = await client.POST("/v1/invitations", { body });
      if (!data) throw notMade;
      setResent(data);
      const { response, error: refused } = await client.DELETE("/v1/invitations/{invitation_id}", {
        params: { path: { invitation_id: inv.invitation_id } },
      });
      if (!response.ok) throw refused;
      onTakenBack(inv.invitation_id);
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setResending(null);
      await queryClient.invalidateQueries({ queryKey: INVITATIONS_KEY });
    }
  };

  return (
    <section className="grid gap-3 rounded-lg border border-border bg-surface p-4" aria-labelledby="people-pending">
      <h2 id="people-pending" className="text-base font-semibold">
        {t("settings.people.pending_title")}
      </h2>
      {invites.isError && <ApiErrorBanner error={asErrorBody(invites.error)} onRetry={() => void invites.refetch()} />}
      {error && <ApiErrorMessage error={error} />}
      {resent && <Made invitation={resent} />}
      {invites.isPending && <Loading />}
      {invites.data && invites.data.length === 0 && <p className="text-sm text-fg-muted">{t("settings.people.pending_none")}</p>}
      {invites.data && invites.data.length > 0 && (
        <Table stack aria-labelledby="people-pending">
          <TableHeader>
            <TableRow>
              <TableHead>{t("settings.people.email")}</TableHead>
              <TableHead>{t("settings.people.role")}</TableHead>
              <TableHead>{t("settings.people.expires")}</TableHead>
              <TableHead>
                <span className="sr-only">{t("settings.people.actions")}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {invites.data.map((inv) => (
              <TableRow key={inv.invitation_id}>
                <TableCell slot="title">
                  {inv.email}
                  {inv.delivery_error && (
                    <p className="text-xs text-danger">
                      {t("email_delivery.invite.not_delivered", {
                        reason: t(`email_delivery.reason.${REASONS.has(inv.delivery_error) ? inv.delivery_error : "smtp_failed"}`),
                      })}
                    </p>
                  )}
                </TableCell>
                <TableCell label={t("settings.people.role")}>{t(`settings.people.role_${inv.role}`)}</TableCell>
                <TableCell label={t("settings.people.expires")}>{new Date(inv.expires_at).toLocaleDateString()}</TableCell>
                <TableCell slot="actions" className="text-right">
                  {(inv.delivery_error || isOperator) && (
                    <Button
                      variant="secondary"
                      className="mr-2"
                      busy={resending === inv.invitation_id}
                      busyLabel={t("ds.busy.sending")}
                      disabled={resending !== null && resending !== inv.invitation_id}
                      onClick={() => void resend(inv)}
                      aria-label={t(inv.delivery_error ? "email_delivery.invite.resend_named" : "settings.people.new_link_named", { email: inv.email })}
                    >
                      {t(inv.delivery_error ? "email_delivery.invite.resend" : "settings.people.new_link")}
                    </Button>
                  )}
                  <Button variant="secondary" onClick={() => setRevoking(inv)} aria-label={t("settings.people.revoke_named", { email: inv.email })}>
                    {t("settings.people.revoke")}
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {revoking && (
        <ConfirmRevoke
          invitation={revoking}
          onTakenBack={(id) => {
            onTakenBack(id);
            setResent((shown) => (shown?.invitation_id === id ? null : shown));
          }}
          onClose={() => setRevoking(null)}
        />
      )}
    </section>
  );
}

function ConfirmRevoke({ invitation, onTakenBack, onClose }: { invitation: Invitation; onTakenBack(id: string): void; onClose(): void }) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);

  const revoke = async () => {
    setBusy(true);
    setError(null);
    try {
      const { response, error: refused } = await client.DELETE("/v1/invitations/{invitation_id}", {
        params: { path: { invitation_id: invitation.invitation_id } },
      });
      if (!response.ok) throw refused;
      onTakenBack(invitation.invitation_id);
      await queryClient.invalidateQueries({ queryKey: INVITATIONS_KEY });
      onClose();
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && !busy && onClose()}>
      <DialogContent>
        <DialogTitle>{t("settings.people.revoke_title")}</DialogTitle>
        <DialogDescription>{t("settings.people.revoke_body", { email: invitation.email })}</DialogDescription>
        {error && <ApiErrorMessage error={error} />}
        <DialogFooter>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {t("settings.people.keep")}
          </Button>
          <Button onClick={() => void revoke()} busy={busy} busyLabel={t("ds.busy.deleting")}>
            {t("settings.people.revoke")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Everybody in the workspace, with what an admin may do to them: change the role, reset the password,
 * or take them out.
 *
 * **A role change and a removal reach the caller's own rank; a reset stays below it.** The service
 * refuses the first two only for somebody ranked above the caller (`auth.role_too_high`), so an owner
 * can undo making somebody an owner. Rows it would refuse show the role as text and no actions. The
 * role list offers only roles up to the caller's own, as the invite form does. The caller's own row
 * is not listed at all, so neither action can be aimed at themselves.
 */
function Members({ myRole, myMembership }: { myRole: Role; myMembership: string }) {
  const t = useT();
  const client = useApi();
  const [resetting, setResetting] = useState<Member | null>(null);
  const [removing, setRemoving] = useState<Member | null>(null);
  const [checking, setChecking] = useState<Member | null>(null);
  // What just happened, for somebody who cannot see the row change: the role, or the removal.
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const members = useQuery({
    queryKey: MEMBERS_KEY,
    queryFn: () =>
      walkPages(async (cursor) => {
        const { data, error } = await client.GET("/v1/members", { params: { query: { limit: PAGE, cursor } } });
        if (!data) throw error;
        return data;
      }),
  });
  const others = members.data?.filter((m) => m.membership_id !== myMembership) ?? [];
  const below = (role: Role) => ROLE_ORDER.indexOf(role) < ROLE_ORDER.indexOf(myRole);
  const notAbove = (role: Role) => ROLE_ORDER.indexOf(role) <= ROLE_ORDER.indexOf(myRole);

  return (
    <section className="grid gap-3 rounded-lg border border-border bg-surface p-4" aria-labelledby="people-members">
      <h2 id="people-members" className="text-base font-semibold">
        {t("password.reset.members_title")}
      </h2>
      {members.isError && <ApiErrorBanner error={asErrorBody(members.error)} onRetry={() => void members.refetch()} />}
      {error && <ApiErrorMessage error={error} />}
      {note && (
        <p role="status" className="inline-flex items-center gap-inline-xs text-sm text-success">
          <DrawIcon icon={CircleCheck} className="size-icon-sm shrink-0" />
          {note}
        </p>
      )}
      {members.isPending && <Loading />}
      {members.data && others.length === 0 && <p className="text-sm text-fg-muted">{t("password.reset.members_none")}</p>}
      {others.length > 0 && (
        <Table stack aria-labelledby="people-members">
          <TableHeader>
            <TableRow>
              <TableHead>{t("password.reset.name")}</TableHead>
              <TableHead>{t("settings.people.email")}</TableHead>
              <TableHead>{t("settings.people.role")}</TableHead>
              <TableHead>
                <span className="sr-only">{t("settings.people.actions")}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {others.map((m) => (
              <TableRow key={m.membership_id}>
                <TableCell slot="title">{m.name}</TableCell>
                <TableCell label={t("settings.people.email")}>{m.email}</TableCell>
                <TableCell label={t("settings.people.role")}>
                  {notAbove(m.role) ? (
                    <MemberRole
                      member={m}
                      myRole={myRole}
                      onChanged={(role) => {
                        setError(null);
                        setNote(t("members.role_changed", { email: m.email, role: t(`settings.people.role_${role}`) }));
                      }}
                      onRefused={(refusal) => {
                        setNote(null);
                        setError(refusal);
                      }}
                    />
                  ) : (
                    t(`settings.people.role_${m.role}`)
                  )}
                </TableCell>
                <TableCell slot="actions" className="text-right">
                  <Button variant="secondary" className="mr-2" onClick={() => setChecking(m)} aria-label={t("roles.check_named", { email: m.email })}>
                    {t("roles.check")}
                  </Button>
                  {below(m.role) && (
                    <Button variant="secondary" className="mr-2" onClick={() => setResetting(m)} aria-label={t("password.reset.button_named", { email: m.email })}>
                      {t("password.reset.button")}
                    </Button>
                  )}
                  {notAbove(m.role) && (
                    <Button variant="secondary" onClick={() => setRemoving(m)} aria-label={t("members.remove_named", { email: m.email })}>
                      {t("members.remove")}
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {resetting && <ResetPassword member={resetting} onClose={() => setResetting(null)} />}
      {checking && <CheckAccess member={checking} onClose={() => setChecking(null)} />}
      {removing && (
        <ConfirmRemove
          member={removing}
          onRemoved={() => {
            setError(null);
            setNote(t("members.removed", { email: removing.email }));
          }}
          onClose={() => setRemoving(null)}
        />
      )}
    </section>
  );
}

/**
 * The role of one member, as a menu that applies the moment it is picked (`updateMemberRole`).
 *
 * The picked role is held here as well as read from the list, so the menu shows the new role while
 * the call is in flight and goes back to the member's own role if the service refuses it.
 */
function MemberRole({
  member,
  myRole,
  onChanged,
  onRefused,
}: {
  member: Member;
  myRole: Role;
  onChanged(role: Role): void;
  onRefused(error: ApiErrorBody): void;
}) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const [picked, setPicked] = useState<Role | null>(null);
  const [busy, setBusy] = useState(false);
  const roles = ROLE_ORDER.slice(0, ROLE_ORDER.indexOf(myRole) + 1);

  const change = async (role: Role) => {
    setPicked(role);
    setBusy(true);
    try {
      const { data, error: refused } = await client.PATCH("/v1/members/{membership_id}", {
        params: { path: { membership_id: member.membership_id } },
        body: { role },
      });
      if (!data) throw refused;
      onChanged(role);
      await queryClient.invalidateQueries({ queryKey: MEMBERS_KEY });
      // The list has been read again, so the row's own role is the one to show from here on.
      setPicked(null);
    } catch (thrown) {
      setPicked(null);
      onRefused(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Select
      value={picked ?? member.role}
      disabled={busy}
      onValueChange={(v) => {
        if (v !== (picked ?? member.role)) void change(v as Role);
      }}
    >
      <SelectTrigger aria-label={t("members.role_of", { email: member.email })} className="w-36">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {roles.map((r) => (
          <SelectItem key={r} value={r}>
            {t(`settings.people.role_${r}`)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/**
 * What somebody may do, by the role **the server** has for them now and not the one on this screen: it
 * reads the list again on opening, and says nothing about the role until that answer is in.
 */
function CheckAccess({ member, onClose }: { member: Member; onClose(): void }) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const now = useQuery({
    queryKey: ["members", "check", member.membership_id],
    staleTime: 0,
    gcTime: 0,
    queryFn: async () => {
      const all = await walkPages(async (cursor) => {
        const { data, error } = await client.GET("/v1/members", { params: { query: { limit: PAGE, cursor } } });
        if (!data) throw error;
        return data;
      });
      // The table behind shows the same answer, if somebody else changed it meanwhile.
      queryClient.setQueryData(MEMBERS_KEY, all);
      return all.find((m) => m.membership_id === member.membership_id) ?? null;
    },
  });
  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent>
        <DialogTitle>{t("roles.check_title", { name: member.name || member.email })}</DialogTitle>
        <DialogDescription role="status">
          {now.isPending
            ? t("roles.checking")
            : now.data
              ? t("roles.check_now", { email: member.email, role: t(`settings.people.role_${now.data.role}`) })
              : now.data === null && t("roles.check_gone", { email: member.email })}
        </DialogDescription>
        {now.isError && <ApiErrorMessage error={asErrorBody(now.error)} />}
        {now.data && (
          <>
            <RoleAbilities role={now.data.role} />
            <p className="text-sm text-fg-muted">{t("roles.check_page")}</p>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Taking somebody out of the workspace is asked first: it ends their access right away. */
function ConfirmRemove({ member, onRemoved, onClose }: { member: Member; onRemoved(): void; onClose(): void }) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);

  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      const { response, error: refused } = await client.DELETE("/v1/members/{membership_id}", {
        params: { path: { membership_id: member.membership_id } },
      });
      if (!response.ok) throw refused;
      onRemoved();
      await queryClient.invalidateQueries({ queryKey: MEMBERS_KEY });
      onClose();
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && !busy && onClose()}>
      <DialogContent>
        <DialogTitle>{t("members.remove_title")}</DialogTitle>
        <DialogDescription>{t("members.remove_body", { email: member.email })}</DialogDescription>
        {error && <ApiErrorMessage error={error} />}
        <DialogFooter>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {t("members.remove_keep")}
          </Button>
          <Button onClick={() => void remove()} busy={busy} busyLabel={t("ds.busy.deleting")}>
            {t("members.remove")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Confirm, then show what came back: "emailed", or the link to pass on. */
function ResetPassword({ member, onClose }: { member: Member; onClose(): void }) {
  const t = useT();
  const client = useApi();
  const [copied, copy] = useCopy();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const [made, setMade] = useState<ResetLink | null>(null);

  const reset = async () => {
    setBusy(true);
    setError(null);
    try {
      const { data, error: refused } = await client.POST("/v1/members/{membership_id}/password-reset-link", {
        params: { path: { membership_id: member.membership_id } },
      });
      if (!data) throw refused;
      setMade(data);
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };

  // The service answers a path; the person receiving it needs the whole address of this UI.
  const link = made?.link ? new URL(made.link, window.location.origin).toString() : null;
  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && !busy && onClose()}>
      <DialogContent>
        <DialogTitle>{t("password.reset.title", { email: member.email })}</DialogTitle>
        {!made && <DialogDescription>{t("password.reset.body")}</DialogDescription>}
        {error && <ApiErrorMessage error={error} />}
        {made && !link && (
          <p role="status" className="inline-flex items-center gap-inline-xs text-sm text-success">
            <DrawIcon icon={CircleCheck} className="size-icon-sm shrink-0" />
            {t("password.reset.sent", { email: member.email })}
          </p>
        )}
        {link && (
          <div role="status" className="grid gap-2">
            <p className="text-sm text-fg">{t("password.reset.link_body", { email: member.email })}</p>
            <div className="flex flex-wrap items-center gap-2">
              <Input readOnly aria-label={t("password.reset.link_label")} value={link} className="font-mono" onFocus={(e) => e.target.select()} />
              <Button variant="secondary" onClick={() => void copy(link)}>
                <Copy aria-hidden />
                {copied ? t("settings.people.copied") : t("settings.people.copy")}
              </Button>
            </div>
            <p className="text-xs text-fg-muted">{t("password.reset.link_once")}</p>
          </div>
        )}
        <DialogFooter>
          {made ? (
            <Button onClick={onClose}>{t("password.reset.close")}</Button>
          ) : (
            <>
              <Button variant="secondary" onClick={onClose} disabled={busy}>
                {t("password.reset.cancel")}
              </Button>
              <Button onClick={() => void reset()} busy={busy} busyLabel={t("ds.busy.sending")}>
                {t("password.reset.confirm")}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
