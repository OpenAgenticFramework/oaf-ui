// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Which model the assistant builds with, where the building happens, and where to change it.
 *
 * **One place to change it: Settings → Models** (oaf-ui#109, audit W8; decision 20). "Change model"
 * is a link there, not a second picker on Home and in the builders. The picker shows on Home only
 * while the assistant cannot work at all (no provider yet, or a model that cannot use tools:
 * `ProviderFormGate`, `ModelCannotUseTools`), because then there is nothing else to do first.
 *
 * It sits under the build buttons, so it reads as a setting of what those buttons start. On Home's
 * centred cards it is centred with them (`centered`).
 *
 * The link is offered with `provider.manage`, which changing the model defaults needs. Anybody else
 * sees the model and no link.
 *
 * It is information, so it says so in the info tone (F-074): the info icon before the words, which stay
 * in the muted text colour. **On Home (`home`) it is plain muted text and a link like Home's others**
 * (`.home-link`: underlined, 28 px with a pointer, 44 on touch), as the mockup draws it: there the info hue
 * is the same teal as the Needs you marker (`tokens.css`), so an icon in it would read as "needs you".
 * The builders keep the icon and the link as they were.
 */
import { useQuery } from "@tanstack/react-query";
import { Info } from "lucide-react";
import { useApi, useMyActions } from "../../api/react";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import assistantScreenWords from "../../i18n/lazy/assistantScreen.json";
import { Link } from "../../shell/router";
import { MODEL_DEFAULTS_KEY, modelOptionsQuery } from "../m04/modelOptions";
import { PROVIDER_MANAGE } from "./assistant";
import { BuilderModelWarning } from "./BuilderModelWarning";

addCatalogue(assistantScreenWords);

/** Settings → Models (`settings/Settings.tsx`), named here so this line does not load that page. */
export const MODEL_SETTINGS_PATH = "/settings/models";

export function BuilderModelLine({ centered = false, home = false }: { centered?: boolean; home?: boolean }) {
  const t = useT();
  const client = useApi();
  const mayManage = useMyActions().has(PROVIDER_MANAGE);
  const defaults = useQuery({
    queryKey: MODEL_DEFAULTS_KEY,
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/model-defaults");
      if (!data) throw error;
      return data;
    },
  });
  const options = useQuery(modelOptionsQuery(client, "tools"));
  const names = options.data?.names;
  const model = defaults.data?.assistant_model;
  // Nothing to say until the default is read, and nothing when there is none: the place shows the
  // provider form or the picker itself then. The provider's name is waited for too, so the line
  // does not flash its id; a list that failed to load leaves the id rather than no line at all.
  if (!model || options.isPending) return null;
  const provider = names?.get(model.provider_id) ?? model.provider_id;
  return (
    <div className={centered ? "grid justify-items-center gap-2 text-center" : "grid gap-2"}>
      <p className={`flex flex-wrap items-center gap-x-2 gap-y-1 ${home ? "oaf-plate w-fit text-ui" : "text-sm"} text-fg-muted${centered ? " justify-center" : ""}`}>
        {home ? (
          <span>{t("assistant.model_line.builds_with", { model: model.model_name, provider })}</span>
        ) : (
          <span className="inline-flex items-center gap-inline-xs" data-tone="info">
            <Info aria-hidden className="size-icon-sm shrink-0 text-info" />
            <span>{t("assistant.model_line.builds_with", { model: model.model_name, provider })}</span>
          </span>
        )}
        {mayManage && (
          <Link href={MODEL_SETTINGS_PATH} className={home ? "home-link hit-target" : "text-accent underline-offset-4 hover:underline"}>
            {t("assistant.model_line.change")}
          </Link>
        )}
      </p>
      <BuilderModelWarning model={model.model_name} />
    </div>
  );
}
