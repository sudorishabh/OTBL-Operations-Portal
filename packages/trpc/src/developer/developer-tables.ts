// The tables the developer tools work on, read from the schema itself so a
// new table or column shows up without being listed here. Each comes with
// its columns, what kind of value each holds, and how tables link, so the
// tools can edit values safely and say what a delete takes with it.
import { getTableColumns, is } from "drizzle-orm";
import {
  MySqlTable,
  getTableConfig,
  type MySqlColumn,
} from "drizzle-orm/mysql-core";
import { schema } from "@pkg/db";

// Better Auth's own tables. Sign-ins are managed in the sessions tools, and
// passwords and tokens are never shown.
const AUTH_TABLES = new Set(["accounts", "sessions", "verifications"]);

// Columns never shown or changed.
const SECRET_COLUMNS = new Set([
  "password",
  "token",
  "access_token",
  "refresh_token",
  "id_token",
]);

// Columns shown but kept as the database sets them.
const READ_ONLY_COLUMNS = new Set(["id", "created_at", "updated_at"]);

// Names as the portal uses them, where the table's own name reads wrong.
const TABLE_LABELS: Record<string, string> = {
  users: "Users",
  parent_clients: "Main clients",
  clients: "Clients",
  client_contacts: "Client contacts",
  proposals: "Proposals",
  offices: "Offices",
  office_users: "Office members",
  sites: "Sites",
  work_orders: "Work orders",
  schedule_of_rates: "Schedule of rates",
  work_order_sites: "Work order sites",
  work_order_site_users: "Site operator pins",
  wo_site_oprtr_docs: "Operator uploads",
  site_activity_items: "Site activities",
  work_order_site_docs: "Site documents",
  biorem_cont_soil: "Contaminated soil",
  bio_samples: "Bio samples",
  bio_oil_zapping: "Oil zapper applications",
  contractors: "Vendors",
  wo_site_contractors: "Site vendors",
  job_orders: "Job orders",
  job_order_contractors: "Job order vendors",
  contract_orders: "Purchase orders & sub-contracts",
  contract_order_items: "Order items",
  contract_order_contractors: "Order vendors",
  wo_site_expenses: "Expenses",
  activity_log: "History",
};

// Which part of the portal each table belongs to, to group them.
const TABLE_GROUPS: Record<string, string> = {
  users: "People",
  office_users: "People",
  work_order_site_users: "People",
  parent_clients: "Clients",
  clients: "Clients",
  client_contacts: "Clients",
  proposals: "Clients",
  offices: "Offices",
  sites: "Offices",
  contractors: "Vendors",
  wo_site_contractors: "Vendors",
  activity_log: "System",
};

export type ColumnKind =
  | "number"
  | "string"
  | "text"
  | "boolean"
  | "date"
  | "json"
  | "enum";

export interface ColumnInfo {
  name: string;
  kind: ColumnKind;
  enumValues: string[] | null;
  nullable: boolean;
  editable: boolean;
  // The table this column points at, if it is a link.
  references: string | null;
}

export interface DependentInfo {
  table: string;
  column: string;
  // What happens to its rows when a row here is deleted.
  onDelete: "cascade" | "set null" | "restrict" | "no action" | "set default";
}

export interface DevTable {
  name: string;
  label: string;
  group: string;
  table: MySqlTable;
  id: MySqlColumn;
  columns: Record<string, MySqlColumn>;
  info: ColumnInfo[];
  dependents: DependentInfo[];
}

const kindOf = (column: MySqlColumn): ColumnKind => {
  const enumValues = (column as { enumValues?: string[] }).enumValues;
  if (enumValues && enumValues.length > 0) return "enum";
  if (column.dataType === "number" || column.dataType === "bigint") {
    return "number";
  }
  if (column.dataType === "boolean") return "boolean";
  if (column.dataType === "date") return "date";
  if (column.dataType === "json") return "json";
  const type = column.columnType;
  if (
    type === "MySqlDate" ||
    type === "MySqlDateTimeString" ||
    type === "MySqlTimestampString"
  ) {
    return "date";
  }
  if (type === "MySqlText") return "text";
  return "string";
};

const titleCase = (name: string) => {
  const words = name.replace(/_/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
};

const build = (): Map<string, DevTable> => {
  const tables = (Object.values(schema) as unknown[]).filter(
    (value): value is MySqlTable => is(value, MySqlTable),
  );
  const configs = tables.map((table) => ({
    table,
    config: getTableConfig(table),
  }));

  // Each table's links to others, by column, and who links to each table.
  const referencesOf = new Map<string, Map<string, string>>();
  const dependentsOf = new Map<string, DependentInfo[]>();
  for (const { config } of configs) {
    const links = new Map<string, string>();
    for (const fk of config.foreignKeys) {
      const ref = fk.reference();
      const target = getTableConfig(ref.foreignTable).name;
      const column = ref.columns[0]?.name;
      if (!column) continue;
      links.set(column, target);
      const list = dependentsOf.get(target) ?? [];
      list.push({
        table: config.name,
        column,
        onDelete: (fk.onDelete ?? "no action") as DependentInfo["onDelete"],
      });
      dependentsOf.set(target, list);
    }
    referencesOf.set(config.name, links);
  }

  const result = new Map<string, DevTable>();
  for (const { table, config } of configs) {
    if (AUTH_TABLES.has(config.name)) continue;
    const all = getTableColumns(table) as Record<string, MySqlColumn>;
    const columns: Record<string, MySqlColumn> = {};
    for (const [key, column] of Object.entries(all)) {
      if (!SECRET_COLUMNS.has(column.name)) columns[key] = column;
    }
    const id = columns.id;
    if (!id) continue;
    const links = referencesOf.get(config.name) ?? new Map();
    result.set(config.name, {
      name: config.name,
      label: TABLE_LABELS[config.name] ?? titleCase(config.name),
      group: TABLE_GROUPS[config.name] ?? "Work",
      table,
      id,
      columns,
      info: Object.values(columns).map((column) => ({
        name: column.name,
        kind: kindOf(column),
        enumValues: (column as { enumValues?: string[] }).enumValues ?? null,
        nullable: !column.notNull,
        editable: !READ_ONLY_COLUMNS.has(column.name),
        references: links.get(column.name) ?? null,
      })),
      dependents: dependentsOf.get(config.name) ?? [],
    });
  }
  return result;
};

let cache: Map<string, DevTable> | null = null;

// Every table the tools cover, by its name in the database.
export const devTables = () => (cache ??= build());

export const devTable = (name: string) => devTables().get(name);

// The column of a table with this database name, if it may be shown.
export const columnOf = (table: DevTable, name: string) =>
  Object.values(table.columns).find((column) => column.name === name);
