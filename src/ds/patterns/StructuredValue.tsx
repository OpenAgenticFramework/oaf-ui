// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **StructuredValue**: a JSON value as a person reads it (OpenAgenticFramework#601): an object as
 * named fields, a list of objects as a table, a list of plain values as a list, and the raw JSON one
 * click away. An agent with an output schema answers with such a value under `data`.
 *
 * Everything is rendered as text, never as markup: the value is the agent's, which is to say the
 * model's, and nothing in it is trusted. A table's columns are every key its rows carry, in the order
 * they first appear, capped at `MAX_COLUMNS`; past `MAX_DEPTH` a value is shown as compact JSON.
 */
import { useT } from "../../i18n";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../components/table";
import { Disclosure } from "./Disclosure";

export const MAX_COLUMNS = 12;
export const MAX_DEPTH = 3;

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

function isRecord(value: unknown): value is Record<string, Json> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function Scalar({ value }: { value: Json }) {
  const t = useT();
  if (value === null) return <span className="text-fg-muted">{t("ds.structured.none")}</span>;
  if (typeof value === "boolean") return <>{t(value ? "ds.structured.yes" : "ds.structured.no")}</>;
  if (typeof value === "object") return <code className="font-mono text-xs break-all">{JSON.stringify(value)}</code>;
  return <span className="whitespace-pre-wrap">{String(value)}</span>;
}

function Value({ value, depth, label }: { value: Json; depth: number; label: string }) {
  const t = useT();
  if (depth > MAX_DEPTH || value === null || typeof value !== "object") return <Scalar value={value} />;
  if (Array.isArray(value)) {
    if (value.length === 0) return <span className="text-fg-muted">{t("ds.structured.none")}</span>;
    if (value.every(isRecord)) {
      const columns: string[] = [];
      for (const row of value) for (const key of Object.keys(row)) if (!columns.includes(key) && columns.length < MAX_COLUMNS) columns.push(key);
      return (
        <Table aria-label={label}>
          <TableHeader>
            <TableRow>
              {columns.map((c) => (
                <TableHead key={c}>{c}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {value.map((row, i) => (
              <TableRow key={i}>
                {columns.map((c) => (
                  <TableCell key={c}>{c in row ? <Scalar value={row[c]} /> : null}</TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      );
    }
    return (
      <ul aria-label={label} className="list-disc pl-5">
        {value.map((item, i) => (
          <li key={i}>
            <Value value={item} depth={depth + 1} label={label} />
          </li>
        ))}
      </ul>
    );
  }
  return (
    <dl aria-label={label} className="grid gap-x-4 gap-y-2 sm:grid-cols-[minmax(8rem,auto)_1fr]">
      {Object.entries(value).map(([key, item]) => (
        <div key={key} className="contents">
          <dt className="font-medium text-fg-muted">{key}</dt>
          <dd className="min-w-0 text-fg">
            <Value value={item} depth={depth + 1} label={key} />
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function StructuredValue({ value, label }: { value: unknown; label: string }) {
  const t = useT();
  return (
    <div data-testid="structured-value" className="grid gap-3 text-sm">
      <Value value={value as Json} depth={1} label={label} />
      {/* The raw value is technical detail: folded, open by default at the technical level. */}
      <Disclosure bare technical summary={t("ds.structured.json")}>
        <pre tabIndex={0} aria-label={t("ds.structured.json")} className="m-0 overflow-x-auto rounded-md border border-border bg-inset px-inset-md py-inset-sm font-mono text-caption">
          {JSON.stringify(value, null, 2)}
        </pre>
      </Disclosure>
    </div>
  );
}
