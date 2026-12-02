"use client";
import React, { useState } from "react";
import { format } from "date-fns";
import { CalendarDays, Info } from "lucide-react";
import {
  capitalFirstLetter,
  constants,
  jobOrderQuantity,
  type JobOrderActivityKey,
} from "@pkg/utils";
import { cn } from "@/lib/utils";
import { toDocuments } from "@/lib/documents";
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card";
import type { JobOrder } from "./job-order-dialog";
import { isJobOrderClosed, jobOrderPlace } from "./restoration-display";

const { JOB_ORDER_ACTIVITIES } = constants;

// The form's rows, named short enough for a narrow card.
const SHORT_LABELS: Record<JobOrderActivityKey, string> = {
  spill_cleaning: "Spill area cleaning",
  oily_slush_lifting: "Oily slush lifting",
  excavation: "Excavation",
  transportation: "Transportation",
  transportation_up_to_5_km: "Transport up to 5 KM",
  transportation_over_20_km: "Transport over 20 KM",
  transportation_over_40_km: "Transport over 40 KM, per km",
  refilling: "Refilling",
  bioremediation_volume: "Bioremediation (volume)",
  bioremediation_weight: "Bioremediation (weight)",
};

const formatDate = (value: string | Date | null | undefined) =>
  value ? format(new Date(value), "d MMM yyyy") : null;

// A quantity as written, with its unit when it is a measurement.
const withUnit = (quantity: string | undefined, unit: string) => {
  if (!quantity) return null;
  return jobOrderQuantity(quantity) !== null && unit
    ? `${quantity} ${unit}`
    : quantity;
};

// Where the job order stands: closed once a signed certificate is uploaded,
// and its work done saved before that.
const jobOrderStatus = (jobOrder: JobOrder) => {
  if (isJobOrderClosed(jobOrder)) {
    return {
      label: "Closed, certified complete",
      style: "bg-emerald-50 text-emerald-700 ring-emerald-200",
    };
  }
  if (jobOrder.completion_activities != null) {
    return {
      label: "Work done saved",
      style: "bg-amber-50 text-amber-700 ring-amber-200",
    };
  }
  return { label: "Open", style: "bg-gray-50 text-gray-600 ring-gray-200" };
};

// A label and its value on one line, in a Details list.
const Detail = ({
  label,
  value,
}: {
  label: string;
  value: React.ReactNode;
}) => (
  <>
    <dt className='text-gray-400'>{label}</dt>
    <dd className='min-w-0 break-words text-gray-800'>
      {value || <span className='text-gray-300'>—</span>}
    </dd>
  </>
);

const Details = ({ children }: { children: React.ReactNode }) => (
  <dl className='grid grid-cols-[8rem_1fr] gap-x-3 gap-y-1 text-xs'>
    {children}
  </dl>
);

const Section = ({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) => (
  <section className='border-t border-gray-100 px-4 py-2.5'>
    <h4 className='mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-gray-400'>
      {title}
    </h4>
    {children}
  </section>
);

// Everything on a job order: its form, contract, activities as ordered and as
// done, vendors, certificates and invoices.
const JobOrderDetails = ({ jobOrder }: { jobOrder: JobOrder }) => {
  const status = jobOrderStatus(jobOrder);
  const certificateCount = toDocuments(jobOrder.documents).length;
  const invoiceCount = toDocuments(jobOrder.invoices).length;
  const ordered = new Map(
    (jobOrder.activities ?? []).map((row) => [row.key, row.quantity]),
  );
  const done = new Map(
    (jobOrder.completion_activities ?? []).map((row) => [
      row.key,
      row.quantity,
    ]),
  );
  const activities = JOB_ORDER_ACTIVITIES.filter(
    (activity) => ordered.get(activity.key) || done.get(activity.key),
  );
  const rcNoa = [jobOrder.rc_noa_number, formatDate(jobOrder.rc_noa_date)]
    .filter(Boolean)
    .join(", ");

  return (
    <>
      <div className='px-4 py-3'>
        <div className='flex items-center justify-between gap-3'>
          <p className='font-mono text-xs font-semibold text-purple-700'>
            {jobOrder.jo_number}
            <span className='font-medium text-gray-400'>
              {" "}
              · {jobOrder.code}
            </span>
          </p>
          <span
            className={cn(
              "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset",
              status.style,
            )}>
            {status.label}
          </span>
        </div>
        {jobOrderPlace(jobOrder) && (
          <p className='mt-1 text-sm font-medium text-gray-900'>
            {jobOrderPlace(jobOrder)}
          </p>
        )}
        <p className='mt-0.5 flex items-center gap-1.5 text-xs text-gray-500'>
          <CalendarDays className='size-3.5 text-gray-400' />
          {formatDate(jobOrder.start_date)} – {formatDate(jobOrder.end_date)}
        </p>
        {jobOrder.description && (
          <p className='mt-1 whitespace-pre-wrap text-xs text-gray-500'>
            {jobOrder.description}
          </p>
        )}
      </div>

      <Section title='Job order'>
        <Details>
          <Detail
            label='Installation'
            value={jobOrder.installation_name}
          />
          <Detail
            label='Location'
            value={jobOrder.location}
          />
          <Detail
            label='Mobilization'
            value={formatDate(jobOrder.mobilization_date) ?? "Not applicable"}
          />
          <Detail
            label='Work completed on'
            value={formatDate(jobOrder.completed_on)}
          />
        </Details>
      </Section>

      <Section title='Contract'>
        <Details>
          <Detail
            label='Issuing office'
            value={jobOrder.issued_by}
          />
          <Detail
            label='RC NOA'
            value={rcNoa}
          />
          <Detail
            label='OLA number'
            value={jobOrder.ola_number}
          />
          <Detail
            label='PO number'
            value={jobOrder.po_number}
          />
        </Details>
      </Section>

      <Section title='Activities'>
        {activities.length === 0 ? (
          <p className='text-xs text-gray-400'>
            None written on the job order form.
          </p>
        ) : (
          <table className='w-full text-xs'>
            <thead>
              <tr className='text-left text-[11px] text-gray-400'>
                <th className='pb-1 font-medium'>Activity</th>
                <th className='pb-1 pl-2 text-right font-medium'>Ordered</th>
                <th className='pb-1 pl-2 text-right font-medium'>Done</th>
              </tr>
            </thead>
            <tbody className='divide-y divide-gray-100'>
              {activities.map((activity) => (
                <tr key={activity.key}>
                  <td className='py-0.5 text-gray-700'>
                    {SHORT_LABELS[activity.key]}
                  </td>
                  <td className='py-0.5 pl-2 text-right tabular-nums text-gray-800'>
                    {withUnit(ordered.get(activity.key), activity.unit) ?? (
                      <span className='text-gray-300'>—</span>
                    )}
                  </td>
                  <td className='py-0.5 pl-2 text-right tabular-nums text-gray-800'>
                    {withUnit(
                      done.get(activity.key),
                      activity.completionUnit,
                    ) ?? <span className='text-gray-300'>—</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>

      <Section title='Vendors and documents'>
        <Details>
          <Detail
            label='Vendors'
            value={jobOrder.vendors
              .map((vendor) => capitalFirstLetter(vendor.name))
              .join(", ")}
          />
          <Detail
            label='Signed certificates'
            value={
              certificateCount > 0
                ? `${certificateCount} uploaded`
                : "None uploaded"
            }
          />
          <Detail
            label='Invoices'
            value={
              invoiceCount > 0 ? `${invoiceCount} uploaded` : "None uploaded"
            }
          />
        </Details>
      </Section>
    </>
  );
};

// A job order's number as a chip that shows all of the job order on hover,
// or on a tap, as touch screens have no hover.
const JobOrderChip = ({ jobOrder }: { jobOrder: JobOrder }) => {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <HoverCard
      open={isOpen}
      onOpenChange={setIsOpen}
      openDelay={150}
      closeDelay={100}>
      <HoverCardTrigger asChild>
        <button
          type='button'
          onClick={() => setIsOpen(true)}
          aria-label={`Job order ${jobOrder.jo_number} details`}
          className='inline-flex shrink-0 cursor-default items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-semibold text-purple-700 ring-1 ring-inset ring-purple-200 transition-colors bg-purple-50 hover:bg-purple-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400 data-[state=open]:bg-purple-100'>
          {jobOrder.jo_number}
          <Info className='size-3 opacity-70' />
        </button>
      </HoverCardTrigger>
      <HoverCardContent
        side='bottom'
        align='start'
        collisionPadding={16}
        className='max-h-[min(32rem,var(--radix-hover-card-content-available-height))] w-[26rem] max-w-[calc(100vw-2rem)] overflow-y-auto p-0'>
        <JobOrderDetails jobOrder={jobOrder} />
      </HoverCardContent>
    </HoverCard>
  );
};

export default JobOrderChip;
