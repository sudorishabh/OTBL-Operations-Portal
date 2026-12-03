"use client";
import React, { useEffect, useState } from "react";
import { PencilLine, Plus, X } from "lucide-react";
import toast from "react-hot-toast";
import DialogWindow from "@/components/shared/dialog-window";
import CustomButton from "@/components/shared/btn";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { trpc } from "@/lib/trpc";
import { useApiError } from "@/hooks/useApiError";
import { useConfirm } from "@/contexts/ConfirmContext";
import { formatCount } from "./developer-format";
import ValueInput, { fromFieldText } from "./value-input";
import {
  selectionCount,
  toApiSelection,
  type RowQuery,
  type Selection,
  type TableMeta,
} from "./developer-types";

type Change = { column: string; value: string };

// Sets the same values on many rows at once: those ticked, or every row
// matching the search. Each change is a column and its new value.
const BulkEditDialog = ({
  table,
  selection,
  query,
  open,
  onClose,
  onSaved,
}: {
  table: TableMeta;
  selection: Selection;
  query: RowQuery;
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}) => {
  const { handleError } = useApiError();
  const confirm = useConfirm();
  const editable = table.columns.filter((column) => column.editable);
  const [changes, setChanges] = useState<Change[]>([]);

  useEffect(() => {
    if (open) setChanges([{ column: editable[0]?.name ?? "", value: "" }]);
    // Starts again each time it opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, table.name]);

  const update = trpc.developerMutation.updateRows.useMutation();
  const count = selectionCount(selection);
  const used = new Set(changes.map((change) => change.column));

  const setChange = (index: number, next: Partial<Change>) =>
    setChanges((current) =>
      current.map((change, at) =>
        at === index ? { ...change, ...next } : change,
      ),
    );

  const apply = async () => {
    const valid = changes.filter((change) => change.column);
    if (valid.length === 0) return;
    const ok = await confirm({
      title: `Change ${formatCount(count)} ${count === 1 ? "row" : "rows"} of ${table.label}?`,
      description: (
        <span className='block space-y-1'>
          {valid.map((change) => (
            <span
              key={change.column}
              className='block font-mono text-xs'>
              {change.column} = {change.value === "" ? "null" : change.value}
            </span>
          ))}
          <span className='block pt-1'>
            Every row picked gets these values. This can&apos;t be undone.
          </span>
        </span>
      ),
      confirmText: "Apply changes",
      tone: "danger",
    });
    if (!ok) return;
    try {
      const result = await update.mutateAsync({
        table: table.name,
        selection: toApiSelection(selection, query),
        changes: Object.fromEntries(
          valid.map((change) => {
            const column = table.columns.find(
              (item) => item.name === change.column,
            )!;
            return [change.column, fromFieldText(column, change.value)];
          }),
        ),
      });
      toast.success(
        `Changed ${formatCount(result.updated)} of ${formatCount(result.matched)} rows`,
      );
      onSaved();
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
      title={`Edit ${formatCount(count)} ${count === 1 ? "row" : "rows"}`}
      description={
        selection.mode === "all"
          ? `Every row of ${table.label} matching the search and filter gets the values below.`
          : `The ${count === 1 ? "row" : "rows"} ticked in ${table.label} get the values below.`
      }>
      <div className='space-y-3'>
        {changes.map((change, index) => {
          const column = table.columns.find(
            (item) => item.name === change.column,
          );
          return (
            <div
              key={index}
              className='grid gap-2 rounded-md border border-gray-200 bg-gray-50/60 p-3 sm:grid-cols-[12rem_minmax(0,1fr)_auto] sm:items-start'>
              <div>
                <Label className='mb-1 text-xs text-gray-500'>Column</Label>
                <Select
                  value={change.column}
                  onValueChange={(value) =>
                    setChange(index, { column: value, value: "" })
                  }>
                  <SelectTrigger className='h-9 w-full bg-white font-mono text-xs'>
                    <SelectValue placeholder='Column' />
                  </SelectTrigger>
                  <SelectContent>
                    {editable.map((item) => (
                      <SelectItem
                        key={item.name}
                        value={item.name}
                        disabled={
                          used.has(item.name) && item.name !== change.column
                        }
                        className='font-mono text-xs'>
                        {item.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className='mb-1 text-xs text-gray-500'>
                  New value
                  {column && (
                    <span className='ml-1 font-normal text-gray-400'>
                      ({column.kind}
                      {column.nullable ? ", may be empty" : ""})
                    </span>
                  )}
                </Label>
                {column && (
                  <ValueInput
                    column={column}
                    value={change.value}
                    onChange={(value) => setChange(index, { value })}
                  />
                )}
              </div>
              <button
                type='button'
                aria-label='Remove this change'
                onClick={() =>
                  setChanges((current) =>
                    current.filter((_, at) => at !== index),
                  )
                }
                disabled={changes.length === 1}
                className='mt-6 inline-flex size-9 cursor-pointer items-center justify-center rounded-md text-gray-400 hover:bg-gray-100 hover:text-gray-700 disabled:invisible'>
                <X className='size-4' />
              </button>
            </div>
          );
        })}

        <button
          type='button'
          onClick={() =>
            setChanges((current) => [
              ...current,
              {
                column:
                  editable.find((item) => !used.has(item.name))?.name ?? "",
                value: "",
              },
            ])
          }
          disabled={used.size >= editable.length}
          className='inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-emerald-700 hover:text-emerald-800 disabled:opacity-40'>
          <Plus className='size-3.5' />
          Change another column
        </button>

        <div className='flex justify-end gap-2 border-t pt-4'>
          <CustomButton
            text='Cancel'
            variant='outline'
            onClick={onClose}
          />
          <CustomButton
            text={`Apply to ${formatCount(count)} ${count === 1 ? "row" : "rows"}`}
            variant='primary'
            Icon={PencilLine}
            onClick={apply}
            loading={update.isPending}
            disabled={count === 0 || !changes.some((change) => change.column)}
          />
        </div>
      </div>
    </DialogWindow>
  );
};

export default BulkEditDialog;
