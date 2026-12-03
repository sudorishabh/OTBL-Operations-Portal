// The shapes the developer API sends, as the browser uses them.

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
  references: string | null;
}

export interface TableMeta {
  name: string;
  label: string;
  group: string;
  columns: ColumnInfo[];
  dependents: { table: string; column: string; onDelete: string }[];
}

export type DataRow = Record<string, unknown> & { id: number };

// The rows an action means: those ticked, or every row matching the search
// and filter.
export type Selection =
  | { mode: "ids"; ids: number[] }
  | { mode: "all"; total: number };

export interface RowQuery {
  search?: string;
  filter?: { column: string; value: string | null };
}

// A selection as the API takes it.
export const toApiSelection = (selection: Selection, query: RowQuery) =>
  selection.mode === "ids"
    ? { ids: selection.ids }
    : { search: query.search, filter: query.filter };

export const selectionCount = (selection: Selection) =>
  selection.mode === "ids" ? selection.ids.length : selection.total;
