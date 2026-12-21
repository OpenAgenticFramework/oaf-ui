// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Platform health → Versions** (contract M17, *Amendments (2026-12-10, image versions on Platform
 * health)*): what the release pins for each piece, and what each running piece says about itself.
 *
 * **A pin is not a running version.** An image swapped by hand runs something the release does not
 * name, so the pin column is headed *Release pin* and the running column shows only what was seen
 * running. The api reports itself, written the way a pin is, `version+commit`. Every other service
 * is what the runner sees it run, by image digest (oaf-api#83): the pin's version and the digest
 * when the digest is the pin's, the digest alone when it is not. A box or engine image runs only
 * during a run, so its Running is a dash and Status says whether the image is on the host. When the
 * service could not see the `ui` container, this UI's row falls back to the commit baked into the
 * bundle. A piece nothing reports has a dash for Running and says *Not reported* once, in Status,
 * never its pin.
 *
 * Loaded with the page, not with the first load (`check:bundle-size`).
 */
import { useQuery } from "@tanstack/react-query";
import { CircleAlert, CircleCheck, CircleHelp, HardDrive } from "lucide-react";
import { asErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import type { components } from "../../api/schema";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../../ds/components/table";
import { ApiErrorBanner } from "../../ds/patterns/ApiErrorMessage";
import { Badge } from "../../ds/patterns/Badge";
import { Loading } from "../../ds/patterns/Loading";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/releaseVersions.json";

addCatalogue(words);

type Piece = components["schemas"]["VersionPiece"];
type Status = Piece["status"];

/** The commit this bundle was built from (`BUILD_COMMIT` at build time), or `null` for a local build. */
export const UI_COMMIT: string | null = __OAF_UI_COMMIT__ === "dev" ? null : __OAF_UI_COMMIT__;

/** The same rule as the service's: the pin's commit (after `+`, at least 7 characters, so it names
 * one commit) must start the reported commit. */
export function statusOf(pinned: string, version: string | null, commit: string | null): Status {
  if (version === null && commit === null) return "not_reported";
  const plus = pinned.indexOf("+");
  if (plus >= 0 && plus < pinned.length - 1) {
    const pinnedCommit = pinned.slice(plus + 1).toLowerCase();
    return pinnedCommit.length >= 7 && commit !== null && commit.toLowerCase().startsWith(pinnedCommit) ? "matches" : "differs";
  }
  return version === pinned ? "matches" : "differs";
}

/** The service's pieces. The UI's own row keeps the service's answer when it compared the running
 * `ui` image by digest; otherwise it is answered by this bundle: its commit, or not reported for a
 * local build. A commit the service sent for `ui` is never shown as this UI's. */
export function withOwnReport(pieces: Piece[], uiCommit: string | null): Piece[] {
  return pieces.map((p) =>
    p.name === "ui" && !p.reported_digest ? { ...p, reported_version: null, reported_commit: uiCommit, status: statusOf(p.pinned_version, null, uiCommit) } : p,
  );
}

const short = (commit: string) => commit.slice(0, 7);

/** A piece's own report in the pin's form: `0.8.7+1da1f52`, or whichever half it reported. */
export function runningText(version: string | null, commit: string | null): string {
  if (version && commit) return `${version}+${short(commit)}`;
  return version ?? (commit ? short(commit) : "—");
}
const digestOf = (image: string) => {
  const at = image.indexOf("@sha256:");
  return at >= 0 ? `sha256:${image.slice(at + 8, at + 20)}` : image;
};
const shortDigest = (digest: string) => digest.slice(0, 19);

/** What runs: a box's dash (it runs only during a run), a service's digest under the pin's version
 * when they match, the digest alone when they differ, or the piece's own report. */
function Running({ piece: p }: { piece: Piece }) {
  const dash = <span className="text-fg-muted">—</span>;
  // A digest is shown only for a service compared by it; any other status ignores it.
  if (p.status !== "matches" && p.status !== "differs") return dash;
  if (p.reported_digest) {
    const digest = <span className="font-mono text-xs text-fg-muted">{shortDigest(p.reported_digest)}</span>;
    return p.status === "matches" ? (
      <span className="grid">
        <span>{p.pinned_version}</span>
        {digest}
      </span>
    ) : (
      digest
    );
  }
  // A service whose image has no digest differs with nothing known about what it runs.
  if (!p.reported_version && !p.reported_commit) return dash;
  return <>{runningText(p.reported_version ?? null, p.reported_commit ?? null)}</>;
}

function StatusMark({ status }: { status: Status }) {
  const t = useT();
  switch (status) {
    case "matches":
      return (
        <Badge tone="ok" icon={CircleCheck}>
          {t("operator.versions.matches")}
        </Badge>
      );
    case "differs":
      return (
        <Badge tone="danger" icon={CircleAlert}>
          {t("operator.versions.differs")}
        </Badge>
      );
    case "on_host":
      return (
        <Badge tone="ok" icon={HardDrive}>
          {t("operator.versions.on_host")}
        </Badge>
      );
    case "missing":
      return (
        <Badge tone="danger" icon={CircleAlert}>
          {t("operator.versions.missing")}
        </Badge>
      );
    default:
      return <Badge icon={CircleHelp}>{t("operator.versions.not_reported")}</Badge>;
  }
}

export default function Versions() {
  const t = useT();
  const client = useApi();
  const query = useQuery({
    queryKey: ["operator", "version"],
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/operator/version");
      if (!data) throw error;
      return data;
    },
  });

  return (
    <section aria-labelledby="health-versions" className="grid gap-3 rounded-lg border border-border bg-surface p-4">
      <div className="grid gap-1">
        <h2 id="health-versions" className="text-base font-semibold">
          {t("operator.versions.title")}
        </h2>
        {query.data?.release && <p className="text-sm text-fg-muted">{t("operator.versions.release", { release: query.data.release })}</p>}
      </div>
      {query.isPending ? (
        <Loading />
      ) : query.isError ? (
        <ApiErrorBanner error={asErrorBody(query.error)} onRetry={() => void query.refetch()} />
      ) : (query.data.pieces ?? []).length === 0 ? (
        <p className="text-sm text-fg-muted">{t("operator.versions.no_release")}</p>
      ) : (
        <>
          <p className="text-sm text-fg-muted">{t("operator.versions.intro")}</p>
          <Table stack aria-label={t("operator.versions.title")}>
            <TableHeader>
              <TableRow>
                <TableHead>{t("operator.versions.piece")}</TableHead>
                <TableHead>{t("operator.versions.pinned")}</TableHead>
                <TableHead>{t("operator.versions.running")}</TableHead>
                <TableHead>{t("operator.versions.status")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {withOwnReport(query.data.pieces ?? [], UI_COMMIT).map((p) => (
                <TableRow key={p.name} data-piece={p.name}>
                  <TableCell slot="title" className="font-medium">{p.name}</TableCell>
                  <TableCell label={t("operator.versions.pinned")}>
                    <span className="grid">
                      <span>{p.pinned_version}</span>
                      <span className="font-mono text-xs text-fg-muted">{digestOf(p.pinned_image)}</span>
                    </span>
                  </TableCell>
                  <TableCell label={t("operator.versions.running")}>
                    <Running piece={p} />
                  </TableCell>
                  <TableCell slot="status">
                    <StatusMark status={p.status} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </>
      )}
    </section>
  );
}
