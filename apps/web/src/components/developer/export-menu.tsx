"use client";
import React, { useState } from "react";
import { Download, FileJson, FileSpreadsheet } from "lucide-react";
import toast from "react-hot-toast";
import { trpc } from "@/lib/trpc";
import { useApiError } from "@/hooks/useApiError";
import CustomButton from "@/components/shared/btn";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  downloadFile,
  fileStamp,
  formatCount,
  toCsv,
} from "./developer-format";
import {
  toApiSelection,
  type RowQuery,
  type Selection,
  type TableMeta,
} from "./developer-types";

type Export = {
  table: string;
  columns: string[];
  rows: Record<string, unknown>[];
  truncated: boolean;
};

// Downloads rows as CSV or JSON: a table's matching rows, or those picked.
const ExportMenu = ({
  table,
  selection,
  query,
  label,
}: {
  table: TableMeta;
  selection: Selection;
  query: RowQuery;
  label: string;
}) => {
  const utils = trpc.useUtils();
  const { handleError } = useApiError();
  const [isExporting, setIsExporting] = useState(false);

  const run = async (kind: "csv" | "json") => {
    setIsExporting(true);
    try {
      const result = (await utils.developerQuery.exportRows.fetch({
        table: table.name,
        selection: toApiSelection(selection, query),
      })) as Export;
      const name = `${table.name}_${fileStamp()}.${kind}`;
      if (kind === "csv") {
        downloadFile(name, toCsv(result.columns, result.rows), "text/csv");
      } else {
        downloadFile(
          name,
          JSON.stringify(result.rows, null, 2),
          "application/json",
        );
      }
      toast.success(
        `Exported ${formatCount(result.rows.length)} rows${result.truncated ? " (the first 50,000)" : ""}`,
      );
    } catch (error) {
      handleError(error);
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <span>
          <CustomButton
            text={label}
            variant='outline'
            Icon={Download}
            loading={isExporting}
          />
        </span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align='end'>
        <DropdownMenuItem onClick={() => run("csv")}>
          <FileSpreadsheet className='size-4' />
          CSV, for spreadsheets
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => run("json")}>
          <FileJson className='size-4' />
          JSON, every value as stored
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

export default ExportMenu;
