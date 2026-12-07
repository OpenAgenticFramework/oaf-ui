// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The browser suite's CSP server (oaf-ui#188): `vite preview` of a production build, answering with
 * the headers nginx sends, read from `security-headers.conf` itself, so the policy the specs run
 * under is the text that ships. Used only by `playwright.csp.config.ts` (`OAF_CSP_E2E=1`).
 *
 * The one addition is `report-uri /__csp-report`: every violation any page reports is appended to
 * `OAF_CSP_REPORT_FILE`, and the run's global teardown fails if anything but the deliberate controls
 * in `csp.spec.ts` is there. That is how a whole suite's worth of screens is checked without each spec
 * listening for violations itself.
 */
import { appendFileSync, readFileSync } from "node:fs";
import type { Plugin } from "vite";
import { policyText } from "../../scripts/csp-policy.ts";

/** The API origin `scripts/runtime-config.sh` would write for `public/config.json`, the build's own. */
function apiOrigin(): string {
  const { apiBaseUrl } = JSON.parse(readFileSync("public/config.json", "utf8")) as { apiBaseUrl: string };
  return /^(https?:\/\/([A-Za-z0-9.-]+|\[[0-9A-Fa-f:.]+\])(:[0-9]{1,5})?)(\/.*)?$/.exec(apiBaseUrl)?.[1] ?? "";
}

/** Every `add_header` of the file but HSTS (the preview is http), with the CSP's origin filled in. */
export function servedHeaders(): Record<string, string> {
  const conf = readFileSync("security-headers.conf", "utf8");
  const headers: Record<string, string> = {};
  for (const m of conf.matchAll(/^add_header\s+([A-Za-z-]+)\s+"([^"]*)"/gm)) headers[m[1]] = m[2];
  headers["Content-Security-Policy"] = policyText(conf, apiOrigin());
  return headers;
}

export const REPORT_PATH = "/__csp-report";

export function cspPreview(reportFile: string): Plugin {
  const headers = servedHeaders();
  headers["Content-Security-Policy"] += `; report-uri ${REPORT_PATH}`;
  return {
    name: "oaf-csp-preview",
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.url === REPORT_PATH && req.method === "POST") {
          let body = "";
          req.on("data", (chunk: Buffer) => (body += chunk.toString()));
          req.on("end", () => {
            appendFileSync(reportFile, `${body.replace(/\n/g, " ")}\n`);
            res.statusCode = 204;
            res.end();
          });
          return;
        }
        for (const [name, value] of Object.entries(headers)) res.setHeader(name, value);
        next();
      });
    },
  };
}
