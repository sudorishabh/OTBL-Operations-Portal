"use client";
import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  Copy,
  Database,
  Eye,
  Filter,
  PencilLine,
  RefreshCw,
  Table2,
  Trash2,
  X,
} from "lucide-react";
import toast from "react-hot-toast";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { useDebounce } from "@/hooks/useDebounce";
import Error from "@/components/shared/error";
import NoFetchData from "@/components/shared/no-fetch-data";
import TablePagination from "@/components/shared/table-pagination";
import CustomButton from "@/components/shared/btn";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  FilterBar,
  SearchFilter,
  SelectFilter,
} from "@/components/filters/list-filters";
import { LIST_FRAME, RowActionsButton } from "@/components/shared/list-table";
import { cellText, formatCount } from "./developer-format";
import RowEditDialog from "./row-edit-dialog";
import BulkEditDialog from "./bulk-edit-dialog";
import DeleteRowsDialog from "./delete-rows-dialog";
import ExportMenu from "./export-menu";
import { useViewAs } from "./use-view-as";
import type {
  DataRow,
  RowQuery,
  Selection,
  TableMeta,
} from "./developer-types";

const PAGE_SIZE = 50;
const NO_COLUMN = "__none__";

type RowsPage = { rows: DataRow[]; pagination: { total: number } };

// Any table's rows: searched, filtered by a column and sorted, a page at a
// time. Rows are ticked to edit, delete or export together, or every row
// matching at once; a row's menu edits or deletes just it. A link to another
// table opens the row it points at.
const DataBrowser = ({
  tableName,
  initialFilter,
  onOpenTable,
}: {
  tableName: string | null;
  initialFilter?: { column: string; value: string } | null;
  onOpenTable: (
    table: string,
    filter?: { column: string; value: string },
  ) => void;
}) => {
  const tablesQuery = trpc.developerQuery.getTables.useQuery(undefined, {
    staleTime: Infinity,
  });
  const tables = (tablesQuery.data ?? []) as TableMeta[];
  const table =
    tables.find((item) => item.name === tableName) ?? tables[0] ?? null;

  const [search, setSearch] = useState("");
  const [filterColumn, setFilterColumn] = useState(NO_COLUMN);
  const [filterValue, setFilterValue] = useState("");
  const [sort, setSort] = useState<{
    column: string;
    order: "asc" | "desc";
  } | null>(null);
  const [page, setPage] = useState(1);
  const [ticked, setTicked] = useState<Set<number>>(new Set());
  const [allMatching, setAllMatching] = useState(false);
  const [editing, setEditing] = useState<DataRow | null>(null);
  const [dialog, setDialog] = useState<"bulk-edit" | "delete" | null>(null);
  const [single, setSingle] = useState<number | null>(null);
  const { viewAs, isStarting } = useViewAs();
  const debouncedSearch = useDebounce(search, 300);
  const debouncedFilterValue = useDebounce(filterValue, 300);

  // A new table, or a link followed, starts afresh.
  useEffect(() => {
    setSearch("");
    setFilterColumn(initialFilter?.column ?? NO_COLUMN);
    setFilterValue(initialFilter?.value ?? "");
    setSort(null);
    setPage(1);
    setTicked(new Set());
    setAllMatching(false);
  }, [table?.name, initialFilter?.column, initialFilter?.value]);

  // Changing the search or filter changes which rows are meant.
  useEffect(() => {
    setPage(1);
    setTicked(new Set());
    setAllMatching(false);
  }, [debouncedSearch, filterColumn, debouncedFilterValue]);

  const query: RowQuery = useMemo(
    () => ({
      search: debouncedSearch.trim() || undefined,
      filter:
        filterColumn === NO_COLUMN
          ? undefined
          : {
              column: filterColumn,
              value: debouncedFilterValue === "" ? null : debouncedFilterValue,
            },
    }),
    [debouncedSearch, filterColumn, debouncedFilterValue],
  );

  const rowsQuery = trpc.developerQuery.getRows.useQuery(
    {
      table: table?.name ?? "",
      page,
      limit: PAGE_SIZE,
      selection: query,
      sort: sort ?? undefined,
    },
    {
      enabled: !!table,
      placeholderData: (previous: unknown) => previous,
    },
  );
  const data = rowsQuery.data as RowsPage | undefined;
  const rows = data?.rows ?? [];
  const total = data?.pagination.total ?? 0;
  const utils = trpc.useUtils();

  const refresh = () => {
    utils.developerQuery.getRows.invalidate();
    utils.developerQuery.getOverview.invalidate();
    setTicked(new Set());
    setAllMatching(false);
  };

  const tableOptions = useMemo(
    () =>
      tables.map((item) => ({
        value: item.name,
        label: item.label,
        hint: item.group,
      })),
    [tables],
  );

  if (tablesQuery.isError) {
    return (
      <Error
        variant='inline'
        message={tablesQuery.error?.message || "Failed to load the tables"}
      />
    );
  }

  if (!table) {
    return <Skeleton className='h-96 rounded-lg' />;
  }

  const pageIds = rows.map((row) => row.id);
  const tickedOnPage = pageIds.filter((id) => ticked.has(id)).length;
  const allOnPage = pageIds.length > 0 && tickedOnPage === pageIds.length;

  const selection: Selection =
    single !== null
      ? { mode: "ids", ids: [single] }
      : allMatching
        ? { mode: "all", total }
        : { mode: "ids", ids: [...ticked] };
  const selectedCount = allMatching ? total : ticked.size;

  const toggleRow = (id: number) => {
    setAllMatching(false);
    setTicked((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const togglePage = () => {
    setAllMatching(false);
    setTicked((current) => {
      const next = new Set(current);
      for (const id of pageIds) {
        if (allOnPage) next.delete(id);
        else next.add(id);
      }
      return next;
    });
  };

  const sortBy = (column: string) =>
    setSort((current) =>
      current?.column === column
        ? current.order === "desc"
          ? { column, order: "asc" }
          : null
        : { column, order: "desc" },
    );

  const openDialog = (kind: "bulk-edit" | "delete", rowId?: number) => {
    setSingle(rowId ?? null);
    setDialog(kind);
  };

  const closeDialog = () => {
    setDialog(null);
    setSingle(null);
  };

  return (
    <div className='space-y-3'>
      <FilterBar>
        <SelectFilter
          label='Table'
          value={table.name}
          onChange={(value) => onOpenTable(value)}
          options={tableOptions}
          Icon={Table2}
        />
        <SearchFilter
          value={search}
          onChange={setSearch}
          placeholder='Search text columns, or an id'
          label={`Search ${table.label}`}
        />
        <SelectFilter
          label='Filter by column'
          value={filterColumn}
          onChange={(value) => {
            setFilterColumn(value);
            setFilterValue("");
          }}
          options={[
            { value: NO_COLUMN, label: "No column filter" },
            ...table.columns.map((column) => ({
              value: column.name,
              label: column.name,
            })),
          ]}
          Icon={Filter}
        />
        {filterColumn !== NO_COLUMN && (
          <Input
            value={filterValue}
            onChange={(event) => setFilterValue(event.target.value)}
            placeholder={`${filterColumn} equals… (empty = null)`}
            aria-label={`Value of ${filterColumn}`}
            className='h-9 w-56 bg-white'
          />
        )}
        <div className='ml-auto flex items-center gap-2'>
          <button
            type='button'
            onClick={() => rowsQuery.refetch()}
            aria-label='Refresh rows'
            className='inline-flex size-9 cursor-pointer items-center justify-center rounded-md border border-gray-200 bg-white text-gray-500 hover:text-gray-800'>
            <RefreshCw
              className={cn("size-4", rowsQuery.isFetching && "animate-spin")}
            />
          </button>
          <ExportMenu
            table={table}
            selection={{ mode: "all", total }}
            query={query}
            label='Export'
          />
        </div>
      </FilterBar>

      {selectedCount > 0 && (
        <div className='flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm'>
          <span className='font-medium text-emerald-900'>
            {formatCount(selectedCount)} {selectedCount === 1 ? "row" : "rows"}{" "}
            picked
          </span>
          {!allMatching && allOnPage && total > pageIds.length && (
            <button
              type='button'
              onClick={() => setAllMatching(true)}
              className='cursor-pointer text-emerald-700 underline-offset-2 hover:underline'>
              Pick all {formatCount(total)} matching rows
            </button>
          )}
          <div className='ml-auto flex flex-wrap items-center gap-2'>
            <CustomButton
              text='Edit'
              variant='outline'
              Icon={PencilLine}
              onClick={() => openDialog("bulk-edit")}
            />
            <ExportMenu
              table={table}
              selection={selection}
              query={query}
              label='Export picked'
            />
            <CustomButton
              text='Delete'
              variant='outline'
              Icon={Trash2}
              className='border-red-200 text-red-700 hover:bg-red-50'
              onClick={() => openDialog("delete")}
            />
            <button
              type='button'
              aria-label='Clear what is picked'
              onClick={() => {
                setTicked(new Set());
                setAllMatching(false);
              }}
              className='inline-flex size-8 cursor-pointer items-center justify-center rounded-md text-emerald-800 hover:bg-emerald-100'>
              <X className='size-4' />
            </button>
          </div>
        </div>
      )}

      {rowsQuery.isError ? (
        <Error
          variant='inline'
          message={rowsQuery.error?.message || "Failed to load the rows"}
        />
      ) : rowsQuery.isLoading ? (
        <Skeleton className='h-96 rounded-lg' />
      ) : rows.length === 0 ? (
        <NoFetchData
          Icon={Database}
          title={query.search || query.filter ? "No matching rows" : "No rows"}
          description={
            query.search || query.filter
              ? "Try another search or filter."
              : `${table.label} is empty.`
          }
        />
      ) : (
        <div className={LIST_FRAME}>
          <div className='max-h-[65vh] overflow-auto'>
            <table className='w-max min-w-full border-separate border-spacing-0 text-sm'>
              <thead className='sticky top-0 z-10 bg-gray-50 text-left text-xs text-gray-500'>
                <tr>
                  <th className='sticky left-0 z-20 w-10 border-b border-gray-200 bg-gray-50 px-3 py-2'>
                    <Checkbox
                      checked={
                        allOnPage
                          ? true
                          : tickedOnPage > 0
                            ? "indeterminate"
                            : false
                      }
                      onCheckedChange={togglePage}
                      aria-label='Pick every row on this page'
                    />
                  </th>
                  {table.columns.map((column) => (
                    <th
                      key={column.name}
                      className='border-b border-gray-200 px-3 py-2 font-medium whitespace-nowrap'>
                      <button
                        type='button'
                        onClick={() => sortBy(column.name)}
                        className='inline-flex cursor-pointer items-center gap-1 font-mono hover:text-gray-800'
                        title={`${column.kind}${column.references ? ` → ${column.references}` : ""}`}>
                        {column.name}
                        {sort?.column === column.name &&
                          (sort.order === "desc" ? (
                            <ArrowDown className='size-3' />
                          ) : (
                            <ArrowUp className='size-3' />
                          ))}
                      </button>
                    </th>
                  ))}
                  <th className='sticky right-0 border-b border-gray-200 bg-gray-50 px-2 py-2'>
                    <span className='sr-only'>Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const isTicked = allMatching || ticked.has(row.id);
                  return (
                    <tr
                      key={row.id}
                      className={cn(
                        "group",
                        isTicked ? "bg-emerald-50/60" : "hover:bg-gray-50",
                      )}>
                      <td
                        className={cn(
                          "sticky left-0 border-b border-gray-100 px-3 py-1.5",
                          isTicked
                            ? "bg-emerald-50"
                            : "bg-white group-hover:bg-gray-50",
                        )}>
                        <Checkbox
                          checked={isTicked}
                          onCheckedChange={() => toggleRow(row.id)}
                          aria-label={`Pick row ${row.id}`}
                        />
                      </td>
                      {table.columns.map((column) => {
                        const value = row[column.name];
                        const text = cellText(value);
                        return (
                          <td
                            key={column.name}
                            onDoubleClick={() => setEditing(row)}
                            className='max-w-xs border-b border-gray-100 px-3 py-1.5 whitespace-nowrap text-gray-700'>
                            {value === null || value === undefined ? (
                              <span className='text-xs text-gray-300'>
                                null
                              </span>
                            ) : column.references ? (
                              <button
                                type='button'
                                onClick={() =>
                                  onOpenTable(column.references!, {
                                    column: "id",
                                    value: text,
                                  })
                                }
                                className='inline-flex cursor-pointer items-center gap-0.5 font-mono text-emerald-700 hover:underline'
                                title={`Open ${column.references} #${text}`}>
                                {text}
                                <ArrowUpRight className='size-3' />
                              </button>
                            ) : (
                              <span
                                className={cn(
                                  "block truncate",
                                  (column.kind === "number" ||
                                    column.kind === "json") &&
                                    "font-mono text-xs",
                                )}
                                title={text.length > 40 ? text : undefined}>
                                {text}
                              </span>
                            )}
                          </td>
                        );
                      })}
                      <td
                        className={cn(
                          "sticky right-0 border-b border-gray-100 px-1 py-0.5",
                          isTicked
                            ? "bg-emerald-50"
                            : "bg-white group-hover:bg-gray-50",
                        )}>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <RowActionsButton label={`Row ${row.id}`} />
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align='end'>
                            <DropdownMenuItem onClick={() => setEditing(row)}>
                              <PencilLine className='size-4' />
                              Edit row
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={async () => {
                                await navigator.clipboard.writeText(
                                  JSON.stringify(row, null, 2),
                                );
                                toast.success("Row copied as JSON");
                              }}>
                              <Copy className='size-4' />
                              Copy as JSON
                            </DropdownMenuItem>
                            {table.name === "users" &&
                              row.role !== "developer" && (
                                <DropdownMenuItem
                                  disabled={isStarting}
                                  onClick={() =>
                                    viewAs({
                                      id: row.id,
                                      name: String(
                                        row.name ?? `User #${row.id}`,
                                      ),
                                      role: String(row.role ?? ""),
                                    })
                                  }>
                                  <Eye className='size-4' />
                                  View the portal as them
                                </DropdownMenuItem>
                              )}
                            {table.dependents.length > 0 && (
                              <>
                                <DropdownMenuSeparator />
                                {table.dependents.slice(0, 8).map((link) => (
                                  <DropdownMenuItem
                                    key={`${link.table}.${link.column}`}
                                    onClick={() =>
                                      onOpenTable(link.table, {
                                        column: link.column,
                                        value: String(row.id),
                                      })
                                    }>
                                    <ArrowUpRight className='size-4' />
                                    <span className='font-mono text-xs'>
                                      {link.table}
                                    </span>
                                  </DropdownMenuItem>
                                ))}
                              </>
                            )}
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              variant='destructive'
                              onClick={() => openDialog("delete", row.id)}>
                              <Trash2 className='size-4' />
                              Delete row
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <TablePagination
            page={page}
            pageSize={PAGE_SIZE}
            total={total}
            noun='rows'
            onPageChange={setPage}
            className='border-t border-gray-200'
          />
        </div>
      )}

      <RowEditDialog
        table={table}
        row={editing}
        onClose={() => setEditing(null)}
        onSaved={refresh}
      />
      <BulkEditDialog
        table={table}
        selection={selection}
        query={query}
        open={dialog === "bulk-edit"}
        onClose={closeDialog}
        onSaved={refresh}
      />
      <DeleteRowsDialog
        table={table}
        selection={selection}
        query={query}
        open={dialog === "delete"}
        onClose={closeDialog}
        onDeleted={refresh}
      />
    </div>
  );
};

export default DataBrowser;
