// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * OpenAgenticFramework#698: the documentation-only decision that lets a docs change skip the
 * expensive jobs.
 *
 * Two halves, the shape glue's guard of the same name has.
 *
 * The RULES, in scripts/ci_docs_only.py: what is light, what is heavy, and the ways of not
 * knowing, which must all answer `false`. They are exercised through the real script against
 * throwaway git repositories, so what is tested is what CI runs -- not a second copy of the rules
 * written in TypeScript.
 *
 * The WIRING, in .github/workflows/test.yml and image.yml, read as text. Four faults, each
 * reported:
 *
 *   - a light job that reads the decision;
 *   - a gated job that dropped the gate;
 *   - a gated job that dropped `!cancelled()`, so a failed `changes` job would SKIP it -- and both
 *     gated jobs are required checks, which GitHub counts as passing when they skip;
 *   - the classifier being run from the pull request's own copy instead of the base revision.
 *
 * This file is in the unit suite, which the gated `test` job runs. That is sound and not circular:
 * a change that could break the gate is a change to a workflow, to scripts/ci_docs_only.py or to
 * this file, and every one of those paths is heavy, so the decision is `false` and this guard
 * runs. A documentation-only change cannot reach any of them.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { expect, test } from "vitest";

const SCRIPT = "scripts/ci_docs_only.py";
const WORKFLOWS = ".github/workflows";

// The gate, as exact text. A substring check such as `cond.includes("docs_only")` would pass just
// as happily on an inverted comparison, which is the opposite of the intent.
const GATE =
  "(github.event_name != 'pull_request' || needs.changes.outputs.docs_only != 'true')";
const IF_PREFIX = "${{ !cancelled() && ";
// The two halves of "read the classifier from the trusted base revision", and the shapes that mean
// the pull request's own copy is being run instead.
const FROM_BASE = 'git show "$BASE:scripts/ci_docs_only.py" > "$cls"';
const RUN_COPY = 'python3 -I "$cls"';
const OWN_COPY = ['python3 -I scripts/', 'scripts/ci_docs_only.py "$BASE"'];

// The expensive jobs, one per workflow, measured on three pull-request heads on 2026-11-30:
// `test` 6m27-7m17 and `image` 1m09-1m11 of a 7m43-8m31 head. `ci.yml`'s `Validate Repository
// Files` is 5 s and is deliberately NOT gated -- it is also what runs markdownlint over a changed
// document. `nightly.yml` never fires on a pull request, so gating it would save nothing.
// `test.yml` has two: the browser half (`e2e`) stayed on the runner host and the rest moved to a
// hosted runner, because ~6 of that job's 17 minutes needed no browser and were queuing for the one
// machine that carries `ui-test`. Both must stay gated, so this is a list per workflow.
const GATED: Record<string, string[]> = { "test.yml": ["test", "e2e"], "image.yml": ["image"] };

// The inventory half, and the UNGATED job that must run it. `Validate Repository Files` carries no
// documentation-only gate and no `needs:`, so a documentation-only change cannot switch it off.
const INVENTORY = "python3 -I -B scripts/ci_docs_only_inventory.py";
const UNGATED_WORKFLOW = "ci.yml";
const UNGATED_JOB = "validate";

// The exact prose paths the classifier allowlists, derived 2026-11-30: `git ls-files` finds exactly
// these three markdown files under `.github/`, each a GitHub template read by nothing in the
// repository. `.github/` itself stays heavy, so a fourth arrives heavy and undecided.
const LIGHT_DOCS = [
  ".github/ISSUE_TEMPLATE/bug_report.md",
  ".github/ISSUE_TEMPLATE/feature_request.md",
  ".github/pull_request_template.md",
] as const;

const GIT_ENV: NodeJS.ProcessEnv = (() => {
  const base: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(process.env)) if (!k.startsWith("GIT_")) base[k] = v;
  delete base.GITHUB_OUTPUT;
  return {
    ...base,
    GIT_AUTHOR_NAME: "t",
    GIT_AUTHOR_EMAIL: "t@example.com",
    GIT_COMMITTER_NAME: "t",
    GIT_COMMITTER_EMAIL: "t@example.com",
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_CONFIG_NOSYSTEM: "1",
  };
})();

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", args, { cwd, encoding: "utf8", env: GIT_ENV }).trim();
}

/** A throwaway repository with one commit, and the sha of it. */
function scratch(): { dir: string; base: string } {
  const dir = mkdtempSync(join(tmpdir(), "oaf-docs-only-"));
  git(dir, "init", "-q", "-b", "main");
  return { dir, base: commit(dir, { "package.json": "{}\n", "docs/a.md": "a\n" }) };
}

function commit(dir: string, files: Record<string, string>): string {
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), text);
    git(dir, "add", "--", name);
  }
  git(dir, "commit", "-q", "-m", "c");
  return git(dir, "rev-parse", "HEAD");
}

/**
 * The real script, run the way the workflow runs it. It always exits 0, so a throw here is a fault
 * rather than an answer.
 */
function run(dir: string, args: string[], output?: string): string[] {
  const env: NodeJS.ProcessEnv = { ...GIT_ENV };
  if (output) env.GITHUB_OUTPUT = output;
  else delete env.GITHUB_OUTPUT;
  const out = execFileSync("python3", ["-I", join(process.cwd(), SCRIPT), ...args], {
    cwd: dir,
    encoding: "utf8",
    env,
  });
  return out.replace(/\n$/, "").split("\n");
}

/** `light` or `heavy` per path, read from the script's own per-path report lines. */
function verdicts(paths: string[]): Record<string, string> {
  const { dir, base } = scratch();
  try {
    const files: Record<string, string> = {};
    for (const p of paths) files[p] = "x\n";
    const lines = run(dir, [base, commit(dir, files)]);
    const got: Record<string, string> = {};
    for (const line of lines) {
      const m = /^(light|heavy)\s+(\S+)\s+\(/.exec(line);
      if (m) got[m[2]] = m[1];
    }
    expect(Object.keys(got).sort()).toEqual([...paths].sort());
    return got;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function expectAll(paths: string[], want: "light" | "heavy"): void {
  const got = verdicts(paths);
  expect(Object.fromEntries(paths.map((p) => [p, got[p]]))).toEqual(
    Object.fromEntries(paths.map((p) => [p, want])),
  );
}

// --------------------------------------------------------------------------- the rules

test("plain documentation and the images under docs/ are light", () => {
  expectAll(
    [
      "README.md",
      "CONTRIBUTING.md",
      "SUPPORT.md",
      "docs/index.md",
      "docs/SPEC.md",
      "docs/i18n-es.md",
      "docs/visual-language/MARK.md",
      "docs/visual-language/oaf-mark.svg",
      "docs/gallery-dark.png",
      "notes/a/b/c.md",
    ],
    "light",
  );
});

test("markdown where it may be a fixture, a template or a shipped asset is heavy", () => {
  expectAll(
    [
      // under .github/ but NOT one of the three named templates: heavy, the safe direction
      ".github/ISSUE_TEMPLATE/something_new.md",
      ".github/workflows/README.md",
      "src/screens/m08/notes.md",
      "scripts/README.md",
      "e2e/notes.md",
      "eslint-rules/README.md",
      "measurements/canvas-large-graph.md",
      "openapi/README.md",
      "public/help.md",
    ],
    "heavy",
  );
});

test("the named prose templates are light", () => {
  // LIGHT_DOCS: exact paths under a heavy directory, because nothing reads them. Editing one is a
  // documentation-only change, and before the allowlist it paid the whole `test` job and an image
  // build. `.github/` stays in HEAVY_MD_DIRS, so this is three paths rather than a directory.
  const src = readFileSync(SCRIPT, "utf8");
  for (const path of LIGHT_DOCS) {
    expect(src, `${path} must be named in LIGHT_DOCS`).toContain(`    "${path}",`);
  }
  expectAll([...LIGHT_DOCS], "light");
});

test("every allowlisted path is a file that exists, and covers every .github markdown file", () => {
  // An allowlist entry for a path not in the tree is rot, and rot is what hides a mistake. The
  // duplicate `.github/PULL_REQUEST_TEMPLATE.md` deleted by #182 is deliberately NOT allowlisted
  // for exactly this reason: it is gone, so naming it would be an entry nobody could check.
  const tracked = git(process.cwd(), "ls-files", "--", ".github/*.md", ".github/**/*.md")
    .split("\n")
    .filter(Boolean)
    .sort();
  expect(tracked).toEqual([...LIGHT_DOCS].sort());
  for (const path of LIGHT_DOCS) {
    expect(readFileSync(path, "utf8").length, path).toBeGreaterThan(0);
  }
});

test("an allowlist entry is an exact path, never a directory", () => {
  // A prefix here would hand back the whole hole the allowlist closes.
  for (const path of LIGHT_DOCS) {
    expect(path.endsWith("/"), path).toBe(false);
    expect(path.endsWith(".md"), path).toBe(true);
  }
});

test("anything that is not a document is heavy wherever it sits, docs/ included", () => {
  expectAll(
    [
      ".github/workflows/test.yml",
      "package.json",
      "pnpm-lock.yaml",
      "Dockerfile",
      "nginx.conf",
      "vite.config.ts",
      "src/App.tsx",
      "src/ds/tokens.css",
      "scripts/ci_docs_only.py",
      // by extension: only .md anywhere, and .svg/.png under docs/, are light
      "docs/_config.yml",
      "docs/a.txt",
      "docs/a.yaml",
      "docs/a.json",
      "docs/a.ts",
      "docs/a.sh",
      "docs/Makefile",
      "docs/a.jpg",
      // a `.md` in the name but not at the end
      "docs.md.bak",
      "docsx/a.md.txt",
      // .svg and .png are light only under docs/
      "logo.svg",
      "public/a.png",
    ],
    "heavy",
  );
});

test("an unexpected spelling is a reason to run, not to skip", () => {
  // Compared case-sensitively, because git paths are. Kept in a scratch repository of their own:
  // a lower-case sibling beside them would collide on a case-insensitive disk (oaf-ui#177).
  expectAll(["README.MD", "docs/b.SVG", "docs/b.PNG"], "heavy");
});

test("a heavy markdown prefix is a directory, not a string prefix", () => {
  expectAll(["srcs-notes.md", "e2e-plan.md", "public-notes.md"], "light");
});

test("there is no heavy-docs exception list, and the derivation is recorded", () => {
  // Nothing in this repository reads a markdown file from the tree; the comment above HEAVY_DOCS
  // says how that was established. Asserted rather than left as prose, so filling the tuple is a
  // deliberate act that fails here until the derivation beside it is updated too.
  const src = readFileSync(SCRIPT, "utf8");
  expect(src).toContain("HEAVY_DOCS: tuple[str, ...] = ()");
  expect(src).toContain("How it was derived");
});

/** The real inventory script, run the way ci.yml runs it (`-I`, so no implicit sys.path). */
function inventory(dir: string): { status: number; out: string } {
  const r = spawnSync("python3", ["-I", join(process.cwd(), "scripts/ci_docs_only_inventory.py")], {
    cwd: dir,
    encoding: "utf8",
    env: GIT_ENV,
  });
  return { status: r.status ?? -1, out: (r.stdout ?? "") + (r.stderr ?? "") };
}

test("every tracked markdown file in this repository is classified on purpose", () => {
  // The real script against the real tree, not a restatement of its rule. The ungated job in
  // ci.yml runs this same script; see "the inventory runs in an ungated job" below for why this
  // assertion on its own is not enough.
  const { status, out } = inventory(process.cwd());
  expect(out).toMatch(/\d+ tracked markdown file\(s\) checked, 0 wrongly classified/);
  expect(status, out).toBe(0);
});

test("the classifier calls a new top-level markdown directory light", () => {
  // The hole the inventory exists to close, asserted rather than described. HEAVY_MD_DIRS is a
  // DENY list, so markdown in a directory nobody has named falls through to light.
  // `prompts/system.md` — a runtime asset, the shape oaf-api actually ships — is therefore
  // classified documentation-only, which skips the gated jobs. That is why the inventory cannot
  // live only in the gated unit suite.
  expect(verdicts(["prompts/system.md"])["prompts/system.md"]).toBe("light");
});

test("the inventory script passes on a tree whose markdown is placed properly", () => {
  const { dir } = scratch();
  commit(dir, { "README.md": "r\n", "docs/guide.md": "g\n" });
  const { status, out } = inventory(dir);
  expect(status, out).toBe(0);
  expect(out).toContain("0 wrongly classified");
  rmSync(dir, { recursive: true, force: true });
});

test("the inventory script fails and names a new top-level markdown file", () => {
  const { dir } = scratch();
  commit(dir, { "README.md": "r\n", "prompts/system.md": "s\n" });
  const { status, out } = inventory(dir);
  expect(status, out).toBe(1);
  expect(out).toContain("prompts/system.md");
  expect(out).toContain("add 'prompts/'");
  rmSync(dir, { recursive: true, force: true });
});

test("the inventory script fails on a broken reader rather than reporting nothing wrong", () => {
  // Opposite polarity to the classifier: not knowing must FAIL here, not pass. A tree with no
  // README.md means the reader is broken or pointed at the wrong place, and reporting "nothing
  // wrong" would be the silence this script exists to prevent.
  const { dir } = scratch();
  commit(dir, { "docs/guide.md": "g\n" });
  const { status, out } = inventory(dir);
  expect(status, out).toBe(1);
  expect(out).toContain("broken reader");
  rmSync(dir, { recursive: true, force: true });
});

// --------------------------------------------------------------------------- the script end to end

test("a documentation-only range is true and reaches GITHUB_OUTPUT", () => {
  const { dir, base } = scratch();
  const head = commit(dir, { "docs/a.md": "b\n", "README.md": "c\n" });
  const out = join(dir, "out");
  expect(run(dir, [base, head], out).at(-1)).toBe("docs_only=true");
  expect(readFileSync(out, "utf8")).toBe("docs_only=true\n");
  rmSync(dir, { recursive: true, force: true });
});

test("one source path makes the whole range heavy", () => {
  const { dir, base } = scratch();
  const head = commit(dir, { "docs/a.md": "b\n", "package.json": '{"x":1}\n' });
  expect(run(dir, [base, head]).at(-1)).toBe("docs_only=false");
  rmSync(dir, { recursive: true, force: true });
});

test("a rename out of a heavy path is false", () => {
  const { dir, base } = scratch();
  git(dir, "mv", "package.json", "docs/package.md");
  git(dir, "commit", "-q", "-m", "mv");
  expect(run(dir, [base, git(dir, "rev-parse", "HEAD")]).at(-1)).toBe("docs_only=false");
  rmSync(dir, { recursive: true, force: true });
});

test("the base is the merge base, not the base tip", () => {
  // main moves on with a heavy change after the branch is cut; the branch itself is docs only.
  const { dir, base } = scratch();
  expect(base).toBeTruthy();
  git(dir, "checkout", "-q", "-b", "topic");
  const head = commit(dir, { "docs/c.md": "c\n" });
  git(dir, "checkout", "-q", "main");
  const tip = commit(dir, { "package.json": '{"moved":1}\n' });
  expect(run(dir, [tip, head]).at(-1)).toBe("docs_only=true");
  rmSync(dir, { recursive: true, force: true });
});

test("every way of not knowing is false", () => {
  const { dir, base } = scratch();
  const head = commit(dir, { "docs/a.md": "b\n" });
  const out = join(dir, "out");
  const cases: string[][] = [
    [], // no arguments
    ["", ""], // a dispatch passes two empty ones
    ["0".repeat(40), head], // a new branch's push
    ["f".repeat(40), head], // a base git does not have
    [base, "not-a-sha"], // a malformed head
    [head, head], // an empty range
  ];
  for (const args of cases) {
    expect(run(dir, args, out).at(-1), JSON.stringify(args)).toBe("docs_only=false");
  }
  expect(readFileSync(out, "utf8")).toBe("docs_only=false\n".repeat(cases.length));
  rmSync(dir, { recursive: true, force: true });
});

// --------------------------------------------------------------------------- the wiring

function jobBlocks(text: string): Record<string, string[]> {
  const lines = text.split("\n");
  const start = lines.indexOf("jobs:");
  if (start < 0) throw new Error("no top-level `jobs:` in the workflow");
  const out: Record<string, string[]> = {};
  let current: string | null = null;
  for (const line of lines.slice(start + 1)) {
    if (line !== "" && !/^[ \t#]/.test(line)) break; // a top-level key ends the jobs mapping
    const found = /^ {2}([A-Za-z0-9_-]+):\s*$/.exec(line);
    if (found) {
      current = found[1];
      out[current] = [];
      continue;
    }
    if (current !== null) out[current].push(line);
  }
  return out;
}

/** A job's own four-space key, with any trailing comment left in place. */
function key4(block: string[], name: string): string | null {
  const prefix = `    ${name}:`;
  for (const line of block) if (line.startsWith(prefix)) return line.slice(prefix.length).trim();
  return null;
}

function gateProblems(file: string, text: string): string[] {
  const problems: string[] = [];
  const blocks = jobBlocks(text);
  const gated = GATED[file];
  for (const name of gated) if (!(name in blocks)) return [`${file}: no \`${name}\` job`];
  if (!("changes" in blocks)) return [`${file}: no \`changes\` job`];

  const changes = blocks["changes"];
  const body = changes.filter((l) => !l.trimStart().startsWith("#")).join("\n");
  if (key4(changes, "runs-on") !== "ubuntu-latest") {
    problems.push(`${file}: \`changes\` runs on the heavy host it is deciding for`);
  }
  if (!body.includes(FROM_BASE) || !body.includes(RUN_COPY)) {
    problems.push(`${file}: \`changes\` does not run the classifier from the base revision`);
  }
  if (OWN_COPY.some((shape) => body.includes(shape))) {
    problems.push(`${file}: \`changes\` runs the pull request's own copy of the classifier`);
  }
  if (!body.includes("docs_only: ${{ steps.decide.outputs.docs_only }}")) {
    problems.push(`${file}: \`changes\` does not output the decision`);
  }
  if (!body.includes("fetch-depth: 0")) {
    problems.push(`${file}: \`changes\` checkout is not full-depth, so the base may be unreachable`);
  }

  for (const name of gated) {
    const block = blocks[name];
    const needs = (key4(block, "needs") ?? "")
      .replace(/[[\],]/g, " ")
      .split(/\s+/)
      .filter(Boolean);
    if (!needs.includes("changes")) problems.push(`${file}: ${name} does not need \`changes\``);
    const cond = key4(block, "if") ?? "";
    if (!cond.startsWith(IF_PREFIX)) {
      problems.push(
        `${file}: ${name}: \`if:\` does not start with !cancelled(), so a failed \`changes\` ` +
          `skips a required check and a skipped required check counts as passing`,
      );
    }
    if (!cond.includes(GATE)) {
      problems.push(`${file}: ${name}: \`if:\` does not carry the documentation-only gate`);
    }
  }

  for (const [name, other] of Object.entries(blocks)) {
    if (gated.includes(name) || name === "changes") continue;
    if (other.join("\n").includes("needs.changes")) {
      problems.push(`${file}: light job ${name} reads the decision`);
    } else {
      problems.push(
        `${file}: job ${name} is in an expensive workflow and is neither \`changes\` nor the ` +
          `gated job; add it to GATED or say here why it is cheap`,
      );
    }
  }
  return problems;
}

function workflow(file: string): string {
  return readFileSync(join(WORKFLOWS, file), "utf8");
}

test("the parser sees the workflows", () => {
  // The positive control. Every assertion below is worthless if these files read as empty.
  expect(Object.keys(jobBlocks(workflow("test.yml"))).sort()).toEqual(["changes", "e2e", "test"]);
  expect(Object.keys(jobBlocks(workflow("image.yml"))).sort()).toEqual(["changes", "image"]);
  // The browser half is the only one on the runner host; the rest must stay hosted, or the split
  // has been undone and the queue is back.
  expect(key4(jobBlocks(workflow("test.yml"))["e2e"], "runs-on")).toBe("[self-hosted, ui-test]");
  expect(key4(jobBlocks(workflow("test.yml"))["test"], "runs-on")).toBe("ubuntu-latest");
});

test("both expensive workflows read the decision, and read it safely", () => {
  for (const file of Object.keys(GATED)) expect(gateProblems(file, workflow(file))).toEqual([]);
});

test("the workflows that fire on a pull request are the ones accounted for", () => {
  // A new pull-request workflow must be a decision, not an unnoticed addition. `nightly.yml` fires
  // on a schedule and a dispatch, so it cannot be gated and would save nothing. `cla-auto-sign.yml`
  // fires on an issue comment and on `pull_request_target`, and on `pull_request` only for a
  // seconds-long self-test when its own files change (OpenAgenticFramework#711): it is one of 13
  // identical copies across the organisation, and gating it would save nothing either.
  const onPullRequest = readdirSync(WORKFLOWS)
    .filter((f) => f.endsWith(".yml") || f.endsWith(".yaml"))
    .filter((f) => /^ {2}pull_request:/m.test(workflow(f)))
    .sort();
  expect(onPullRequest).toEqual(["ci.yml", "cla-auto-sign.yml", "image.yml", "test.yml"]);
});

function planted(file: string, old: string, replacement: string): string[] {
  const text = workflow(file);
  const next = text.replace(old, replacement);
  expect(next, `could not plant: ${old}`).not.toBe(text);
  return gateProblems(file, next);
}

test("it reports a gated job that dropped the gate", () => {
  // Both mutations report the one real fault. The condition carries a third clause -- the fork
  // guard, which keeps a fork's pull request off the self-hosted runner -- so deleting
  // ` && <gate>` leaves `${{ !cancelled() && (<fork guard>) }}`, which still starts with the
  // !cancelled() prefix. That prefix is genuinely intact, so one fault is the correct report;
  // when the gate was the only clause after it, deleting the gate broke both at once and this
  // asserted a count of two. Nothing is left unchecked: the prefix has its own mutation in the
  // next test. Asserting the message rather than a length is also stricter -- a count of two
  // passes for any two faults, including two this mutation was never meant to produce.
  expect(planted("test.yml", GATE, "(github.event_name != 'pull_request')")).toEqual([
    "test.yml: test: `if:` does not carry the documentation-only gate",
  ]);
  expect(planted("test.yml", " && " + GATE, "")).toEqual([
    "test.yml: test: `if:` does not carry the documentation-only gate",
  ]);
});

test("it reports a gated job that dropped !cancelled()", () => {
  expect(planted("image.yml", IF_PREFIX, "${{ ")).toEqual([
    "image.yml: image: `if:` does not start with !cancelled(), so a failed `changes` skips a " +
      "required check and a skipped required check counts as passing",
  ]);
});

test("it reports a gated job that does not need the decision", () => {
  expect(planted("test.yml", "    needs: changes\n", "")).toEqual([
    "test.yml: test does not need `changes`",
  ]);
});

test("it reports the classifier run from the pull request's own copy", () => {
  expect(
    planted(
      "test.yml",
      'python3 -I "$cls" "$BASE" "$HEAD"',
      'python3 -I scripts/ci_docs_only.py "$BASE" "$HEAD"',
    ),
  ).toEqual([
    "test.yml: `changes` does not run the classifier from the base revision",
    "test.yml: `changes` runs the pull request's own copy of the classifier",
  ]);
});

test("it reports a light job that reads the decision", () => {
  const extra =
    "\n  notes:\n" +
    "    needs: changes\n" +
    "    runs-on: ubuntu-latest\n" +
    "    steps:\n" +
    "      - run: echo ${{ needs.changes.outputs.docs_only }}\n";
  expect(gateProblems("test.yml", workflow("test.yml") + extra)).toEqual([
    "test.yml: light job notes reads the decision",
  ]);
});

test("it reports a new job in an expensive workflow that nobody decided about", () => {
  const extra = "\n  soak:\n    runs-on: [self-hosted, heavy]\n    steps:\n      - run: echo hi\n";
  expect(gateProblems("test.yml", workflow("test.yml") + extra)).toEqual([
    "test.yml: job soak is in an expensive workflow and is neither `changes` nor the gated job; " +
      "add it to GATED or say here why it is cheap",
  ]);
});

test("it reports the decision job removed, and a changes job put on the heavy host", () => {
  expect(planted("test.yml", "\n  changes:\n", "\n  decide-later:\n")).toEqual([
    "test.yml: no `changes` job",
  ]);
  expect(
    planted("test.yml", "  changes:\n    name: Documentation-only change\n", (
      "  changes:\n    name: Documentation-only change\n    runs-on: [self-hosted, heavy]\n"
    )),
  ).toContain("test.yml: `changes` runs on the heavy host it is deciding for");
});

// ------------------------------------------- the inventory runs where the gate cannot reach it

/**
 * What is wrong with WHERE the inventory runs; empty when nothing is.
 *
 * The review finding this answers: the inventory assertion used to live only in the unit suite,
 * which runs inside the gated `test` job. A pull request adding `prompts/system.md` classifies
 * light, `test` and `image` skip, and the assertion that would have caught it never runs — the
 * guard disabled by exactly the condition it exists to detect.
 */
function inventoryProblems(ciText: string, gatedTexts: Record<string, string>): string[] {
  const problems: string[] = [];
  const blocks = jobBlocks(ciText);
  if (!(UNGATED_JOB in blocks)) return [`${UNGATED_WORKFLOW}: no \`${UNGATED_JOB}\` job`];
  const block = blocks[UNGATED_JOB].join("\n");
  if (!block.includes(INVENTORY)) {
    problems.push(
      `${UNGATED_WORKFLOW}: ${UNGATED_JOB} does not run the markdown inventory, so nothing checks ` +
        `it where a documentation-only change cannot switch it off`,
    );
  }
  if (/^ {4}(if|needs):/m.test(block)) {
    problems.push(
      `${UNGATED_WORKFLOW}: ${UNGATED_JOB} has a job-level \`if:\` or \`needs:\`, so the inventory ` +
        `it runs can be skipped`,
    );
  }
  // The two ways a workflow can READ a decision. Not a search for "docs_only": that string is a
  // substring of `ci_docs_only.py`, so it would match this job's own command and the comment above
  // it — a check that fires on its own subject, which is how a guard gets deleted.
  if (ciText.includes("needs.changes") || ciText.includes("steps.decide")) {
    problems.push(
      `${UNGATED_WORKFLOW} reads the documentation-only decision, so it is no longer ungated`,
    );
  }
  for (const [file, text] of Object.entries(gatedTexts)) {
    if (text.includes(INVENTORY)) {
      problems.push(
        `${file} runs the inventory, where a documentation-only change skips it; it belongs in an ` +
          `ungated job`,
      );
    }
  }
  return problems;
}

function gatedTexts(): Record<string, string> {
  return Object.fromEntries(Object.keys(GATED).map((f) => [f, workflow(f)]));
}

test("the parser sees the ungated workflow", () => {
  // The positive control for the assertions below.
  const blocks = jobBlocks(workflow(UNGATED_WORKFLOW));
  expect(Object.keys(blocks)).toEqual([UNGATED_JOB]);
  expect(blocks[UNGATED_JOB].join("\n")).toContain("markdownlint");
});

test("the inventory runs in an ungated job", () => {
  expect(inventoryProblems(workflow(UNGATED_WORKFLOW), gatedTexts())).toEqual([]);
});

test("it reports the inventory step removed", () => {
  const planted = workflow(UNGATED_WORKFLOW).replace(`run: ${INVENTORY}`, "run: true");
  expect(planted).not.toBe(workflow(UNGATED_WORKFLOW));
  expect(inventoryProblems(planted, gatedTexts())).toEqual([
    "ci.yml: validate does not run the markdown inventory, so nothing checks it where a " +
      "documentation-only change cannot switch it off",
  ]);
});

test("it reports the inventory moved into a gated workflow", () => {
  // The exact regression: back inside the work a documentation-only change skips.
  const texts = gatedTexts();
  texts["test.yml"] = texts["test.yml"].replace("run: pnpm test", `run: ${INVENTORY}`);
  expect(texts["test.yml"]).not.toBe(workflow("test.yml"));
  expect(inventoryProblems(workflow(UNGATED_WORKFLOW), texts)).toEqual([
    "test.yml runs the inventory, where a documentation-only change skips it; it belongs in an " +
      "ungated job",
  ]);
});

test("it reports the ungated job given something that can skip it", () => {
  for (const [key, value] of [
    ["if", "${{ false }}"],
    ["needs", "[something]"],
  ]) {
    const planted = workflow(UNGATED_WORKFLOW).replace(
      "  validate:\n",
      `  validate:\n    ${key}: ${value}\n`,
    );
    expect(planted).not.toBe(workflow(UNGATED_WORKFLOW));
    expect(inventoryProblems(planted, gatedTexts()), key).toEqual([
      "ci.yml: validate has a job-level `if:` or `needs:`, so the inventory it runs can be skipped",
    ]);
  }
});

// --------------------------------------- a new .github/ markdown file must be a decision

test("a new .github markdown file is heavy, and the inventory reports it as undecided", () => {
  // The direction to be wrong in: heavy by default, and loudly unclassified. `.github/` markdown is
  // classified by exact path, so a file in neither list is one nobody has read. It costs a run,
  // which is safe, and the inventory says so rather than letting it sit.
  const { dir } = scratch();
  commit(dir, {
    "README.md": "r\n",
    ".github/pull_request_template.md": "p\n",
    ".github/ISSUE_TEMPLATE/bug_report.md": "b\n",
    ".github/ISSUE_TEMPLATE/feature_request.md": "f\n",
    ".github/ISSUE_TEMPLATE/something_new.md": "n\n",
  });
  const { status, out } = inventory(dir);
  expect(status, out).toBe(1);
  expect(out).toContain("something_new.md");
  expect(out).toContain("in neither list");
  expect(out).toContain("1 undecided");
  rmSync(dir, { recursive: true, force: true });
});

test("the inventory passes on a tree whose .github markdown is all named", () => {
  const { dir } = scratch();
  commit(dir, {
    "README.md": "r\n",
    ".github/pull_request_template.md": "p\n",
    ".github/ISSUE_TEMPLATE/bug_report.md": "b\n",
    ".github/ISSUE_TEMPLATE/feature_request.md": "f\n",
  });
  const { status, out } = inventory(dir);
  expect(status, out).toBe(0);
  expect(out).toContain("0 undecided");
  rmSync(dir, { recursive: true, force: true });
});

test("editing an allowlisted template is a documentation-only change", () => {
  // The saving this allowlist buys, end to end through the real classifier.
  const { dir } = scratch();
  const base = commit(dir, { ".github/pull_request_template.md": "## What this changes\n" });
  const head = commit(dir, { ".github/pull_request_template.md": "## What this changes\n\nmore\n" });
  expect(run(dir, [base, head]).at(-1)).toBe("docs_only=true");
  rmSync(dir, { recursive: true, force: true });
});

test("a .github markdown file that is not allowlisted keeps the jobs running", () => {
  const { dir } = scratch();
  const base = commit(dir, { "README.md": "r\n" });
  const head = commit(dir, { ".github/ISSUE_TEMPLATE/something_new.md": "n\n" });
  expect(run(dir, [base, head]).at(-1)).toBe("docs_only=false");
  rmSync(dir, { recursive: true, force: true });
});
