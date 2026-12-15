// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** A sample answer for the gallery and `?run_markdown`: every block and inline piece `Markdown` draws, and what it refuses. */
export const SAMPLE_ANSWER = [
  "# Tech · Saturday, December 12",
  "",
  "Five stories from the last 24 hours. What matters most to **Acme** comes first, *briefly*.",
  "",
  "1. **AI regulation.** The code of practice is out. [Source](https://example.test/ai)",
  "2. **Cybersecurity.** Update the router firmware today.",
  "   - Nested: tell remote workers.",
  "",
  "## Why it matters",
  "",
  "| Topic | Impact for Acme | Sources |",
  "|---|---|---|",
  "| AI regulation | Review the published agents before 2027 | 4 |",
  "| Cybersecurity | Tell remote workers | 3 |",
  "",
  "> Sources checked with `web_search`. ~~Unchecked figures~~ were left out.",
  "",
  "```",
  "curl https://example.test/v1/news?day=2026-12-12",
  "```",
  "",
  "---",
  "",
  "Raw HTML stays text: <b>not bold</b>; a [javascript: link](javascript:alert(1)) is its words; https://example.test/b is a link.",
].join("\n");
