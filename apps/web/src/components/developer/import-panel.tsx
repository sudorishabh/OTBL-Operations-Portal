"use client";
import React, { useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  FileUp,
  ListChecks,
  RotateCcw,
  Upload,
} from "lucide-react";
import toast from "react-hot-toast";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { useConfirm } from "@/contexts/ConfirmContext";
import CustomButton from "@/components/shared/btn";
import Error from "@/components/shared/error";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { LIST_FRAME } from "@/components/shared/list-table";
import { cellText, formatCount } from "./developer-format";
import {
  ACCEPTED_FILES,
  FORMAT_LABELS,
  readDataFile,
  type Dataset,
  type FileFormat,
} from "./read-data-file";
import {
  useImportRunner,
  type ImportMode,
  type ImportOutcome,
} from "./use-import-runner";
import type { TableMeta } from "./developer-types";

const SKIP = "__skip__";
const PREVIEW_ROWS = 5;

// A name compared loosely: "Start Date", "start-date" and "start_date" match.
const loose = (name: string) =>
  name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");

// The table a sheet or backup table is for, by its name or label.
const tableFor = (tables: TableMeta[], name: string) =>
  tables.find(
    (table) =>
      loose(table.name) === loose(name) || loose(table.label) === loose(name),
  ) ?? null;

// Each file column matched to the table column of the same name.
const autoMapping = (dataset: Dataset, table: TableMeta) => {
  const byName = new Map(
    table.columns.map((column) => [loose(column.name), column.name]),
  );
  return Object.fromEntries(
    dataset.columns.map((column) => [
      column,
      byName.get(loose(column)) ?? SKIP,
    ]),
  );
};

const applyMapping = (
  rows: Record<string, unknown>[],
  mapping: Record<string, string>,
) =>
  rows.map((row) => {
    const mapped: Record<string, unknown> = {};
    for (const [fileColumn, tableColumn] of Object.entries(mapping)) {
      if (tableColumn !== SKIP) mapped[tableColumn] = row[fileColumn];
    }
    return mapped;
  });

// Tables in an order that adds each before the tables that point at it.
const parentsFirst = (tables: TableMeta[]) => {
  const byName = new Map(tables.map((table) => [table.name, table]));
  const ordered: TableMeta[] = [];
  const seen = new Set<string>();
  const visit = (table: TableMeta) => {
    if (seen.has(table.name)) return;
    seen.add(table.name);
    for (const column of table.columns) {
      const parent = column.references && byName.get(column.references);
      if (parent && parent.name !== table.name) visit(parent);
    }
    ordered.push(table);
  };
  tables.forEach(visit);
  return ordered;
};

const Outcome = ({
  outcome,
  dryRun,
}: {
  outcome: ImportOutcome;
  dryRun: boolean;
}) => {
  const ok = outcome.errors.length === 0;
  return (
    <div
      className={cn(
        "rounded-md border p-3 text-sm",
        ok
          ? "border-emerald-200 bg-emerald-50 text-emerald-900"
          : "border-red-200 bg-red-50 text-red-900",
      )}>
      <p className='flex items-center gap-1.5 font-medium'>
        {ok ? (
          <CheckCircle2 className='size-4' />
        ) : (
          <AlertTriangle className='size-4' />
        )}
        {ok
          ? dryRun
            ? `Every row checks out: ${formatCount(outcome.inserted)} to add, ${formatCount(outcome.updated)} to update. Nothing was saved.`
            : `Imported: ${formatCount(outcome.inserted)} added, ${formatCount(outcome.updated)} updated.`
          : dryRun
            ? `${formatCount(outcome.errors.length)}${outcome.errors.length >= 100 ? "+" : ""} rows need fixing. Nothing was saved.`
            : outcome.savedRows > 0
              ? `Stopped part way: ${formatCount(outcome.savedRows)} rows were saved before a batch with problems. Fix the rows below and import the rest.`
              : "Nothing was saved. Fix the rows below and try again."}
      </p>
      {outcome.unknownColumns.length > 0 && (
        <p className='mt-1 text-xs opacity-80'>
          Left out, as the table has no such column:{" "}
          {outcome.unknownColumns.join(", ")}
        </p>
      )}
      {!ok && (
        <ul className='mt-2 max-h-48 space-y-0.5 overflow-auto font-mono text-xs'>
          {outcome.errors.map((error, index) => (
            <li key={`${error.row}-${index}`}>
              Row {error.row}: {error.message}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

// Loads data from a file into a table: CSV, TSV, JSON, JSON Lines or an
// Excel workbook. File columns are matched to the table's by name and can be
// changed; rows are checked before anything is saved. A full backup, or any
// file holding several tables, can be loaded all at once.
const ImportPanel = () => {
  const tablesQuery = trpc.developerQuery.getTables.useQuery(undefined, {
    staleTime: Infinity,
  });
  const tables = useMemo(
    () => (tablesQuery.data ?? []) as TableMeta[],
    [tablesQuery.data],
  );
  const utils = trpc.useUtils();
  const confirm = useConfirm();
  const runner = useImportRunner();
  const inputRef = useRef<HTMLInputElement>(null);

  const [fileName, setFileName] = useState<string | null>(null);
  const [format, setFormat] = useState<FileFormat | null>(null);
  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [readError, setReadError] = useState<string | null>(null);
  const [isReading, setIsReading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [datasetIndex, setDatasetIndex] = useState(0);
  const [tableName, setTableName] = useState<string | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [mode, setMode] = useState<ImportMode>("insert");
  const [keepIds, setKeepIds] = useState(false);
  const [outcome, setOutcome] = useState<{
    result: ImportOutcome;
    dryRun: boolean;
  } | null>(null);
  const [restoreLog, setRestoreLog] = useState<string[]>([]);

  const dataset = datasets[datasetIndex] ?? null;
  const table = tables.find((item) => item.name === tableName) ?? null;
  const matchedSets = datasets
    .map((set) => ({ set, table: tableFor(tables, set.name) }))
    .filter((item): item is { set: Dataset; table: TableMeta } => !!item.table);

  const pick = (sets: Dataset[], index: number) => {
    const set = sets[index];
    setDatasetIndex(index);
    setOutcome(null);
    if (!set) return;
    const match = tableFor(tables, set.name);
    const target = match ?? table;
    setTableName(target?.name ?? null);
    setMapping(target ? autoMapping(set, target) : {});
  };

  const readFile = async (file: File) => {
    setIsReading(true);
    setReadError(null);
    setOutcome(null);
    setRestoreLog([]);
    try {
      const result = await readDataFile(file);
      const sets = result.datasets.filter((set) => set.rows.length > 0);
      if (sets.length === 0)
        throw new globalThis.Error("The file holds no rows.");
      setFileName(file.name);
      setFormat(result.format);
      setDatasets(sets);
      pick(sets, 0);
    } catch (error) {
      setFileName(file.name);
      setDatasets([]);
      setReadError(
        error instanceof globalThis.Error
          ? error.message
          : "Couldn't read the file.",
      );
    } finally {
      setIsReading(false);
    }
  };

  const chooseTable = (name: string) => {
    setTableName(name);
    setOutcome(null);
    const next = tables.find((item) => item.name === name);
    if (next && dataset) setMapping(autoMapping(dataset, next));
  };

  const mappedRows = useMemo(
    () => (dataset ? applyMapping(dataset.rows, mapping) : []),
    [dataset, mapping],
  );
  const mappedColumns = Object.values(mapping).filter(
    (value) => value !== SKIP,
  );

  const refreshData = () => {
    utils.developerQuery.getRows.invalidate();
    utils.developerQuery.getOverview.invalidate();
  };

  const run = async (dryRun: boolean) => {
    if (!table || !dataset) return;
    if (!dryRun) {
      const ok = await confirm({
        title: `Import ${formatCount(mappedRows.length)} rows into ${table.label}?`,
        description:
          mode === "upsert"
            ? "Rows whose id matches one in the table replace its values; the rest are added."
            : "Every row is added as a new row.",
        confirmText: "Import",
      });
      if (!ok) return;
    }
    try {
      const result = await runner.run({
        table: table.name,
        rows: mappedRows,
        mode,
        keepIds,
        dryRun,
      });
      setOutcome({ result, dryRun });
      if (!dryRun && result.savedRows > 0) {
        refreshData();
        if (result.errors.length === 0) {
          toast.success(`Imported ${formatCount(result.savedRows)} rows`);
        }
      }
    } catch (error) {
      toast.error(
        error instanceof globalThis.Error ? error.message : "The import failed",
      );
    }
  };

  // Loads every sheet or table the file holds whose name is a table's,
  // parents first, adding or updating by id and keeping the file's ids, as a
  // backup needs. Stops at the first table with a bad row.
  const restoreAll = async () => {
    const order = parentsFirst(matchedSets.map((item) => item.table));
    const rows = matchedSets.reduce(
      (sum, item) => sum + item.set.rows.length,
      0,
    );
    const ok = await confirm({
      title: `Load ${order.length} tables, ${formatCount(rows)} rows?`,
      description:
        "Each sheet or table goes into the table of the same name. Rows with an id already there are updated, the rest added with their own ids.",
      confirmText: "Load every table",
    });
    if (!ok) return;
    const log: string[] = [];
    setRestoreLog(log);
    setOutcome(null);
    for (const target of order) {
      const set = matchedSets.find(
        (item) => item.table.name === target.name,
      )!.set;
      try {
        const result = await runner.run({
          table: target.name,
          rows: applyMapping(set.rows, autoMapping(set, target)),
          mode: "upsert",
          keepIds: true,
          dryRun: false,
        });
        if (result.errors.length > 0) {
          log.push(`✗ ${target.label}: stopped`);
          setRestoreLog([...log]);
          setOutcome({ result, dryRun: false });
          break;
        }
        log.push(
          `✓ ${target.label}: ${formatCount(result.inserted)} added, ${formatCount(result.updated)} updated`,
        );
        setRestoreLog([...log]);
      } catch (error) {
        log.push(
          `✗ ${target.label}: ${error instanceof globalThis.Error ? error.message : "failed"}`,
        );
        setRestoreLog([...log]);
        break;
      }
    }
    refreshData();
  };

  const reset = () => {
    setFileName(null);
    setFormat(null);
    setDatasets([]);
    setReadError(null);
    setOutcome(null);
    setRestoreLog([]);
    setTableName(null);
    setMapping({});
    if (inputRef.current) inputRef.current.value = "";
  };

  if (tablesQuery.isError) {
    return (
      <Error
        variant='inline'
        message={tablesQuery.error?.message || "Failed to load the tables"}
      />
    );
  }

  return (
    <div className='space-y-4'>
      <input
        ref={inputRef}
        type='file'
        accept={ACCEPTED_FILES}
        className='hidden'
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) readFile(file);
        }}
      />

      {!fileName ? (
        <button
          type='button'
          onClick={() => inputRef.current?.click()}
          onDragOver={(event) => {
            event.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setIsDragging(false);
            const file = event.dataTransfer.files?.[0];
            if (file) readFile(file);
          }}
          className={cn(
            "flex w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed bg-white px-6 py-14 text-center transition-colors",
            isDragging
              ? "border-emerald-500 bg-emerald-50"
              : "border-gray-300 hover:border-emerald-400 hover:bg-gray-50",
          )}>
          <FileUp className='size-8 text-gray-400' />
          <span className='text-sm font-medium text-gray-800'>
            {isReading ? "Reading the file…" : "Choose a file, or drop it here"}
          </span>
          <span className='text-xs text-gray-500'>
            CSV, TSV, JSON, JSON Lines or Excel (.xlsx), and full backups from
            the Maintenance tab
          </span>
        </button>
      ) : (
        <div className='flex flex-wrap items-center gap-3 rounded-lg border border-gray-200 bg-white px-4 py-3'>
          <FileUp className='size-5 text-gray-400' />
          <div className='min-w-0 flex-1'>
            <p className='truncate text-sm font-medium text-gray-900'>
              {fileName}
            </p>
            <p className='text-xs text-gray-500'>
              {format && FORMAT_LABELS[format]}
              {datasets.length > 0 &&
                ` · ${datasets.length} ${datasets.length === 1 ? "set" : "sheets or tables"} · ${formatCount(datasets.reduce((sum, set) => sum + set.rows.length, 0))} rows`}
            </p>
          </div>
          <CustomButton
            text='Another file'
            variant='outline'
            Icon={RotateCcw}
            onClick={reset}
            disabled={runner.isRunning}
          />
        </div>
      )}

      {readError && (
        <Error
          variant='inline'
          message={readError}
        />
      )}

      {matchedSets.length > 1 && (
        <div className='flex flex-wrap items-center gap-3 rounded-lg border border-violet-200 bg-violet-50 px-4 py-3 text-sm text-violet-900'>
          <p className='min-w-0 flex-1'>
            {matchedSets.length} of the file&apos;s{" "}
            {datasets.length === 1 ? "set" : "sheets or tables"} are named after
            tables, as in a backup. Load them all at once, or one at a time
            below.
          </p>
          <CustomButton
            text='Load every table'
            variant='primary'
            Icon={Upload}
            onClick={restoreAll}
            loading={runner.isRunning}
          />
        </div>
      )}

      {restoreLog.length > 0 && (
        <ul className='rounded-lg border border-gray-200 bg-white px-4 py-3 font-mono text-xs text-gray-700'>
          {restoreLog.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}

      {dataset && (
        <div className='grid gap-4 lg:grid-cols-[22rem_minmax(0,1fr)]'>
          <section className='space-y-4 rounded-lg border border-gray-200 bg-white p-4'>
            {datasets.length > 1 && (
              <div>
                <Label className='mb-1 text-xs text-gray-500'>
                  Sheet or table in the file
                </Label>
                <Select
                  value={String(datasetIndex)}
                  onValueChange={(value) => pick(datasets, Number(value))}>
                  <SelectTrigger className='h-9 w-full'>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {datasets.map((set, index) => (
                      <SelectItem
                        key={`${set.name}-${index}`}
                        value={String(index)}>
                        {set.name} · {formatCount(set.rows.length)} rows
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div>
              <Label className='mb-1 text-xs text-gray-500'>Load into</Label>
              <Select
                value={tableName ?? ""}
                onValueChange={chooseTable}>
                <SelectTrigger className='h-9 w-full'>
                  <SelectValue placeholder='Choose a table' />
                </SelectTrigger>
                <SelectContent>
                  {tables.map((item) => (
                    <SelectItem
                      key={item.name}
                      value={item.name}>
                      {item.label}
                      <span className='ml-1 font-mono text-[11px] text-gray-400'>
                        {item.name}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {table && (
              <>
                <div>
                  <Label className='mb-1.5 text-xs text-gray-500'>
                    Columns
                    <span className='ml-1 font-normal text-gray-400'>
                      {mappedColumns.length} of {dataset.columns.length} matched
                    </span>
                  </Label>
                  <ul className='max-h-72 space-y-1.5 overflow-auto pr-1'>
                    {dataset.columns.map((column) => (
                      <li
                        key={column}
                        className='grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-center gap-2'>
                        <span
                          className='truncate font-mono text-xs text-gray-700'
                          title={column}>
                          {column}
                        </span>
                        <Select
                          value={mapping[column] ?? SKIP}
                          onValueChange={(value) => {
                            setMapping((current) => ({
                              ...current,
                              [column]: value,
                            }));
                            setOutcome(null);
                          }}>
                          <SelectTrigger
                            className={cn(
                              "h-8 w-full font-mono text-xs",
                              (mapping[column] ?? SKIP) === SKIP &&
                                "text-gray-400",
                            )}>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value={SKIP}>Leave out</SelectItem>
                            {table.columns.map((item) => (
                              <SelectItem
                                key={item.name}
                                value={item.name}
                                className='font-mono text-xs'>
                                {item.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className='space-y-2'>
                  <Label className='text-xs text-gray-500'>Rows</Label>
                  <Select
                    value={mode}
                    onValueChange={(value) => {
                      setMode(value as ImportMode);
                      setOutcome(null);
                    }}>
                    <SelectTrigger className='h-9 w-full'>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value='insert'>
                        Add every row as new
                      </SelectItem>
                      <SelectItem value='upsert'>
                        Update rows with a matching id, add the rest
                      </SelectItem>
                    </SelectContent>
                  </Select>
                  {mode === "insert" && (
                    <label className='flex items-center justify-between gap-3 text-sm text-gray-700'>
                      Keep the file&apos;s ids
                      <Switch
                        checked={keepIds}
                        onCheckedChange={(value) => {
                          setKeepIds(value);
                          setOutcome(null);
                        }}
                      />
                    </label>
                  )}
                </div>

                <div className='flex gap-2 border-t pt-4'>
                  <CustomButton
                    text='Check rows'
                    variant='outline'
                    Icon={ListChecks}
                    className='flex-1'
                    onClick={() => run(true)}
                    disabled={runner.isRunning || mappedColumns.length === 0}
                  />
                  <CustomButton
                    text={`Import ${formatCount(mappedRows.length)}`}
                    variant='primary'
                    Icon={Upload}
                    className='flex-1'
                    onClick={() => run(false)}
                    disabled={runner.isRunning || mappedColumns.length === 0}
                  />
                </div>
                {runner.progress && (
                  <div>
                    <div className='h-1.5 overflow-hidden rounded-full bg-gray-100'>
                      <div
                        className='h-full rounded-full bg-emerald-500 transition-all'
                        style={{
                          width: `${(runner.progress.done / Math.max(runner.progress.total, 1)) * 100}%`,
                        }}
                      />
                    </div>
                    <p className='mt-1 text-xs text-gray-500'>
                      {formatCount(runner.progress.done)} of{" "}
                      {formatCount(runner.progress.total)} rows
                    </p>
                  </div>
                )}
              </>
            )}
          </section>

          <section className='min-w-0 space-y-3'>
            {outcome && (
              <Outcome
                outcome={outcome.result}
                dryRun={outcome.dryRun}
              />
            )}
            <div className={LIST_FRAME}>
              <header className='border-b border-gray-200 px-4 py-2 text-xs text-gray-500'>
                {table
                  ? `The first ${Math.min(PREVIEW_ROWS, mappedRows.length)} of ${formatCount(mappedRows.length)} rows, as they go into ${table.name}`
                  : "Choose a table to see the rows as they will go in"}
              </header>
              {table && mappedColumns.length > 0 ? (
                <div className='overflow-auto'>
                  <table className='w-max min-w-full text-xs'>
                    <thead className='bg-gray-50 text-left text-gray-500'>
                      <tr>
                        {mappedColumns.map((column) => (
                          <th
                            key={column}
                            className='px-3 py-2 font-mono font-medium'>
                            {column}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className='divide-y divide-gray-100'>
                      {mappedRows.slice(0, PREVIEW_ROWS).map((row, index) => (
                        <tr key={index}>
                          {mappedColumns.map((column) => {
                            const text = cellText(row[column]);
                            return (
                              <td
                                key={column}
                                className='max-w-xs truncate px-3 py-1.5 text-gray-700'
                                title={text.length > 40 ? text : undefined}>
                                {text === "" ? (
                                  <span className='text-gray-300'>empty</span>
                                ) : (
                                  text
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                table && (
                  <p className='px-4 py-6 text-center text-sm text-gray-500'>
                    No file column is matched to a column of {table.label}.
                    Match them on the left.
                  </p>
                )
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
};

export default ImportPanel;
