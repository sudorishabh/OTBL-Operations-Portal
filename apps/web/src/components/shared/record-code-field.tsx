"use client";
import React from "react";
import { Hash, Lock } from "lucide-react";
import type { recordCodeTypes } from "@pkg/schema";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";

interface Props {
  // The kind of record the form adds or changes.
  kind: recordCodeTypes.CodedRecordKind;
  // The saved record's code, null while it loads. Left out when the form is
  // adding the record, which then shows the code it will get.
  code?: string | null;
  // A work order's code depends on the financial year it starts in.
  startDate?: Date | string | null;
  label?: string;
  className?: string;
}

// A form's read-only code field. A saved record shows its code. A record
// being added shows the code it will get, worked out again as it is saved,
// so it can get the one after when someone else adds one first.
const RecordCodeField = ({
  kind,
  code,
  startDate,
  label = "Code",
  className,
}: Props) => {
  const isSaved = code !== undefined;
  const startsOn = startDate ? new Date(startDate) : undefined;
  const nextCode = trpc.recordCodeQuery.getNextCode.useQuery(
    {
      kind,
      start_date:
        startsOn && !Number.isNaN(startsOn.getTime()) ? startsOn : undefined,
    },
    {
      enabled: !isSaved,
      // Others may have added records since it was last asked.
      refetchOnMount: "always",
      gcTime: 0,
    },
  );

  const shownCode = isSaved ? code : nextCode.data;

  return (
    <div className={cn("space-y-1", className)}>
      <span className='flex items-center gap-2 text-xs font-medium text-neutral-700'>
        <Hash className='size-3.5 text-neutral-400' />
        {label}
      </span>
      <div
        aria-live='polite'
        className='flex h-9 items-center gap-2 rounded-md border border-dashed border-gray-200 bg-gray-50 px-3'>
        <Lock className='size-3.5 shrink-0 text-gray-400' />
        {shownCode ? (
          <span className='truncate font-mono text-sm font-medium text-gray-800'>
            {shownCode}
          </span>
        ) : nextCode.isError ? (
          <span className='text-xs text-gray-500'>Given when it is saved</span>
        ) : (
          <span className='h-3.5 w-20 animate-pulse rounded bg-gray-200' />
        )}
        <span className='ml-auto shrink-0 text-[11px] text-gray-400'>
          Auto-generated
        </span>
      </div>
    </div>
  );
};

export default RecordCodeField;
