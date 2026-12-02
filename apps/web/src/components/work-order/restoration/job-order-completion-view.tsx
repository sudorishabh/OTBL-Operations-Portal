"use client";
import React from "react";
import { format } from "date-fns";
import {
  CalendarCheck2,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  Factory,
  MapPin,
  Truck,
} from "lucide-react";
import { constants } from "@pkg/utils";
import { cn } from "@/lib/utils";
import type { JobOrder } from "./job-order-dialog";

const { JOB_ORDER_ACTIVITIES } = constants;

const formatDate = (value: string | Date | null | undefined) =>
  value ? format(new Date(value), "dd MMM yyyy") : null;

// A row answered "No", or left empty, records no work.
const isDone = (quantity: string | undefined) =>
  Boolean(quantity?.trim()) && !/^no\.?$/i.test(quantity!.trim());

const Fact = ({
  Icon,
  label,
  value,
}: {
  Icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string | null | undefined;
}) => (
  <div className='flex min-w-0 items-start gap-2.5'>
    <span className='flex size-7 shrink-0 items-center justify-center rounded-md bg-gray-100 text-gray-500'>
      <Icon className='size-3.5' />
    </span>
    <div className='min-w-0'>
      <dt className='text-[11px] text-gray-400'>{label}</dt>
      <dd
        className={cn(
          "truncate text-xs font-medium",
          value ? "text-gray-800" : "text-gray-400",
        )}
        title={value ?? undefined}>
        {value || "Not given"}
      </dd>
    </div>
  </div>
);

// The work a job order got done, as recorded for its work completion
// certificate, laid out to be read: when it was completed, where, and each
// activity done with its quantity and date. Rows with no work are left out.
const JobOrderCompletionView = ({ jobOrder }: { jobOrder: JobOrder }) => {
  const recorded = new Map(
    (jobOrder.completion_activities ?? []).map((row) => [row.key, row]),
  );
  const done = JOB_ORDER_ACTIVITIES.flatMap((activity) => {
    const row = recorded.get(activity.key);
    return row && isDone(row.quantity) ? [{ activity, row }] : [];
  });
  const completedOn = formatDate(jobOrder.completed_on);

  return (
    <div className='space-y-4 py-2'>
      <div className='overflow-hidden rounded-xl border border-emerald-100'>
        <div className='flex flex-wrap items-center justify-between gap-3 bg-gradient-to-br from-emerald-50 to-white px-4 py-4'>
          <div className='flex items-center gap-3'>
            <span className='flex size-10 items-center justify-center rounded-full bg-emerald-600 text-white shadow-sm'>
              <CalendarCheck2 className='size-5' />
            </span>
            <div>
              <p className='text-[11px] font-medium uppercase tracking-wide text-emerald-700'>
                Work completed on
              </p>
              <p className='text-lg font-semibold text-gray-900'>
                {completedOn ?? "Each activity's own date"}
              </p>
            </div>
          </div>
          <span className='inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-xs font-medium text-emerald-700 ring-1 ring-emerald-200'>
            <CheckCircle2 className='size-3.5' />
            {done.length} {done.length === 1 ? "activity" : "activities"} done
          </span>
        </div>
        <dl className='grid grid-cols-1 gap-x-4 gap-y-3 border-t border-emerald-100 bg-white px-4 py-3 sm:grid-cols-2'>
          <Fact
            Icon={Factory}
            label='Installation'
            value={jobOrder.installation_name}
          />
          <Fact
            Icon={MapPin}
            label='Location'
            value={jobOrder.location}
          />
          <Fact
            Icon={CalendarDays}
            label='Job order date'
            value={formatDate(jobOrder.start_date)}
          />
          <Fact
            Icon={Truck}
            label='Mobilization'
            value={formatDate(jobOrder.mobilization_date) ?? "Not applicable"}
          />
        </dl>
      </div>

      <section className='space-y-2'>
        <h3 className='flex items-center gap-1.5 text-sm font-semibold text-gray-900'>
          <ClipboardList className='size-4 text-gray-400' />
          Work done
        </h3>
        {done.length === 0 ? (
          <p className='rounded-lg border border-dashed border-gray-200 px-3 py-6 text-center text-xs text-gray-400'>
            No activity has work recorded against it.
          </p>
        ) : (
          <ul className='divide-y divide-gray-100 overflow-hidden rounded-lg border border-gray-200'>
            {done.map(({ activity, row }) => {
              const unit = activity.completionUnit;
              const date = formatDate(row.completion_date);
              return (
                <li
                  key={activity.key}
                  className={cn(
                    "flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2.5",
                    activity.indent && "bg-gray-50/60 pl-8",
                  )}>
                  <p className='min-w-0 flex-1 text-xs leading-snug text-gray-700'>
                    {activity.completionLabel}
                  </p>
                  <div className='flex shrink-0 items-center gap-3'>
                    {date && (
                      <span className='text-[11px] text-gray-400'>{date}</span>
                    )}
                    {unit ? (
                      <span className='min-w-24 text-right text-sm font-semibold tabular-nums text-gray-900'>
                        {row.quantity}
                        <span className='ml-1 text-[11px] font-normal text-gray-500'>
                          {unit}
                        </span>
                      </span>
                    ) : (
                      <span className='inline-flex min-w-24 items-center justify-end gap-1 text-xs font-medium text-emerald-700'>
                        <CheckCircle2 className='size-3.5' />
                        Done
                      </span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
};

export default JobOrderCompletionView;
