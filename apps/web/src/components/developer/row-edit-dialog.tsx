"use client";
import React, { useEffect, useMemo, useState } from "react";
import { Copy, Lock, Save } from "lucide-react";
import toast from "react-hot-toast";
import DialogWindow from "@/components/shared/dialog-window";
import CustomButton from "@/components/shared/btn";
import { Label } from "@/components/ui/label";
import { trpc } from "@/lib/trpc";
import { useApiError } from "@/hooks/useApiError";
import { saveConfirmation, useConfirm } from "@/contexts/ConfirmContext";
import { cellText } from "./developer-format";
import ValueInput, { fromFieldText, toFieldText } from "./value-input";
import type { DataRow, TableMeta } from "./developer-types";

// One row, every column: the ones the database sets shown as they are, the
// rest editable. Only the values changed are saved.
const RowEditDialog = ({
  table,
  row,
  onClose,
  onSaved,
}: {
  table: TableMeta;
  row: DataRow | null;
  onClose: () => void;
  onSaved: () => void;
}) => {
  const { handleError } = useApiError();
  const confirm = useConfirm();
  const [values, setValues] = useState<Record<string, string>>({});

  const initial = useMemo(() => {
    const start: Record<string, string> = {};
    if (!row) return start;
    for (const column of table.columns) {
      start[column.name] = toFieldText(column, row[column.name]);
    }
    return start;
  }, [row, table]);

  useEffect(() => setValues(initial), [initial]);

  const changed = table.columns.filter(
    (column) => column.editable && values[column.name] !== initial[column.name],
  );

  const update = trpc.developerMutation.updateRows.useMutation();

  const save = async () => {
    if (!row || changed.length === 0) return;
    const ok = await confirm(
      saveConfirmation(
        `${table.label} #${row.id}`,
        `${changed.length} ${changed.length === 1 ? "value changes" : "values change"}: ${changed.map((column) => column.name).join(", ")}.`,
      ),
    );
    if (!ok) return;
    try {
      await update.mutateAsync({
        table: table.name,
        selection: { ids: [row.id] },
        changes: Object.fromEntries(
          changed.map((column) => [
            column.name,
            fromFieldText(column, values[column.name] ?? ""),
          ]),
        ),
      });
      toast.success("Row saved");
      onSaved();
      onClose();
    } catch (error) {
      handleError(error);
    }
  };

  const copyJson = async () => {
    if (!row) return;
    await navigator.clipboard.writeText(JSON.stringify(row, null, 2));
    toast.success("Row copied as JSON");
  };

  return (
    <DialogWindow
      open={!!row}
      setOpen={(open) => !open && onClose()}
      size='lg'
      title={row ? `${table.label} #${row.id}` : ""}
      description={`Edit the row in ${table.name}. Grey columns are kept by the database.`}>
      {row && (
        <div className='space-y-4'>
          <div className='grid gap-3 sm:grid-cols-2'>
            {table.columns.map((column) => {
              const id = `row-${column.name}`;
              const isWide = column.kind === "json" || column.kind === "text";
              return (
                <div
                  key={column.name}
                  className={isWide ? "sm:col-span-2" : undefined}>
                  <Label
                    htmlFor={id}
                    className='mb-1 flex items-center gap-1.5 font-mono text-xs text-gray-600'>
                    {column.name}
                    <span className='font-sans text-[10px] font-normal text-gray-400'>
                      {column.kind}
                      {column.references && ` → ${column.references}`}
                      {!column.nullable && " · required"}
                    </span>
                    {values[column.name] !== initial[column.name] && (
                      <span className='ml-auto size-1.5 rounded-full bg-amber-500' />
                    )}
                  </Label>
                  {column.editable ? (
                    <ValueInput
                      id={id}
                      column={column}
                      value={values[column.name] ?? ""}
                      onChange={(value) =>
                        setValues((current) => ({
                          ...current,
                          [column.name]: value,
                        }))
                      }
                    />
                  ) : (
                    <div className='flex h-9 items-center gap-1.5 truncate rounded-md border border-gray-100 bg-gray-50 px-3 text-sm text-gray-500'>
                      <Lock className='size-3 shrink-0' />
                      {cellText(row[column.name]) || "—"}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className='flex flex-wrap items-center justify-between gap-2 border-t pt-4'>
            <CustomButton
              text='Copy as JSON'
              variant='outline'
              Icon={Copy}
              onClick={copyJson}
            />
            <div className='flex gap-2'>
              <CustomButton
                text='Cancel'
                variant='outline'
                onClick={onClose}
              />
              <CustomButton
                text={
                  changed.length
                    ? `Save ${changed.length} ${changed.length === 1 ? "change" : "changes"}`
                    : "Save"
                }
                variant='primary'
                Icon={Save}
                onClick={save}
                loading={update.isPending}
                disabled={changed.length === 0}
              />
            </div>
          </div>
        </div>
      )}
    </DialogWindow>
  );
};

export default RowEditDialog;
