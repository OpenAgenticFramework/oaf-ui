// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { RuleTester } from "eslint";
import tseslint from "typescript-eslint";
import { describe, it } from "vitest";
import oaf from "./oaf.js";

RuleTester.describe = describe;
RuleTester.it = it;
RuleTester.itOnly = it.only;

const tester = new RuleTester({
  languageOptions: { parser: tseslint.parser, parserOptions: { ecmaFeatures: { jsx: true } } },
});

describe("test_no_literal_strings_in_jsx", () => {
    tester.run("no-literal-strings", oaf.rules["no-literal-strings"], {
      valid: [
        "const a = <p>{t('pages.home.title')}</p>;",
        "const a = <p> {count} · </p>;",
        "const a = <Icon aria-hidden className='size-4' />;",
        "const a = <input type='email' id='x' />;",
        "const a = <button aria-label={t('ds.close')} />;",
      ],
      invalid: [
        { code: "const a = <p>Hello there</p>;", errors: [{ messageId: "literal" }] },
        { code: "const a = <p>{'Hola'}</p>;", errors: [{ messageId: "literal" }] },
        { code: "const a = <button aria-label='Close' />;", errors: [{ messageId: "literal" }] },
        { code: "const a = <input placeholder={`Search`} />;", errors: [{ messageId: "literal" }] },
        { code: "const a = <img alt='Logo' />;", errors: [{ messageId: "literal" }] },
        { code: "const a = <p>Ñandú</p>;", errors: [{ messageId: "literal" }] },
      ],
    });
  });

describe("test_no_raw_fetch_outside_api_module", () => {
    tester.run("no-raw-fetch", oaf.rules["no-raw-fetch"], {
      valid: [
        { code: "fetch('/v1/me');", filename: "/repo/src/api/session.ts" },
        { code: "client.GET('/v1/me');", filename: "/repo/src/screens/x/Page.tsx" },
      ],
      invalid: [
        { code: "fetch('/v1/me');", filename: "/repo/src/screens/x/Page.tsx", errors: [{ messageId: "fetch" }] },
        { code: "window.fetch('/v1/me');", filename: "/repo/src/shell/AppShell.tsx", errors: [{ messageId: "fetch" }] },
        { code: "globalThis.fetch(u);", filename: "/repo/src/ds/x.ts", errors: [{ messageId: "fetch" }] },
        { code: "new EventSource(u);", filename: "/repo/src/screens/runs/Run.tsx", errors: [{ messageId: "fetch" }] },
        { code: "new XMLHttpRequest();", filename: "/repo/src/App.tsx", errors: [{ messageId: "fetch" }] },
      ],
    });
  });

describe("no raw colours", () => {
    tester.run("no-raw-colours", oaf.rules["no-raw-colours"], {
      valid: [
        "const c = 'bg-surface text-fg border-status-failed';",
        "const c = 'text-sm bg-accent hover:bg-accent-hover';",
      ],
      invalid: [
        { code: "const c = 'text-red-700';", errors: [{ messageId: "colour" }] },
        { code: "const c = 'hover:bg-white';", errors: [{ messageId: "colour" }] },
        { code: "const c = { color: '#ff0000' };", errors: [{ messageId: "colour" }] },
        { code: "const c = `bg-[#123456] p-2`;", errors: [{ messageId: "colour" }] },
        { code: "const c = 'rgb(0 0 0)';", errors: [{ messageId: "colour" }] },
      ],
    });
  });
