// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { CircleCheck, CircleX, Info, TriangleAlert, type LucideIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { useT } from "../../i18n";
import { cn } from "../cn";
import { useTechnicalLevel } from "../technicalLevel";
import { Disclosure } from "./Disclosure";

export type BannerTone = "info" | "success" | "warning" | "danger";

const TONES: Record<BannerTone, { box: string; icon: string; Icon: LucideIcon }> = {
  info: { box: "border-info-border bg-info-bg", icon: "text-info", Icon: Info },
  success: { box: "border-success-border bg-success-bg", icon: "text-success", Icon: CircleCheck },
  warning: { box: "border-warning-border bg-warning-bg", icon: "text-warning", Icon: TriangleAlert },
  danger: { box: "border-danger-border bg-danger-bg", icon: "text-danger", Icon: CircleX },
};

export type BannerProps = Omit<ComponentProps<"div">, "title" | "role"> & {
  tone?: BannerTone;
  /** The message, in bold: what happened, in the person's words (the first layer of proposal §4.6). */
  title?: ReactNode;
  /** The body: the next step, said as what to do. */
  children?: ReactNode;
  /** Buttons for the next step (Try again, Copy report, Explain), small, after the body. */
  actions?: ReactNode;
  /**
   * The operator's layer: what an administrator or a technical person needs (code, reference, cause).
   * Folded under "Show technical details", open by default at the technical level. Leave it out for
   * someone who has nothing to do with it.
   */
  technical?: ReactNode;
  /** `role="alert"` when work is blocked or lost (a page that failed, a conflict); else `role="status"`. */
  urgent?: boolean;
  /** Full bleed under a page header: no radius, no side borders. */
  page?: boolean;
  /** Another icon than the tone's. */
  icon?: LucideIcon;
};

/**
 * M16: **a situation that affects the whole surface** and may need a decision (mockup `oaf-banner`,
 * COMPONENTS.md "Banner"): a failure, offline, a conflict, a lock lost, no model available. Its
 * failure form is **the two-layer error** of proposal §4.6: the message once, as the title; the next
 * step as the body and its actions; the operator's detail folded under "Show technical details", open
 * by default at the technical level (`useTechnicalLevel`).
 *
 * Long unbroken words (an id, a reference, a URL, a tool's name) wrap anywhere inside the banner, in
 * the title, the body and the technical layer alike, so nothing runs past its edge (oaf-ui#140).
 *
 * Tone, icon and a title, never colour alone. One banner per surface at a time. Any other prop
 * (`data-testid`, `id`, `aria-*`) goes to the banner itself.
 */
export function Banner({ tone = "info", title, children, actions, technical, urgent, page, icon, className, ...rest }: BannerProps) {
  const t = useT();
  const level = useTechnicalLevel();
  const { box, icon: iconColour, Icon: ToneIcon } = TONES[tone];
  const Icon = icon ?? ToneIcon;
  return (
    <div
      data-tone={tone}
      {...rest}
      role={urgent ? "alert" : "status"}
      className={cn("flex items-start gap-inline-sm border p-inset-md text-ui text-fg", page ? "border-x-0" : "rounded-lg", box, className)}
    >
      <Icon aria-hidden className={cn("mt-0.5 size-icon-sm shrink-0", iconColour)} />
      <div className="flex min-w-0 flex-1 flex-col gap-stack-xs wrap-anywhere">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className="grid gap-stack-xs">{children}</div>}
        {actions && <div className="mt-stack-xs flex flex-wrap gap-inline-sm">{actions}</div>}
        {technical && (
          <Disclosure bare technical summary={level === "technical" ? t("ds.banner.technical_details") : t("ds.banner.show_technical_details")} data-testid="banner-technical">
            {technical}
          </Disclosure>
        )}
      </div>
    </div>
  );
}
