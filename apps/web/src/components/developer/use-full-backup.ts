"use client";
import { useState } from "react";
import toast from "react-hot-toast";
import { trpc } from "@/lib/trpc";
import { useApiError } from "@/hooks/useApiError";
import { downloadFile, fileStamp, formatCount } from "./developer-format";
import type { TableMeta } from "./developer-types";

type Export = { rows: Record<string, unknown>[]; truncated: boolean };

// Downloads every table, one after another, as a single JSON file: the copy
// to keep before a reset.
export const useFullBackup = () => {
  const utils = trpc.useUtils();
  const { handleError } = useApiError();
  const [progress, setProgress] = useState<string | null>(null);

  const download = async () => {
    try {
      const tables =
        (await utils.developerQuery.getTables.fetch()) as TableMeta[];
      const backup: Record<string, Record<string, unknown>[]> = {};
      const short: string[] = [];
      let rows = 0;
      for (const [index, table] of tables.entries()) {
        setProgress(`${index + 1}/${tables.length} · ${table.label}`);
        const result = (await utils.developerQuery.exportRows.fetch({
          table: table.name,
          selection: {},
        })) as Export;
        backup[table.name] = result.rows;
        rows += result.rows.length;
        if (result.truncated) short.push(table.name);
      }
      downloadFile(
        `otbl-backup_${fileStamp()}.json`,
        JSON.stringify(
          { exportedAt: new Date().toISOString(), tables: backup },
          null,
          1,
        ),
        "application/json",
      );
      toast.success(
        `Backed up ${formatCount(rows)} rows from ${tables.length} tables${short.length ? `; ${short.join(", ")} only in part` : ""}`,
      );
      return true;
    } catch (error) {
      handleError(error);
      return false;
    } finally {
      setProgress(null);
    }
  };

  return { download, progress, isRunning: progress !== null };
};
