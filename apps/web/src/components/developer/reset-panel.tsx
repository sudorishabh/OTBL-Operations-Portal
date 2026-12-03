"use client";
import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  DatabaseBackup,
  RotateCcw,
  ShieldAlert,
} from "lucide-react";
import toast from "react-hot-toast";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { useApiError } from "@/hooks/useApiError";
import CustomButton from "@/components/shared/btn";
import DialogWindow from "@/components/shared/dialog-window";
import Error from "@/components/shared/error";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { LIST_FRAME } from "@/components/shared/list-table";
import { formatCount } from "./developer-format";
import { useFullBackup } from "./use-full-backup";
import type { DeveloperOverview } from "./overview-panel";

const RESET_EVERYTHING_PHRASE = "RESET EVERYTHING";

type Impact = {
  table: string;
  label: string;
  count: number;
  effect: "deleted" | "unlinked" | "blocks";
};

type OverviewTable = DeveloperOverview["tables"][number];

// Empties one table, after showing what goes with it, once its name is
// typed.
const ResetTableDialog = ({
  table,
  onClose,
  onDone,
}: {
  table: OverviewTable | null;
  onClose: () => void;
  onDone: () => void;
}) => {
  const { handleError } = useApiError();
  const [typed, setTyped] = useState("");
  useEffect(() => setTyped(""), [table?.name]);

  const preview = trpc.developerQuery.getDeletePreview.useQuery(
    { table: table?.name ?? "", selection: {} },
    { enabled: !!table, staleTime: 0, gcTime: 0 },
  );
  const impact = ((preview.data as { impact: Impact[] } | undefined)?.impact ??
    []) as Impact[];
  const reset = trpc.developerMutation.resetTable.useMutation();
  const isUsers = table?.name === "users";

  const submit = async () => {
    if (!table) return;
    try {
      const result = await reset.mutateAsync({
        table: table.name,
        confirm: typed,
      });
      toast.success(
        `${table.label} reset, ${formatCount(result.deleted)} rows deleted`,
      );
      onDone();
      onClose();
    } catch (error) {
      handleError(error);
    }
  };

  return (
    <DialogWindow
      open={!!table}
      setOpen={(open) => !open && onClose()}
      size='md'
      title={table ? `Reset ${table.label}?` : ""}
      description={
        isUsers
          ? "Every user but developers is deleted, with their sign-ins."
          : "Every row is deleted and numbering starts again from 1."
      }>
      {table && (
        <div className='space-y-4'>
          {preview.isLoading ? (
            <Skeleton className='h-16' />
          ) : (
            impact.length > 0 && (
              <ul className='space-y-1 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-900'>
                {impact.map((item) => (
                  <li
                    key={`${item.table}-${item.effect}`}
                    className='flex justify-between gap-3'>
                    <span>
                      {item.label}
                      <span className='ml-1 text-xs text-red-700/70'>
                        {item.effect === "deleted"
                          ? "deleted too"
                          : item.effect === "unlinked"
                            ? "kept, link emptied"
                            : "blocks the reset"}
                      </span>
                    </span>
                    <span className='tabular-nums'>
                      {formatCount(item.count)}
                    </span>
                  </li>
                ))}
              </ul>
            )
          )}
          <label className='block text-sm text-gray-700'>
            Type <strong className='font-mono'>{table.name}</strong> to confirm
            <Input
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              className='mt-1 h-9 font-mono'
              autoFocus
            />
          </label>
          <div className='flex justify-end gap-2 border-t pt-4'>
            <CustomButton
              text='Cancel'
              variant='outline'
              onClick={onClose}
            />
            <CustomButton
              text={`Reset ${table.label}`}
              variant='primary'
              Icon={RotateCcw}
              className='bg-red-600 hover:bg-red-700'
              onClick={submit}
              loading={reset.isPending}
              disabled={typed.trim() !== table.name}
            />
          </div>
        </div>
      )}
    </DialogWindow>
  );
};

// Resets: one table at a time, or the whole portal back to empty. A full
// backup can be downloaded first.
const ResetPanel = () => {
  const { handleError } = useApiError();
  const utils = trpc.useUtils();
  const overview = trpc.developerQuery.getOverview.useQuery();
  const data = overview.data as DeveloperOverview | undefined;
  const backup = useFullBackup();
  const [resetting, setResetting] = useState<OverviewTable | null>(null);
  const [keepUsers, setKeepUsers] = useState(true);
  const [keepHistory, setKeepHistory] = useState(false);
  const [phrase, setPhrase] = useState("");
  const resetAll = trpc.developerMutation.resetEverything.useMutation();

  const refresh = () => {
    utils.developerQuery.invalidate();
  };

  const submitResetAll = async () => {
    try {
      const result = await resetAll.mutateAsync({
        confirm: phrase,
        keepUsers,
        keepHistory,
      });
      toast.success(
        `Portal reset: ${result.tables} tables emptied${result.usersRemoved ? `, ${formatCount(result.usersRemoved)} users removed` : ""}`,
      );
      setPhrase("");
      refresh();
    } catch (error) {
      handleError(error);
    }
  };

  return (
    <div className='grid gap-4 lg:grid-cols-[minmax(0,1fr)_24rem]'>
      <section className={LIST_FRAME}>
        <header className='border-b border-gray-200 px-4 py-2.5'>
          <h2 className='text-sm font-semibold text-gray-800'>
            Reset one table
          </h2>
          <p className='text-xs text-gray-500'>
            Deletes all its rows, and the rows that belong to them.
          </p>
        </header>
        {overview.isError ? (
          <div className='p-4'>
            <Error
              variant='inline'
              message={overview.error?.message || "Failed to load the tables"}
            />
          </div>
        ) : !data ? (
          <div className='space-y-2 p-4'>
            {Array.from({ length: 6 }, (_, index) => (
              <Skeleton
                key={index}
                className='h-9'
              />
            ))}
          </div>
        ) : (
          <ul className='divide-y divide-gray-100'>
            {data.tables.map((table) => (
              <li
                key={table.name}
                className='flex items-center gap-3 px-4 py-2'>
                <div className='min-w-0 flex-1'>
                  <p className='truncate text-sm font-medium text-gray-800'>
                    {table.label}
                  </p>
                  <p className='truncate font-mono text-[11px] text-gray-400'>
                    {table.name}
                    {table.dependents > 0 &&
                      ` · ${table.dependents} linked ${table.dependents === 1 ? "table" : "tables"}`}
                  </p>
                </div>
                <span className='text-sm tabular-nums text-gray-500'>
                  {formatCount(table.rows)} rows
                </span>
                <button
                  type='button'
                  onClick={() => setResetting(table)}
                  disabled={table.rows === 0}
                  className='inline-flex cursor-pointer items-center gap-1 rounded-md border border-red-200 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40'>
                  <RotateCcw className='size-3' />
                  Reset
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className='space-y-4'>
        <section className='rounded-lg border border-gray-200 bg-white p-4'>
          <h2 className='flex items-center gap-2 text-sm font-semibold text-gray-800'>
            <DatabaseBackup className='size-4 text-gray-400' />
            Back up first
          </h2>
          <p className='mt-1 text-xs text-gray-500'>
            Every table in one JSON file, to keep before a reset.
          </p>
          <CustomButton
            text={
              backup.progress
                ? `Backing up ${backup.progress}`
                : "Download a full backup"
            }
            variant='outline'
            Icon={DatabaseBackup}
            className='mt-3 w-full'
            onClick={backup.download}
            loading={backup.isRunning}
          />
        </section>

        <section className='rounded-lg border-2 border-red-200 bg-red-50/40 p-4'>
          <h2 className='flex items-center gap-2 text-sm font-semibold text-red-800'>
            <ShieldAlert className='size-4' />
            Reset everything
          </h2>
          <p className='mt-1 text-xs text-red-900/80'>
            Empties every table, leaving a fresh portal. Developers always stay,
            so you can still sign in.
          </p>

          <div className='mt-3 space-y-2'>
            <label className='flex items-center justify-between gap-3 rounded-md bg-white px-3 py-2 text-sm text-gray-700'>
              Keep users and their sign-ins
              <Switch
                checked={keepUsers}
                onCheckedChange={setKeepUsers}
              />
            </label>
            <label className='flex items-center justify-between gap-3 rounded-md bg-white px-3 py-2 text-sm text-gray-700'>
              Keep the history
              <Switch
                checked={keepHistory}
                onCheckedChange={setKeepHistory}
              />
            </label>
          </div>

          <p
            className={cn(
              "mt-3 flex items-start gap-1.5 text-xs",
              keepUsers ? "text-red-900/80" : "font-medium text-red-800",
            )}>
            <AlertTriangle className='mt-0.5 size-3.5 shrink-0' />
            {keepUsers
              ? "Clients, offices, work orders, orders, expenses and every other record go."
              : "Every record and every user but developers go."}
          </p>

          <label className='mt-3 block text-sm text-gray-700'>
            Type{" "}
            <strong className='font-mono text-red-800'>
              {RESET_EVERYTHING_PHRASE}
            </strong>{" "}
            to confirm
            <Input
              value={phrase}
              onChange={(event) => setPhrase(event.target.value)}
              className='mt-1 h-9 bg-white font-mono'
            />
          </label>
          <CustomButton
            text='Reset everything'
            variant='primary'
            Icon={RotateCcw}
            className='mt-3 w-full bg-red-600 hover:bg-red-700'
            onClick={submitResetAll}
            loading={resetAll.isPending}
            disabled={phrase.trim() !== RESET_EVERYTHING_PHRASE}
          />
        </section>
      </div>

      <ResetTableDialog
        table={resetting}
        onClose={() => setResetting(null)}
        onDone={refresh}
      />
    </div>
  );
};

export default ResetPanel;
