"use client";
import React, { useEffect, useState } from "react";
import { AlertTriangle, Link2Off, Trash2 } from "lucide-react";
import toast from "react-hot-toast";
import DialogWindow from "@/components/shared/dialog-window";
import CustomButton from "@/components/shared/btn";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { trpc } from "@/lib/trpc";
import { useApiError } from "@/hooks/useApiError";
import { formatCount } from "./developer-format";
import {
  selectionCount,
  toApiSelection,
  type RowQuery,
  type Selection,
  type TableMeta,
} from "./developer-types";

type Impact = {
  table: string;
  label: string;
  count: number;
  effect: "deleted" | "unlinked" | "blocks";
};

type Preview = { count: number; impact: Impact[]; truncated: boolean };

// More rows than this, and the count has to be typed to delete them.
const TYPE_TO_CONFIRM_FROM = 10;

// Deletes the rows picked, after showing what goes with them: rows deleted
// along in linked tables, rows whose link is emptied, and rows that would
// stop the delete.
const DeleteRowsDialog = ({
  table,
  selection,
  query,
  open,
  onClose,
  onDeleted,
}: {
  table: TableMeta;
  selection: Selection;
  query: RowQuery;
  open: boolean;
  onClose: () => void;
  onDeleted: () => void;
}) => {
  const { handleError } = useApiError();
  const [typed, setTyped] = useState("");
  const apiSelection = toApiSelection(selection, query);

  useEffect(() => {
    if (open) setTyped("");
  }, [open]);

  const previewQuery = trpc.developerQuery.getDeletePreview.useQuery(
    { table: table.name, selection: apiSelection },
    { enabled: open, staleTime: 0, gcTime: 0 },
  );
  const preview = previewQuery.data as Preview | undefined;
  const remove = trpc.developerMutation.deleteRows.useMutation();

  const count = preview?.count ?? selectionCount(selection);
  const deletedAlong =
    preview?.impact.filter((item) => item.effect === "deleted") ?? [];
  const unlinked =
    preview?.impact.filter((item) => item.effect === "unlinked") ?? [];
  const blocking =
    preview?.impact.filter((item) => item.effect === "blocks") ?? [];
  const needsTyping = count >= TYPE_TO_CONFIRM_FROM;
  const canDelete =
    !!preview &&
    count > 0 &&
    blocking.length === 0 &&
    (!needsTyping || typed.trim() === String(count));

  const submit = async () => {
    try {
      const result = await remove.mutateAsync({
        table: table.name,
        selection: apiSelection,
      });
      toast.success(
        `Deleted ${formatCount(result.deleted)} ${result.deleted === 1 ? "row" : "rows"}`,
      );
      onDeleted();
      onClose();
    } catch (error) {
      handleError(error);
    }
  };

  return (
    <DialogWindow
      open={open}
      setOpen={(next) => !next && onClose()}
      size='md'
      title={`Delete ${formatCount(count)} ${count === 1 ? "row" : "rows"} of ${table.label}?`}
      description="This can't be undone. Export the rows first if you may need them.">
      <div className='space-y-4'>
        {previewQuery.isLoading ? (
          <div className='space-y-2'>
            <Skeleton className='h-4 w-2/3' />
            <Skeleton className='h-4 w-1/2' />
          </div>
        ) : previewQuery.isError ? (
          <p className='text-sm text-red-700'>
            {previewQuery.error?.message ||
              "Couldn't work out what the delete affects."}
          </p>
        ) : (
          <>
            {deletedAlong.length > 0 ? (
              <div className='rounded-md border border-red-200 bg-red-50 p-3'>
                <p className='mb-2 flex items-center gap-1.5 text-sm font-medium text-red-800'>
                  <AlertTriangle className='size-4' />
                  Also deleted, as they belong to these rows
                </p>
                <ul className='grid gap-1 text-sm text-red-900 sm:grid-cols-2'>
                  {deletedAlong.map((item) => (
                    <li
                      key={item.table}
                      className='flex justify-between gap-3'>
                      <span>{item.label}</span>
                      <span className='tabular-nums'>
                        {formatCount(item.count)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className='text-sm text-gray-600'>
                Nothing else is deleted with {count === 1 ? "it" : "them"}.
              </p>
            )}

            {unlinked.length > 0 && (
              <div className='rounded-md border border-amber-200 bg-amber-50 p-3'>
                <p className='mb-2 flex items-center gap-1.5 text-sm font-medium text-amber-800'>
                  <Link2Off className='size-4' />
                  Kept, with their link to these rows emptied
                </p>
                <ul className='grid gap-1 text-sm text-amber-900 sm:grid-cols-2'>
                  {unlinked.map((item) => (
                    <li
                      key={item.table}
                      className='flex justify-between gap-3'>
                      <span>{item.label}</span>
                      <span className='tabular-nums'>
                        {formatCount(item.count)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {blocking.length > 0 && (
              <p className='rounded-md border border-gray-300 bg-gray-50 p-3 text-sm text-gray-700'>
                These rows can&apos;t be deleted while{" "}
                {blocking
                  .map(
                    (item) =>
                      `${formatCount(item.count)} ${item.label.toLowerCase()}`,
                  )
                  .join(", ")}{" "}
                still point at them. Delete those first.
              </p>
            )}

            {preview?.truncated && (
              <p className='text-xs text-gray-500'>
                Only the first 20,000 rows were followed, so the counts above
                may be short.
              </p>
            )}

            {needsTyping && blocking.length === 0 && (
              <label className='block text-sm text-gray-700'>
                Type <strong className='font-mono'>{count}</strong> to confirm
                <Input
                  value={typed}
                  onChange={(event) => setTyped(event.target.value)}
                  inputMode='numeric'
                  className='mt-1 h-9'
                  autoFocus
                />
              </label>
            )}
          </>
        )}

        <div className='flex justify-end gap-2 border-t pt-4'>
          <CustomButton
            text='Cancel'
            variant='outline'
            onClick={onClose}
          />
          <CustomButton
            text={`Delete ${formatCount(count)} ${count === 1 ? "row" : "rows"}`}
            variant='primary'
            Icon={Trash2}
            className='bg-red-600 hover:bg-red-700'
            onClick={submit}
            loading={remove.isPending}
            disabled={!canDelete}
          />
        </div>
      </div>
    </DialogWindow>
  );
};

export default DeleteRowsDialog;
