// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * What a selector of the assistant's model shows about `builderModel`: a label on each recommended
 * model, and a plain warning when the choice looks too small.
 */
import { TriangleAlert } from "lucide-react";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import assistantScreenWords from "../../i18n/lazy/assistantScreen.json";
import { isLikelySmallModel, isRecommendedBuilderModel, RECOMMENDED_BUILDER_MODELS } from "./builderModel";

addCatalogue(assistantScreenWords);

export function RecommendedLabel({ model }: { model: string }) {
  const t = useT();
  if (!isRecommendedBuilderModel(model)) return null;
  return <span className="ml-2 rounded bg-surface-muted px-inline-sm py-0.5 text-xs text-fg-muted">{t("assistant.model_picker.recommended")}</span>;
}

export function BuilderModelWarning({ model }: { model: string | null | undefined }) {
  const t = useT();
  if (!model || !isLikelySmallModel(model)) return null;
  return (
    <p role="note" className="inline-flex items-start gap-inline-sm text-sm text-fg">
      <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-warning" />
      {t("assistant.model_picker.small_warning", { model: RECOMMENDED_BUILDER_MODELS[0] })}
    </p>
  );
}
