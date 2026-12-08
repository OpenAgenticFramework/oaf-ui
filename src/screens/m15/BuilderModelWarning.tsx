// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** The plain warning beside a choice of the assistant's model, when `builderModel` thinks it small. */
import { TriangleAlert } from "lucide-react";
import { useT } from "../../i18n";
import { isLikelySmallModel, RECOMMENDED_BUILDER_MODELS } from "./builderModel";

export function BuilderModelWarning({ model }: { model: string | null | undefined }) {
  const t = useT();
  if (!model || !isLikelySmallModel(model)) return null;
  return (
    <p role="note" className="inline-flex items-start gap-1.5 text-sm text-fg">
      <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-danger" />
      {t("assistant.model_picker.small_warning", { model: RECOMMENDED_BUILDER_MODELS[0] })}
    </p>
  );
}
