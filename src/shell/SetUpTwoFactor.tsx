// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * What to do about a workspace switch refused `auth.two_factor_enrolment_required` (oaf-ui#56): the
 * reason, and the account screen where two-factor is set up. Once it is, the same switch goes through.
 */
import { useT } from "../i18n";
import { Link } from "./router";

export function SetUpTwoFactor() {
  const t = useT();
  return (
    <>
      {t("shell.switch_needs_two_factor")}{" "}
      <Link href="/account/two-factor" className="text-accent underline underline-offset-4">
        {t("shell.set_up_two_factor")}
      </Link>
    </>
  );
}
