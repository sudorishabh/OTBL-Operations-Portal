// Loading rows into a table from a file: each row's values turned into the
// columns' own, checked, then added or matched to rows already there by id.
import { eq } from "drizzle-orm";
import type { Database } from "@pkg/db";
import { isAppError } from "../errors";
import { toColumnValue } from "./developer-data";
import type { DevTable } from "./developer-tables";

type Row = Record<string, unknown>;

export type ImportMode = "insert" | "upsert";

export interface ImportOptions {
  mode: ImportMode;
  // Keep the ids the file gives, as when restoring a backup. Rows matched
  // by id always use theirs.
  keepIds: boolean;
  // The file's row number of the first row sent, for messages.
  firstRow: number;
}

export interface ImportError {
  row: number;
  message: string;
}

// A database error as one short line.
const messageOf = (error: unknown) => {
  if (isAppError(error)) {
    return error.validationErrors?.[0]?.message
      ? `${error.validationErrors[0].field}: ${error.validationErrors[0].message}`
      : error.devMessage;
  }
  const cause = (error as { cause?: { sqlMessage?: string } })?.cause;
  const sql =
    (error as { sqlMessage?: string })?.sqlMessage ?? cause?.sqlMessage;
  if (sql) return sql;
  return error instanceof Error ? error.message.split("\n")[0]! : String(error);
};

// A file's row as values Drizzle can write: only the table's columns, each
// turned into its own kind, and an empty cell as no value at all so the
// column's default applies.
const toValues = (
  table: DevTable,
  raw: Row,
  { withId }: { withId: boolean },
) => {
  const values: Row = {};
  for (const [key, column] of Object.entries(table.columns)) {
    if (!(column.name in raw)) continue;
    if (column.name === "id" && !withId) continue;
    const value = raw[column.name];
    const isEmpty = value === undefined || value === null || value === "";
    if (isEmpty && (column.hasDefault || column.name === "id")) continue;
    values[key] = toColumnValue(table, column.name, value);
  }
  return values;
};

// What a new row is missing: required columns the file leaves out and the
// database can't fill in.
const missingRequired = (table: DevTable, values: Row) =>
  Object.entries(table.columns)
    .filter(
      ([key, column]) =>
        column.notNull &&
        !column.hasDefault &&
        column.name !== "id" &&
        values[key] === undefined,
    )
    .map(([, column]) => column.name);

// Adds or matches each row, one at a time so a bad row is named and the rest
// still checked. Nothing is kept unless every row goes in; a check run is
// always undone.
export const importRows = async (
  db: Database,
  table: DevTable,
  rows: Row[],
  options: ImportOptions & { dryRun: boolean },
) => {
  const errors: ImportError[] = [];
  let inserted = 0;
  let updated = 0;
  const rollback = new Error("rollback");
  try {
    await db.transaction(async (tx) => {
      for (const [index, raw] of rows.entries()) {
        const rowNumber = options.firstRow + index;
        try {
          const rawId = raw.id;
          const id =
            rawId === undefined || rawId === null || rawId === ""
              ? null
              : Number(rawId);
          if (id !== null && (!Number.isInteger(id) || id <= 0)) {
            throw new Error(`id "${String(rawId)}" isn't a whole number`);
          }

          const existing =
            options.mode === "upsert" && id !== null
              ? await tx
                  .select({ id: table.id })
                  .from(table.table)
                  .where(eq(table.id, id))
                  .limit(1)
              : [];

          if (existing.length > 0) {
            const values = toValues(table, raw, { withId: false });
            if (Object.keys(values).length > 0) {
              await tx.update(table.table).set(values).where(eq(table.id, id!));
            }
            updated += 1;
            continue;
          }

          const values = toValues(table, raw, {
            withId: options.keepIds || options.mode === "upsert",
          });
          const missing = missingRequired(table, values);
          if (missing.length > 0) {
            throw new Error(`needs ${missing.join(", ")}`);
          }
          // MySQL moves the numbering past any id given.
          await tx.insert(table.table).values(values);
          inserted += 1;
        } catch (error) {
          errors.push({ row: rowNumber, message: messageOf(error) });
          if (errors.length >= 100) break;
        }
      }
      if (options.dryRun || errors.length > 0) throw rollback;
    });
  } catch (error) {
    if (error !== rollback) throw error;
  }

  return {
    inserted,
    updated,
    errors,
    saved: !options.dryRun && errors.length === 0,
  };
};

// Columns a file gives that the table doesn't have, and so are left out.
export const unknownColumns = (table: DevTable, rows: Row[]) => {
  const known = new Set(table.info.map((column) => column.name));
  const unknown = new Set<string>();
  for (const row of rows.slice(0, 50)) {
    for (const key of Object.keys(row)) if (!known.has(key)) unknown.add(key);
  }
  return [...unknown];
};
