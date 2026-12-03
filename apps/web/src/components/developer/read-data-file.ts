// Reads a data file into tables of rows, whatever its format: CSV, TSV or
// other delimited text, JSON, JSON Lines, Excel workbooks, and the portal's
// own full backups. Each sheet, or each table of a backup, is its own set.

export interface Dataset {
  // A sheet's or backup table's name, or the file's.
  name: string;
  columns: string[];
  rows: Record<string, unknown>[];
}

export type FileFormat = "csv" | "tsv" | "json" | "jsonl" | "xlsx";

export const FORMAT_LABELS: Record<FileFormat, string> = {
  csv: "CSV",
  tsv: "TSV",
  json: "JSON",
  jsonl: "JSON Lines",
  xlsx: "Excel",
};

// What the file picker offers.
export const ACCEPTED_FILES =
  ".csv,.tsv,.tab,.txt,.json,.jsonl,.ndjson,.xlsx,text/csv,application/json,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

const baseName = (fileName: string) => fileName.replace(/\.[^.]+$/, "");

export const formatOf = (file: File, text?: string): FileFormat | null => {
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (extension === "xlsx") return "xlsx";
  if (extension === "json") return "json";
  if (extension === "jsonl" || extension === "ndjson") return "jsonl";
  if (extension === "tsv" || extension === "tab") return "tsv";
  if (extension === "csv") return "csv";
  // Plain text: whichever it looks like. One JSON value is JSON; a JSON
  // value a line is JSON Lines.
  const start = text?.trimStart() ?? "";
  if (start.startsWith("[")) return "json";
  if (start.startsWith("{")) {
    try {
      JSON.parse(start);
      return "json";
    } catch {
      return "jsonl";
    }
  }
  return text ? "csv" : null;
};

// The delimiter a text file's first line uses most: comma, semicolon, tab or
// pipe.
const guessDelimiter = (text: string) => {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
  const candidates = [",", ";", "\t", "|"];
  return candidates.reduce(
    (best, delimiter) =>
      firstLine.split(delimiter).length > firstLine.split(best).length
        ? delimiter
        : best,
    ",",
  );
};

// Delimited text as rows of cells, following quoting the way spreadsheets
// write it: quoted cells may hold delimiters, line breaks and "" for a quote.
export const parseDelimited = (text: string, delimiter: string) => {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const source = text.replace(/^﻿/, "");

  for (let index = 0; index < source.length; index += 1) {
    const char = source[index]!;
    if (quoted) {
      if (char === '"') {
        if (source[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        cell += char;
      }
      continue;
    }
    if (char === '"' && cell === "") {
      quoted = true;
    } else if (char === delimiter) {
      row.push(cell);
      cell = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && source[index + 1] === "\n") index += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += char;
    }
  }
  if (cell !== "" || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((cells) => cells.some((value) => value.trim() !== ""));
};

// Rows of cells, the first holding the column names, as named rows. Empty
// header cells are named by their position; repeated names get a number.
const fromGrid = (name: string, grid: unknown[][]): Dataset => {
  const [header = [], ...body] = grid;
  const seen = new Map<string, number>();
  const columns = header.map((cell, index) => {
    const base = String(cell ?? "").trim() || `column_${index + 1}`;
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    return count ? `${base}_${count + 1}` : base;
  });
  const rows = body.map((cells) => {
    const row: Record<string, unknown> = {};
    columns.forEach((column, index) => {
      const value = cells[index];
      row[column] =
        value instanceof Date ? value.toISOString() : (value ?? null);
    });
    return row;
  });
  return { name, columns, rows };
};

const fromObjects = (name: string, items: unknown[]): Dataset => {
  const rows = items.filter(
    (item): item is Record<string, unknown> =>
      !!item && typeof item === "object" && !Array.isArray(item),
  );
  if (rows.length !== items.length) {
    throw new Error(
      `Every item in ${name} must be an object of column values.`,
    );
  }
  const columns = [...new Set(rows.flatMap((row) => Object.keys(row)))];
  return { name, columns, rows };
};

// JSON as sets of rows: a list of rows; { rows } or { data }; a full backup,
// { tables: { name: rows } }; or an object of lists keyed by table.
const fromJson = (name: string, value: unknown): Dataset[] => {
  if (Array.isArray(value)) {
    if (value.length > 0 && Array.isArray(value[0])) {
      return [fromGrid(name, value as unknown[][])];
    }
    return [fromObjects(name, value)];
  }
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    for (const key of ["rows", "data", "records", "items"]) {
      if (Array.isArray(record[key])) return [fromObjects(name, record[key])];
    }
    const tables =
      record.tables && typeof record.tables === "object"
        ? (record.tables as Record<string, unknown>)
        : record;
    const sets = Object.entries(tables)
      .filter(([, rows]) => Array.isArray(rows))
      .map(([table, rows]) => fromObjects(table, rows as unknown[]));
    if (sets.length > 0) return sets;
    return [fromObjects(name, [value])];
  }
  throw new Error("The JSON holds no rows.");
};

// Reads a file into one set of rows per sheet or table.
export const readDataFile = async (
  file: File,
): Promise<{ format: FileFormat; datasets: Dataset[] }> => {
  const name = baseName(file.name);

  if (formatOf(file) === "xlsx") {
    const { default: readXlsxFile } = await import("read-excel-file/universal");
    const sheets = await readXlsxFile(file);
    const datasets = sheets
      .map((sheet) => fromGrid(sheet.sheet, sheet.data as unknown[][]))
      .filter((set) => set.columns.length > 0);
    return { format: "xlsx", datasets };
  }

  const text = await file.text();
  const format = formatOf(file, text);
  if (!format)
    throw new Error("This file's format isn't one the import reads.");

  if (format === "json") {
    try {
      return { format, datasets: fromJson(name, JSON.parse(text)) };
    } catch (error) {
      if (error instanceof SyntaxError) {
        throw new Error(`The file isn't valid JSON: ${error.message}`);
      }
      throw error;
    }
  }

  if (format === "jsonl") {
    const items = text
      .split(/\r?\n/)
      .map((line, index) => ({ line: line.trim(), number: index + 1 }))
      .filter(({ line }) => line !== "")
      .map(({ line, number }) => {
        try {
          return JSON.parse(line) as unknown;
        } catch {
          throw new Error(`Line ${number} isn't valid JSON.`);
        }
      });
    return { format, datasets: [fromObjects(name, items)] };
  }

  const delimiter = format === "tsv" ? "\t" : guessDelimiter(text);
  return {
    format: delimiter === "\t" ? "tsv" : "csv",
    datasets: [fromGrid(name, parseDelimited(text, delimiter))],
  };
};
