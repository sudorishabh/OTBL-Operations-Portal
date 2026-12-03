"use client";
import { useState } from "react";
import { trpc } from "@/lib/trpc";

// Rows sent in one call. Each call saves all its rows or none.
export const IMPORT_CHUNK = 500;

export type ImportMode = "insert" | "upsert";

export interface ImportError {
  row: number;
  message: string;
}

export interface ImportOutcome {
  inserted: number;
  updated: number;
  errors: ImportError[];
  unknownColumns: string[];
  // Calls saved before one failed, when an import stops part way.
  savedRows: number;
}

type Result = {
  inserted: number;
  updated: number;
  errors: ImportError[];
  saved: boolean;
  unknownColumns: string[];
};

// Sends a table's rows a chunk at a time, to check them or to save them, and
// reports progress. Saving stops at the first chunk with a bad row; checking
// goes through every chunk to list every problem.
export const useImportRunner = () => {
  const importRows = trpc.developerMutation.importRows.useMutation();
  const [progress, setProgress] = useState<{
    done: number;
    total: number;
  } | null>(null);

  const run = async ({
    table,
    rows,
    mode,
    keepIds,
    dryRun,
  }: {
    table: string;
    rows: Record<string, unknown>[];
    mode: ImportMode;
    keepIds: boolean;
    dryRun: boolean;
  }): Promise<ImportOutcome> => {
    const outcome: ImportOutcome = {
      inserted: 0,
      updated: 0,
      errors: [],
      unknownColumns: [],
      savedRows: 0,
    };
    setProgress({ done: 0, total: rows.length });
    try {
      for (let start = 0; start < rows.length; start += IMPORT_CHUNK) {
        const chunk = rows.slice(start, start + IMPORT_CHUNK);
        const result = (await importRows.mutateAsync({
          table,
          rows: chunk,
          mode,
          keepIds,
          dryRun,
          // Row 1 of a file is its header, so data starts on row 2.
          firstRow: start + 2,
        })) as Result;
        // A failed save keeps nothing, so only what went in counts.
        if (dryRun || result.saved) {
          outcome.inserted += result.inserted;
          outcome.updated += result.updated;
        }
        outcome.errors.push(...result.errors);
        if (start === 0) outcome.unknownColumns = result.unknownColumns;
        if (result.saved) outcome.savedRows += chunk.length;
        setProgress({
          done: Math.min(start + chunk.length, rows.length),
          total: rows.length,
        });
        if (!dryRun && result.errors.length > 0) break;
        if (outcome.errors.length >= 200) break;
      }
      return outcome;
    } finally {
      setProgress(null);
    }
  };

  return { run, progress, isRunning: progress !== null };
};
