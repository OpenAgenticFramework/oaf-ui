// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Workspace settings → **Require two-factor for all members** (`updateTenantAuthPolicy`, oaf-ui#56).
 *
 * **Only an owner may change it**, so an admin is shown the value and no switch, with a line saying
 * who can. That is a hint for hiding a control nobody else can use, never the permission check: the
 * server refuses anybody else `auth.forbidden` and the refusal is shown if it comes back anyway.
 *
 * **Turning it on interrupts nobody.** No session ends; each member is asked to enrol at their next
 * sign-in, which is what `TwoFactorRequired` then walks them through. The screen says so, because
 * "require two-factor for everyone" reads like something that signs people out.
 *
 * Loaded when the settings page draws it, with its words, so neither is in the first load.
 */
import { useMe } from "../../api/react";
import { asErrorBody } from "../../api/errors";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Badge } from "../../ds/patterns/Badge";
import { Loading } from "../../ds/patterns/Loading";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/twoFactor.json";
import { useAuthPolicy, useSetRequireTwoFactor } from "./authPolicy";

addCatalogue(words);

export default function RequireTwoFactor() {
  const t = useT();
  const me = useMe();
  const policy = useAuthPolicy();
  const { set, busy, error } = useSetRequireTwoFactor();
  const mayChange = me.role === "owner";
  // `undefined` until the read answers, or when the last one failed, even if an earlier one answered:
  // an owner may have changed it since. Never shown as "not required", which this would not know.
  const on = policy.isError ? undefined : policy.data?.require_two_factor;
  return (
    <section className="grid gap-3 rounded-lg border border-border bg-surface p-4" aria-labelledby="workspace-two-factor">
      <h2 id="workspace-two-factor" className="text-base font-semibold">
        {t("two_factor.workspace.title")}
      </h2>
      {on === undefined ? (
        <>
          <p className="text-sm text-fg">{t("two_factor.workspace.toggle")}</p>
          {!policy.isError && <Loading />}
        </>
      ) : mayChange ? (
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            role="switch"
            data-testid="require-two-factor"
            className="size-4 accent-accent"
            checked={on}
            disabled={busy}
            onChange={(e) => void set(e.target.checked)}
          />
          {t("two_factor.workspace.toggle")}
        </label>
      ) : (
        <>
          <p className="text-sm text-fg">{t("two_factor.workspace.toggle")}</p>
          <Badge tone={on ? "ok" : "neutral"}>{on ? t("two_factor.workspace.state_on") : t("two_factor.workspace.state_off")}</Badge>
          <p className="text-sm text-fg-muted">{t("two_factor.workspace.owner_only")}</p>
        </>
      )}
      <p className="text-sm text-fg-muted">{t("two_factor.workspace.note")}</p>
      {policy.isError && <ApiErrorMessage error={asErrorBody(policy.error)} />}
      {error && <ApiErrorMessage error={error} />}
    </section>
  );
}
