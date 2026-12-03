// What the developer tools do with a table's rows: show them, pick them by
// id or by search, turn typed-in values into the column's own, and find
// what deleting some would take with it.
import { and, eq, inArray, like, or, sql, type SQL } from "drizzle-orm";
import type { MySqlColumn } from "drizzle-orm/mysql-core";
import type { Database } from "@pkg/db";
import { notFound, validationError } from "../errors";
import { escapeLike } from "../helper/escape-like";
import {
  columnOf,
  devTable,
  devTables,
  type ColumnInfo,
  type DevTable,
} from "./developer-tables";

type Row = Record<string, unknown>;

// A table by its name, or a clear error.
export const tableOrThrow = (name: string) => {
  const table = devTable(name);
  if (!table) throw notFound("Table", name);
  return table;
};

// A row as the browser shows it: by column name, dates as ISO, values from
// secret columns left out.
export const toPlainRow = (table: DevTable, row: Row): Row => {
  const plain: Row = {};
  for (const [key, column] of Object.entries(table.columns)) {
    const value = row[key];
    plain[column.name] = value instanceof Date ? value.toISOString() : value;
  }
  return plain;
};

// Which rows a call means: those ticked, or every row matching the search
// and column filter.
export interface RowSelection {
  ids?: number[];
  search?: string;
  filter?: { column: string; value: string | null };
}

const SEARCHABLE = new Set<ColumnInfo["kind"]>(["string", "text", "enum"]);

export const selectionWhere = (
  table: DevTable,
  { ids, search, filter }: RowSelection,
): SQL | undefined => {
  if (ids) {
    return ids.length > 0 ? inArray(table.id, ids) : sql`false`;
  }
  const conditions: (SQL | undefined)[] = [];
  const term = search?.trim();
  if (term) {
    const pattern = `%${escapeLike(term)}%`;
    const matches = table.info
      .filter((info) => SEARCHABLE.has(info.kind))
      .map((info) => like(columnOf(table, info.name)!, pattern));
    if (/^\d+$/.test(term)) matches.push(eq(table.id, Number(term)));
    conditions.push(matches.length > 0 ? or(...matches) : sql`false`);
  }
  if (filter) {
    const column = columnOf(table, filter.column);
    if (!column) {
      throw validationError(`No column "${filter.column}" on ${table.name}`);
    }
    conditions.push(
      filter.value === null
        ? sql`${column} is null`
        : eq(column, toColumnValue(table, filter.column, filter.value)),
    );
  }
  return and(...conditions);
};

const parseDate = (text: string, field: string) => {
  const date = new Date(text);
  if (Number.isNaN(date.getTime())) {
    throw validationError(`"${text}" isn't a date`, [
      { field, message: "Enter a date such as 2026-12-03 or 2026-12-03T10:30" },
    ]);
  }
  return date;
};

// A typed-in value as the column stores it: numbers as numbers, yes and no
// as true and false, dates as dates, JSON parsed, and empty as null where the
// column allows it.
export const toColumnValue = (
  table: DevTable,
  name: string,
  value: unknown,
): unknown => {
  const info = table.info.find((column) => column.name === name);
  const column = columnOf(table, name);
  if (!info || !column) {
    throw validationError(`No column "${name}" on ${table.name}`);
  }
  if (value === null || value === undefined || value === "") {
    if (!info.nullable) {
      throw validationError(`${name} can't be empty`, [
        { field: name, message: "This column needs a value" },
      ]);
    }
    return null;
  }
  const text = typeof value === "string" ? value.trim() : value;
  switch (info.kind) {
    case "number": {
      const number = Number(text);
      if (!Number.isFinite(number)) {
        throw validationError(`"${String(text)}" isn't a number`, [
          { field: name, message: "Enter a number" },
        ]);
      }
      return number;
    }
    case "boolean": {
      if (typeof text === "boolean") return text;
      const word = String(text).toLowerCase();
      if (["true", "1", "yes"].includes(word)) return true;
      if (["false", "0", "no"].includes(word)) return false;
      throw validationError(`"${String(text)}" isn't yes or no`, [
        { field: name, message: "Enter true or false" },
      ]);
    }
    case "date": {
      // Columns kept as text, such as a date without a time, take the text.
      if (column.dataType === "string") {
        parseDate(String(text), name);
        return String(text);
      }
      return parseDate(String(text), name);
    }
    case "json": {
      if (typeof text !== "string") return text;
      try {
        return JSON.parse(text);
      } catch {
        throw validationError(`${name} isn't valid JSON`, [
          { field: name, message: "Enter valid JSON" },
        ]);
      }
    }
    case "enum": {
      if (!info.enumValues?.includes(String(text))) {
        throw validationError(`"${String(text)}" isn't allowed for ${name}`, [
          {
            field: name,
            message: `Use one of: ${info.enumValues?.join(", ")}`,
          },
        ]);
      }
      return String(text);
    }
    default:
      return String(text);
  }
};

// The changes a call makes, as the columns' own values, keyed by each
// column's property so Drizzle can set them.
export const toColumnChanges = (
  table: DevTable,
  changes: Record<string, unknown>,
) => {
  const set: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(changes)) {
    const info = table.info.find((column) => column.name === name);
    if (!info?.editable) {
      throw validationError(`${name} can't be changed here`);
    }
    const key = Object.entries(table.columns).find(
      ([, column]) => column.name === name,
    )![0];
    set[key] = toColumnValue(table, name, value);
  }
  if (Object.keys(set).length === 0) {
    throw validationError("Choose at least one column to change");
  }
  return set;
};

// How far a delete is followed through the tables linked to it, and the
// most ids looked at in each.
const MAX_DEPTH = 6;
const MAX_IDS = 20_000;

export interface DeleteImpact {
  table: string;
  label: string;
  count: number;
  // Deleted along with the rows, or kept with their link emptied.
  effect: "deleted" | "unlinked" | "blocks";
}

// What deleting `ids` from `table` does elsewhere: rows deleted with them,
// down every link that deletes, rows whose link is emptied, and rows that
// would stop the delete.
export const deleteImpact = async (
  db: Database,
  table: DevTable,
  ids: number[],
) => {
  const totals = new Map<string, DeleteImpact>();
  const add = (name: string, effect: DeleteImpact["effect"], count: number) => {
    if (count === 0) return;
    const key = `${name}:${effect}`;
    const entry = totals.get(key);
    if (entry) entry.count += count;
    else {
      totals.set(key, {
        table: name,
        label: devTables().get(name)?.label ?? name,
        count,
        effect,
      });
    }
  };

  let truncated = false;
  const visit = async (
    current: DevTable,
    currentIds: number[],
    depth: number,
  ) => {
    if (currentIds.length === 0 || depth > MAX_DEPTH) return;
    for (const dependent of current.dependents) {
      const child = devTables().get(dependent.table);
      if (!child) continue;
      const link = columnOf(child, dependent.column) as MySqlColumn;
      if (dependent.onDelete === "cascade") {
        const rows = await db
          .select({ id: child.id })
          .from(child.table)
          .where(inArray(link, currentIds))
          .limit(MAX_IDS);
        if (rows.length === MAX_IDS) truncated = true;
        add(child.name, "deleted", rows.length);
        await visit(
          child,
          rows.map((row) => row.id as number),
          depth + 1,
        );
      } else {
        const [row] = await db
          .select({ count: sql<number>`count(*)` })
          .from(child.table)
          .where(inArray(link, currentIds));
        add(
          child.name,
          dependent.onDelete === "set null" ? "unlinked" : "blocks",
          Number(row?.count ?? 0),
        );
      }
    }
  };
  await visit(table, ids.slice(0, MAX_IDS), 1);

  return { impact: [...totals.values()], truncated };
};
