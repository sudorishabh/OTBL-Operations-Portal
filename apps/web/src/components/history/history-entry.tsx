"use client";
import React, { useState } from "react";
import Link from "next/link";
import { format } from "date-fns";
import { ChevronDown, FileText } from "lucide-react";
import { cn } from "@/lib/utils";
import { ListPill } from "@/components/shared/list-table";
import {
  ACTION_LABELS,
  entityName,
  fieldLabel,
  formatValue,
  initials,
  lowerFirst,
  recordHref,
  type ActivityAction,
} from "./history-labels";

export interface HistoryEntryData {
  id: number;
  user_id: number | null;
  user_name: string | null;
  action: ActivityAction;
  entity: string;
  entity_id: number | null;
  entity_label: string | null;
  work_order_id: number | null;
  work_order_code: string | null;
  summary: string;
  changes: { field: string; from: string | null; to: string | null }[] | null;
  created_at: string | Date;
}

const AVATAR_TONES = [
  "bg-emerald-100 text-emerald-800",
  "bg-sky-100 text-sky-800",
  "bg-amber-100 text-amber-800",
  "bg-violet-100 text-violet-800",
  "bg-rose-100 text-rose-800",
  "bg-teal-100 text-teal-800",
];

// The same person always gets the same colour.
const avatarTone = (userId: number | null) =>
  AVATAR_TONES[(userId ?? 0) % AVATAR_TONES.length];

const Value = ({ value }: { value: string | null }) =>
  value === null ? (
    <span className='text-gray-300'>—</span>
  ) : (
    <span className='break-words'>{value}</span>
  );

// The values a change set: before and after for an edit, what was entered
// for something added, and what was lost for something deleted.
const ChangesTable = ({ entry }: { entry: HistoryEntryData }) => {
  const changes = entry.changes ?? [];
  const showBefore = entry.action !== "created";
  const showAfter = entry.action !== "deleted";

  return (
    <div className='overflow-hidden rounded-md border border-gray-200'>
      <table className='w-full table-fixed text-xs'>
        <thead className='bg-gray-50 text-left text-[11px] font-medium text-gray-500'>
          <tr>
            <th className='w-1/4 px-3 py-1.5 font-medium'>Field</th>
            {showBefore && (
              <th className='px-3 py-1.5 font-medium'>
                {entry.action === "deleted" ? "Value" : "Before"}
              </th>
            )}
            {showAfter && (
              <th className='px-3 py-1.5 font-medium'>
                {entry.action === "created" ? "Value" : "After"}
              </th>
            )}
          </tr>
        </thead>
        <tbody className='divide-y divide-gray-100'>
          {changes.map((change, index) => (
            <tr
              key={`${change.field}-${index}`}
              className='align-top'>
              <td className='px-3 py-1.5 font-medium text-gray-600'>
                {fieldLabel(change.field)}
              </td>
              {showBefore && (
                <td
                  className={cn(
                    "px-3 py-1.5",
                    entry.action === "updated"
                      ? "text-red-700/80 line-through decoration-red-300"
                      : "text-gray-700",
                  )}>
                  <Value value={formatValue(change.field, change.from)} />
                </td>
              )}
              {showAfter && (
                <td
                  className={cn(
                    "px-3 py-1.5",
                    entry.action === "updated"
                      ? "text-emerald-800"
                      : "text-gray-700",
                  )}>
                  <Value value={formatValue(change.field, change.to)} />
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

// One change in the history: who did what to which record, under which work
// order, and when. Its changed values open below it.
const HistoryEntry = ({ entry }: { entry: HistoryEntryData }) => {
  const [isOpen, setIsOpen] = useState(false);
  const action = ACTION_LABELS[entry.action];
  const href = recordHref(entry);
  const changeCount = entry.changes?.length ?? 0;
  const at = new Date(entry.created_at);
  const label = entry.entity_label;

  return (
    <li className='px-4 py-3'>
      <div className='flex items-start gap-3'>
        <span
          className={cn(
            "flex size-8 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold",
            avatarTone(entry.user_id),
          )}
          title={entry.user_name ?? "Unknown user"}>
          {initials(entry.user_name)}
        </span>

        <div className='min-w-0 flex-1'>
          <p className='text-sm text-gray-700'>
            <span className='font-semibold text-gray-900'>
              {entry.user_name ?? "Someone"}
            </span>{" "}
            {lowerFirst(entry.summary)}
            {label && (
              <>
                {" "}
                {href ? (
                  <Link
                    href={href}
                    className='font-medium text-gray-900 hover:text-emerald-700 hover:underline'>
                    {label}
                  </Link>
                ) : (
                  <span className='font-medium text-gray-900'>{label}</span>
                )}
              </>
            )}
          </p>

          <div className='mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-gray-400'>
            <ListPill tone={action.tone}>{action.label}</ListPill>
            <span>{entityName(entry.entity)}</span>
            {entry.work_order_code && entry.entity !== "work_order" && (
              <>
                <span aria-hidden>·</span>
                <span className='inline-flex min-w-0 items-center gap-1'>
                  <FileText className='size-3 shrink-0' />
                  <Link
                    href={`/dashboard/work-order/${entry.work_order_id}`}
                    className='truncate font-mono hover:text-emerald-700 hover:underline'>
                    {entry.work_order_code}
                  </Link>
                </span>
              </>
            )}
            {changeCount > 0 && (
              <>
                <span aria-hidden>·</span>
                <button
                  type='button'
                  onClick={() => setIsOpen((open) => !open)}
                  aria-expanded={isOpen}
                  className='inline-flex cursor-pointer items-center gap-0.5 font-medium text-gray-500 hover:text-gray-800'>
                  {isOpen ? "Hide" : "Show"} {changeCount}{" "}
                  {entry.action === "updated"
                    ? changeCount === 1
                      ? "change"
                      : "changes"
                    : changeCount === 1
                      ? "value"
                      : "values"}
                  <ChevronDown
                    className={cn(
                      "size-3 transition-transform",
                      isOpen && "rotate-180",
                    )}
                  />
                </button>
              </>
            )}
          </div>

          {isOpen && changeCount > 0 && (
            <div className='mt-2'>
              <ChangesTable entry={entry} />
            </div>
          )}
        </div>

        <time
          dateTime={at.toISOString()}
          title={format(at, "d MMM yyyy, h:mm:ss a")}
          className='shrink-0 pt-0.5 text-xs tabular-nums text-gray-400'>
          {format(at, "h:mm a")}
        </time>
      </div>
    </li>
  );
};

export default HistoryEntry;
