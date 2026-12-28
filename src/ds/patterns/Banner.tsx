// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { ChevronDown, CircleCheck, CircleDashed, CircleX, Inbox, Info, LoaderCircle, Lock, TriangleAlert, WifiOff, type LucideIcon } from "lucide-react";
import { useEffect, useId, useState, type ComponentProps, type ReactNode } from "react";
import { useT } from "../../i18n";
import { Button } from "../components/button";
import { cn } from "../cn";
import { useTechnicalLevel } from "../technicalLevel";
import { Disclosure } from "./Disclosure";
import "./notices.css";

/**
 * The five tones and their aliases (feedback states, d-state "system"): `offline` and `blocked` are
 * warning's amber with their own icon (approved 6), `online` is success, `empty` is info.
 */
export type BannerTone = "info" | "success" | "warning" | "danger" | "activity" | "offline" | "online" | "blocked" | "empty";

/** The one gesture each tone makes once it has arrived, on its icon. */
type Cue = "ring" | "draw" | "tilt" | "pop" | "spin" | "settle";

const TONES: Record<BannerTone, { box: string; icon: string; Icon: LucideIcon; cue: Cue }> = {
  info: { box: "border-info-border bg-info-bg", icon: "text-info", Icon: Info, cue: "ring" },
  success: { box: "border-success-border bg-success-bg", icon: "text-success", Icon: CircleCheck, cue: "draw" },
  warning: { box: "border-warning-border bg-warning-bg", icon: "text-warning", Icon: TriangleAlert, cue: "tilt" },
  danger: { box: "border-danger-border bg-danger-bg", icon: "text-danger", Icon: CircleX, cue: "pop" },
  activity: { box: "border-activity-border bg-activity-bg", icon: "text-activity", Icon: LoaderCircle, cue: "spin" },
  offline: { box: "border-offline-border bg-offline-bg", icon: "text-offline", Icon: WifiOff, cue: "tilt" },
  online: { box: "border-success-border bg-success-bg", icon: "text-success", Icon: CircleCheck, cue: "draw" },
  blocked: { box: "border-blocked-border bg-blocked-bg", icon: "text-blocked", Icon: Lock, cue: "settle" },
  empty: { box: "border-info-border bg-info-bg", icon: "text-info", Icon: Inbox, cue: "draw" },
};

const CUE_CLASS: Record<Cue, string> = {
  ring: "fb-ring-once",
  draw: "fb-draw",
  tilt: "fb-tilt-once",
  pop: "fb-pop",
  spin: "fb-spin",
  settle: "fb-settle",
};

/** How long a ring stays under reduced motion, where `fb-ring-once` is a static ring while the class is on. */
const RING_STAYS_MS = 4000;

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
  /**
   * A standing note, not news: `role="note"`, not a live region, so nothing is announced when it is drawn
   * and it never answers a page's `getByRole("status")` (a setting's lasting caveat, a step's precondition,
   * a notice whose announcement goes through a live region of its own). Ignored with `urgent`.
   */
  note?: boolean;
  /** Full bleed under a page header: no radius, no side borders. */
  page?: boolean;
  /** Another icon than the tone's. */
  icon?: LucideIcon;
  /**
   * One line in a page's header (the run page's failure, LAYOUT.md "Banner: the two-layer error"): the title and
   * the body run on as one sentence, the actions and a "Details" disclosure sit at the end of the same line, and the
   * technical layer opens under it. It wraps on a narrow screen.
   */
  compact?: boolean;
  /**
   * Set to `false` to let the banner leave: it fades out (`duration-exit`), then is gone. Leave it out
   * for a banner the caller simply stops drawing.
   */
  open?: boolean;
};

/**
 * M16: **a situation that affects the whole surface** and may need a decision (mockup `oaf-banner`,
 * COMPONENTS.md "Banner"): a failure, offline, a conflict, a lock lost, no model available. Its
 * failure form is **the two-layer error** of proposal §4.6: the message once, as the title; the next
 * step as the body and its actions; the operator's detail folded under "Show technical details", open
 * by default at the technical level (`useTechnicalLevel`).
 *
 * Feedback states (d-state "system", A): a 3 px tone stripe on the start edge, the tone's icon and the
 * title, on the tone's tint. It slides down 8 px as it arrives and fades as it leaves (`open`); then its
 * icon makes the tone's one gesture: info sends a ring, success draws its check, warning tilts, danger
 * pops, activity turns (a dashed circle under reduced motion), blocked settles. Under reduced motion
 * nothing moves; the stripe, the icon and the title carry it.
 *
 * Long unbroken words (an id, a reference, a URL, a tool's name) wrap anywhere inside the banner, in
 * the title, the body and the technical layer alike, so nothing runs past its edge (oaf-ui#140).
 *
 * Tone, icon and a title, never colour alone. One banner per surface at a time. Any other prop
 * (`data-testid`, `id`, `aria-*`) goes to the banner itself.
 */
export function Banner({ tone = "info", title, children, actions, technical, urgent, note, page, icon, open, compact, className, ...rest }: BannerProps) {
  const t = useT();
  const level = useTechnicalLevel();
  const present = usePresence(open ?? true);
  const { box, icon: iconColour } = TONES[tone];
  if (!present) return null;
  if (compact)
    return (
      <CompactBanner tone={tone} title={title} actions={actions} technical={technical} icon={icon} open={open} className={cn(box, className)} role={urgent ? "alert" : note ? "note" : "status"} rest={rest}>
        {children}
      </CompactBanner>
    );
  return (
    <div
      data-tone={tone}
      data-state={open === false ? "closed" : "open"}
      {...rest}
      role={urgent ? "alert" : note ? "note" : "status"}
      className={cn("oaf-notice flex items-start gap-inline-sm border p-inset-md text-ui text-fg", page ? "border-x-0" : "rounded-lg", box, className)}
    >
      <NoticeIcon tone={tone} icon={icon} className={cn("mt-0.5", iconColour)} />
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

/**
 * The banner as one line (`compact`): the tone's icon, the title in bold and the body as one sentence, then the
 * actions and "Details" at the end of the line. The technical layer is a button-driven disclosure whose region opens
 * under the whole line, so the line keeps its height while it is closed; open by default at the technical level.
 */
function CompactBanner({
  tone,
  title,
  children,
  actions,
  technical,
  icon,
  open,
  className,
  role,
  rest,
}: {
  tone: BannerTone;
  title: ReactNode;
  children: ReactNode;
  actions: ReactNode;
  technical: ReactNode;
  icon: LucideIcon | undefined;
  open: boolean | undefined;
  className: string;
  role: string;
  rest: Omit<ComponentProps<"div">, "title" | "role">;
}) {
  const t = useT();
  const level = useTechnicalLevel();
  const region = `${useId()}-technical`;
  const [mine, setMine] = useState<boolean | null>(null);
  const shown = mine ?? level === "technical";
  return (
    <div
      data-tone={tone}
      data-state={open === false ? "closed" : "open"}
      data-compact=""
      {...rest}
      role={role}
      className={cn("oaf-notice flex flex-wrap items-center gap-x-inline-md rounded-lg border ps-inset-md pe-inset-sm text-ui text-fg", className)}
    >
      <div className="flex min-w-0 flex-1 basis-80 items-start gap-inline-sm py-inset-sm">
        <NoticeIcon tone={tone} icon={icon} className={cn("mt-0.5", TONES[tone].icon)} />
        {/* One sentence: the body's paragraphs run on after the title. */}
        <div className="min-w-0 wrap-anywhere [&_p]:inline [&>*]:inline [&>:not(:first-child)+*]:ms-1">
          {title && <p className="font-semibold">{title}</p>} {children}
        </div>
      </div>
      {(actions || technical) && (
        // On a phone the quiet actions and Details keep one row under the sentence (wave 2 mockup): their side padding
        // narrows, their 44 px regions stay.
        <div className="flex flex-wrap items-center gap-x-inline-xs max-sm:-ms-inline-sm max-sm:w-full max-sm:[&_button]:px-inline-sm">
          {actions}
          {technical && (
            <Button variant="ghost" size="sm" aria-expanded={shown} aria-controls={region} onClick={() => setMine(!shown)} data-testid="banner-technical-toggle">
              {t("ds.banner.details")}
              <ChevronDown aria-hidden className={cn("transition-transform duration-fast ease-out", shown && "rotate-180")} />
            </Button>
          )}
        </div>
      )}
      {technical && (
        <div id={region} hidden={!shown} className="grid basis-full gap-stack-sm pb-inset-sm wrap-anywhere" data-testid="banner-technical">
          {technical}
        </div>
      )}
    </div>
  );
}

/**
 * A notice's tone icon with the tone's one gesture as it arrives (the banner's, and the toast's in its tile):
 * info sends a ring, success draws its check, warning tilts, danger pops, activity turns, blocked settles. A
 * loop (activity) has a static twin of another shape under reduced motion: a dashed circle.
 */
export function NoticeIcon({ tone, icon, className }: { tone: BannerTone; icon?: LucideIcon; className?: string }) {
  const { Icon: ToneIcon, cue } = TONES[tone];
  return <ToneCue Icon={icon ?? ToneIcon} cue={cue} className={className} />;
}

function ToneCue({ Icon, cue, className }: { Icon: LucideIcon; cue: Cue; className?: string }) {
  const [ringOn, setRingOn] = useState(cue === "ring");
  useEffect(() => {
    if (cue !== "ring") return;
    const id = setTimeout(() => setRingOn(false), RING_STAYS_MS);
    return () => clearTimeout(id);
  }, [cue]);
  if (cue === "spin") {
    return (
      <span className={cn("inline-flex shrink-0", className)} data-cue="spin">
        <Icon aria-hidden className="fb-spin size-icon-sm motion-reduce:hidden" />
        <CircleDashed aria-hidden data-static-twin className="hidden size-icon-sm motion-reduce:inline" />
      </span>
    );
  }
  if (cue === "ring") {
    return (
      <span className={cn("inline-flex shrink-0 rounded-pill", ringOn && CUE_CLASS.ring, className)} data-cue="ring">
        <Icon aria-hidden className="size-icon-sm" />
      </span>
    );
  }
  return <Icon aria-hidden data-cue={cue} ref={cue === "draw" ? drawIconRef : undefined} className={cn("size-icon-sm shrink-0", CUE_CLASS[cue], className)} />;
}

/**
 * Gives every shape of an icon `pathLength="1"`, so `fb-draw` can draw it in (stroke-dashoffset 1 to 0).
 * Pass as the icon's `ref`.
 */
export function drawIconRef(svg: SVGSVGElement | null): void {
  svg?.querySelectorAll("path, line, polyline, polygon, circle, rect, ellipse").forEach((shape) => shape.setAttribute("pathLength", "1"));
}

/**
 * Keeps something drawn while it leaves: `true` while `open`, and for `duration-exit` after it turns
 * `false` (its fade), then `false`.
 */
export function usePresence(open: boolean): boolean {
  const [present, setPresent] = useState(open);
  if (open && !present) setPresent(true);
  useEffect(() => {
    if (open || !present) return;
    const id = setTimeout(() => setPresent(false), exitMs());
    return () => clearTimeout(id);
  }, [open, present]);
  return present;
}

function exitMs(): number {
  if (typeof document === "undefined") return 0;
  const value = getComputedStyle(document.documentElement).getPropertyValue("--oaf-motion-duration-exit").trim();
  const ms = value.endsWith("ms") ? Number.parseFloat(value) : value.endsWith("s") ? Number.parseFloat(value) * 1000 : Number.NaN;
  return Number.isFinite(ms) ? ms : 0;
}
