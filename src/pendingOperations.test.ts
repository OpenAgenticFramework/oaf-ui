// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * No screen a person can reach calls an operation the API does not publish
 * (OpenAgenticFramework#665). `openapi/pending.json` lets a screen be written before its operation
 * is published; such an operation compiles and works against `FakeApi`, so nothing else notices when
 * the screen is routed and the operation is still missing.
 *
 * Reachable means imported, statically or lazily, from `src/main.tsx`: the routes and the navigation
 * hang off it, and an unrouted screen does not. A path counts wherever it is written, as a client
 * call or as a value that could be passed to one.
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, normalize } from "node:path";
import ts from "typescript";
import { expect, test } from "vitest";

/** `"METHOD /v1/path"` → why a reachable screen may call it although the API does not publish it. */
const ALLOWED: Record<string, string> = {
  // OpenAgenticFramework#671 slice 1c (oaf-api#710). Offered only when a connection's view says
  // `may_assign`, which only an API carrying these two answers true: against the pinned one every
  // connection is unrestricted, the page says so, and neither is reachable. Both go when the pin
  // moves to oaf-api#710's merge.
  "PUT /v1/connections/{connection_id}/assignments/{target_kind}/{target_id}": "oaf-api#710: offered only on may_assign, which the pinned API never answers",
  "DELETE /v1/connections/{connection_id}/assignments/{target_kind}/{target_id}": "oaf-api#710: offered only on may_assign, which the pinned API never answers",
};

const VERBS = ["GET", "PUT", "POST", "PATCH", "DELETE"];

type Document = { paths: Record<string, Record<string, unknown>> };

function operations(doc: Document): Set<string> {
  return new Set(Object.entries(doc.paths).flatMap(([path, item]) => VERBS.filter((v) => v.toLowerCase() in item).map((v) => `${v} ${path}`)));
}

function parse(file: string, source: string): ts.SourceFile {
  return ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
}

/** The modules `source` loads, a lazy `import()` included; a type-only import loads nothing. */
function importsOf(source: ts.SourceFile): string[] {
  const out: string[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node) && !node.importClause?.isTypeOnly && ts.isStringLiteral(node.moduleSpecifier)) out.push(node.moduleSpecifier.text);
    if (ts.isExportDeclaration(node) && !node.isTypeOnly && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) out.push(node.moduleSpecifier.text);
    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword && ts.isStringLiteralLike(node.arguments[0])) out.push(node.arguments[0].text);
    else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) throw new Error(`${source.fileName} has an import() whose module cannot be read: ${node.getText(source)}`);
    ts.forEachChild(node, visit);
  };
  visit(source);
  return out;
}

/** Whether `arg` is a path written whole: a literal, a choice between them, or a `const` that is one. */
function whole(arg: ts.Expression, source: ts.SourceFile): boolean {
  if (ts.isStringLiteralLike(arg)) return true;
  if (ts.isConditionalExpression(arg)) return whole(arg.whenTrue, source) && whole(arg.whenFalse, source);
  if (!ts.isIdentifier(arg)) return false;
  const values: (ts.Expression | undefined)[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isParameter(node) && node.name.getText(source) === arg.text) values.push(undefined);
    if (ts.isVariableDeclaration(node) && node.name.getText(source) === arg.text) values.push(ts.getCombinedNodeFlags(node) & ts.NodeFlags.Const ? node.initializer : undefined);
    ts.forEachChild(node, visit);
  };
  visit(source);
  // Every declaration of the name in the file, whichever is in scope: an unreadable one counts.
  return values.length > 0 && values.every((value) => value !== undefined && whole(value, source));
}

/**
 * The calls written in `source`: `METHOD path` for a client call that names its path, `* path` for
 * any other value that is a path (one kept in a variable first), whose method is not known, and
 * `unread text` for a client call whose path is not whole literals (`whole`).
 */
function callsIn(source: ts.SourceFile): Set<string> {
  const out = new Set<string>();
  const visit = (node: ts.Node): void => {
    if (ts.isStringLiteralLike(node) && node.text.startsWith("/v1/") && !ts.isLiteralTypeNode(node.parent)) {
      const call = node.parent;
      const verb = ts.isCallExpression(call) && call.arguments[0] === node && ts.isPropertyAccessExpression(call.expression) ? call.expression.name.text : "";
      out.add(`${VERBS.includes(verb) ? verb : "*"} ${node.text}`);
    }
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && VERBS.includes(node.expression.name.text) && !(node.arguments[0] && whole(node.arguments[0], source)))
      out.add(`unread ${node.arguments[0]?.getText(source) ?? ""}`);
    ts.forEachChild(node, visit);
  };
  visit(source);
  return out;
}

const dependencies = Object.keys((JSON.parse(readFileSync("package.json", "utf8")) as { dependencies: Record<string, string> }).dependencies);

/** Whether `specifier` is an installed package's, so no module of ours is behind it. */
function isPackage(specifier: string): boolean {
  return dependencies.some((name) => specifier === name || specifier.startsWith(`${name}/`));
}

function resolve(from: string, specifier: string): string | null {
  if (!specifier.startsWith(".")) return null;
  const base = normalize(join(dirname(from), specifier));
  return [`${base}.ts`, `${base}.tsx`, join(base, "index.ts"), join(base, "index.tsx")].find(existsSync) ?? null;
}

/** Every module reachable from `entry`, with the calls written in it. */
function reachable(entry: string): Map<string, Set<string>> {
  const found = new Map<string, Set<string>>();
  const queue = [entry];
  for (let file = queue.pop(); file; file = queue.pop()) {
    if (found.has(file)) continue;
    const source = parse(file, readFileSync(file, "utf8"));
    found.set(file, callsIn(source));
    for (const specifier of importsOf(source)) {
      const next = resolve(file, specifier);
      if (next) queue.push(next);
      // A module that cannot be followed would hide everything behind it.
      else if (!isPackage(specifier) && !/\.(css|json)$/.test(specifier)) throw new Error(`${file} imports ${specifier}, which was not found`);
    }
  }
  return found;
}

/** `file: METHOD path` for each call to one of `missing`. */
function offending(modules: Map<string, Set<string>>, missing: Set<string>): string[] {
  return [...modules].flatMap(([file, calls]) =>
    [...missing].filter((op) => calls.has(op) || calls.has(op.replace(/^\w+/, "*"))).map((op) => `${file}: ${op}`),
  );
}

const document = (name: string) => JSON.parse(readFileSync(`openapi/${name}`, "utf8")) as Document;
const published = operations(document("v1.json"));
const missing = new Set([...operations(document("pending.json"))].filter((op) => !published.has(op)));

test("the reader sees a call in each way one is written, and no type", () => {
  const source = parse(
    "x.tsx",
    `import type { A } from "./a"; import { b } from "./b"; export { c } from "./c"; const d = () => import("./d");
     type P = paths["/v1/type"];
     client.GET("/v1/get", {}); client.POST(\`/v1/post\`); const path = on ? "/v1/kept" : "/v1/other"; client.PUT(path);`,
  );
  expect(importsOf(source)).toEqual(["./b", "./c", "./d"]);
  expect([...callsIn(source)]).toEqual(["GET /v1/get", "POST /v1/post", "* /v1/kept", "* /v1/other"]);
  const modules = new Map([["x.tsx", callsIn(source)]]);
  expect(offending(modules, new Set(["GET /v1/get", "PUT /v1/get", "DELETE /v1/kept", "GET /v1/type"]))).toEqual(["x.tsx: GET /v1/get", "x.tsx: DELETE /v1/kept"]);
});

test("an import that is neither ours nor an installed package's is not passed over", () => {
  expect(["react", "react/jsx-runtime", "@tanstack/react-query"].every(isPackage)).toBe(true);
  expect(["@/screens/m09/FormAnswer", "src/App", "reactish", "./react"].some(isPackage)).toBe(false);
});

test("the walk reaches the eager and the lazy screens, and nothing that is only for development", () => {
  const modules = reachable("src/main.tsx");
  expect(modules.get("src/screens/m09/PendingActions.tsx")).toContain("GET /v1/pending-actions");
  expect(modules.get("src/screens/operator/Telemetry.tsx")).toContain("GET /v1/operator/telemetry");
  expect(modules.get("src/screens/m08/WorkflowEditor.tsx")).toBeDefined();
  expect([...modules.keys()].filter((f) => /\.test\.|\/dev\/|\/fake/.test(f))).toEqual([]);
  // Most of what is called is published: a reader that found nothing would pass the next test.
  const called = [...modules.values()].flatMap((calls) => [...calls]).filter((c) => published.has(c));
  expect(new Set(called).size).toBeGreaterThan(100);
});

test("every reachable client call names its path whole, so the next test can read it", () => {
  const unread = (text: string) => [...callsIn(parse("x.ts", text))].filter((c) => c.startsWith("unread"));
  expect(unread('client.GET("/v" + "1/x")')).toEqual(['unread "/v" + "1/x"']);
  expect(unread("client.GET(`/v1/x/${id}`)")).toEqual(["unread `/v1/x/${id}`"]);
  expect(unread('const p = "/v" + "1/x"; client.PUT(p)')).toEqual(["unread p"]);
  expect(unread('let p = "/v1/x"; client.PUT(p)')).toEqual(["unread p"]);
  expect(unread("function f(p: Path) { client.PUT(p); }")).toEqual(["unread p"]);
  expect(unread('client.GET("/v1/x"); client.PUT(on ? "/v1/x" : "/v1/y"); const p = on ? "/v1/x" : "/v1/y"; client.POST(p);')).toEqual([]);
  expect(() => importsOf(parse("x.ts", "import(`./screens/${name}.tsx`)"))).toThrow("cannot be read");
  expect([...reachable("src/main.tsx")].flatMap(([file, calls]) => [...calls].filter((c) => c.startsWith("unread")).map((c) => `${file}: ${c}`))).toEqual([]);
});

test("no reachable screen calls an operation that is only in pending.json", () => {
  const found = offending(reachable("src/main.tsx"), missing);
  expect(found.filter((line) => !(line.replace(/^.*?: /, "") in ALLOWED))).toEqual([]);
  // An entry goes the day its operation is published, or its screen stops calling it.
  expect(Object.keys(ALLOWED).filter((op) => !found.some((line) => line.endsWith(`: ${op}`)))).toEqual([]);
});
