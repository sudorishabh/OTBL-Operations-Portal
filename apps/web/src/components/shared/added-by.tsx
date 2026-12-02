"use client";
import React from "react";
import { format } from "date-fns";
import { UserRound } from "lucide-react";
import { cn } from "@/lib/utils";

interface Props {
  // The name of the user who added the record. Records added before creators
  // were kept have none.
  name?: string | null;
  // When it was added.
  at?: string | Date | null;
  // Shows the time as well as the day.
  withTime?: boolean;
  // Leaves out the icon, for tight rows.
  plain?: boolean;
  className?: string;
}

const toDate = (value: string | Date | null | undefined) => {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

// Who added a record and when, such as "Added by Priya Sharma · 2 Dec 2026".
const AddedBy = ({ name, at, withTime, plain, className }: Props) => {
  const date = toDate(at);
  if (!name && !date) return null;

  const when = date
    ? format(date, withTime ? "d MMM yyyy, h:mm a" : "d MMM yyyy")
    : null;

  return (
    <span
      className={cn(
        "inline-flex min-w-0 items-center gap-1 text-[11px] text-gray-400",
        className,
      )}
      title={date ? format(date, "d MMM yyyy, h:mm a") : undefined}>
      {!plain && <UserRound className='size-3 shrink-0' />}
      <span className='truncate'>
        Added
        {name && (
          <>
            {" by "}
            <span className='font-medium text-gray-500'>{name}</span>
          </>
        )}
        {when && (name ? ` · ${when}` : ` ${when}`)}
      </span>
    </span>
  );
};

export default AddedBy;
