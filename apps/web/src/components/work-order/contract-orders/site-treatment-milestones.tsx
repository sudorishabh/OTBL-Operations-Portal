"use client";
import React from "react";
import { format } from "date-fns";
import { Check, MapPin } from "lucide-react";
import {
  constants,
  treatmentProgress,
  TREATMENT_MILESTONE_INFO,
  type TreatmentMilestone,
  type TreatmentMilestoneKey,
} from "@pkg/utils";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import RecordCode from "@/components/shared/record-code";

const { TPH_TARGET, WO_UNITS } = constants;

interface Props {
  woSiteId: number;
  siteName: string | null;
  siteCode?: string | null;
  className?: string;
}

const formatNumber = (value: number) =>
  new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(value);

// The site's figures across the top: where the TPH started, where it is now,
// how far it has dropped, and how much soil is being treated.
const Figure = ({
  label,
  value,
  unit,
}: {
  label: string;
  value: string | null;
  unit?: string;
}) => (
  <div className='min-w-0'>
    <dt className='text-[11px] text-gray-400'>{label}</dt>
    <dd className='truncate text-[13px] font-semibold tabular-nums text-gray-900'>
      {value ?? <span className='font-normal text-gray-400'>-</span>}
      {value !== null && unit && (
        <span className='text-[11px] font-normal text-gray-400'> {unit}</span>
      )}
    </dd>
  </div>
);

// One milestone: a tick once reached, with the day it was, the current stage
// picked out.
const MilestoneStep = ({
  milestone,
  index,
  isCurrent,
}: {
  milestone: TreatmentMilestone;
  index: number;
  isCurrent: boolean;
}) => (
  <li
    className={cn(
      "flex min-w-0 flex-1 items-start gap-2.5 rounded-lg border p-3",
      isCurrent
        ? "border-emerald-200 bg-emerald-50/60"
        : "border-gray-200 bg-white",
    )}>
    <span
      className={cn(
        "flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold",
        milestone.reached
          ? "bg-emerald-500 text-white"
          : "bg-gray-100 text-gray-500 ring-1 ring-inset ring-gray-200",
      )}>
      {milestone.reached ? <Check className='size-3.5' /> : index + 1}
    </span>
    <div className='min-w-0'>
      <p className='flex flex-wrap items-center gap-x-1.5 text-xs font-semibold text-gray-800'>
        {milestone.label}
        {isCurrent && (
          <span className='rounded-full bg-emerald-100 px-1.5 py-px text-[10px] font-medium text-emerald-700'>
            Current stage
          </span>
        )}
      </p>
      <p className='text-[11px] text-gray-500'>{milestone.description}</p>
      <p
        className={cn(
          "mt-1 text-[11px]",
          milestone.reached ? "text-emerald-700" : "text-gray-400",
        )}>
        {milestone.reachedOn
          ? `Reached ${format(milestone.reachedOn, "d MMM yyyy")}`
          : "Pending"}
      </p>
    </div>
  </li>
);

const StageBadge = ({ stage }: { stage: TreatmentMilestoneKey | null }) => (
  <span
    className={cn(
      "inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset",
      stage
        ? "bg-emerald-50 text-emerald-700 ring-emerald-200"
        : "bg-gray-50 text-gray-600 ring-gray-200",
    )}>
    {stage ? `${TREATMENT_MILESTONE_INFO[stage].label} stage` : "Not started"}
  </span>
);

// How far one site's soil treatment has come under its bundled sub-contract:
// the stage it is at, its TPH against the first sample and the target, and
// each milestone.
const SiteTreatmentMilestones = ({
  woSiteId,
  siteName,
  siteCode,
  className,
}: Props) => {
  const bioremediationDataQuery =
    trpc.workOrderSiteQuery.getBioremediationData.useQuery(
      { work_order_site_id: woSiteId },
      { enabled: !!woSiteId },
    );
  const data = bioremediationDataQuery.data;
  if (!data) return null;

  const progress = treatmentProgress(data.bioSamples, data.oilZapping);
  const estimate = data.contaminatedSoil.find(
    (row: { type: string }) => row.type === "estimate_sub-wo",
  );
  const soilQuantity = estimate ? Number(estimate.estimated_quantity) : null;

  return (
    <section className={cn("space-y-3", className)}>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <p className='flex min-w-0 items-center gap-1.5 text-sm font-semibold text-gray-900'>
          <MapPin className='size-4 shrink-0 text-gray-400' />
          {siteCode && <RecordCode code={siteCode} />}
          <span className='truncate'>{siteName ?? "Site"}</span>
        </p>
        <StageBadge stage={progress.stage} />
      </div>

      <dl className='grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-4'>
        <Figure
          label='First sample TPH'
          value={
            progress.baselineTph !== null
              ? formatNumber(progress.baselineTph)
              : null
          }
        />
        <Figure
          label='Latest TPH'
          value={
            progress.latestTph !== null
              ? formatNumber(progress.latestTph)
              : null
          }
        />
        <Figure
          label='TPH reduction'
          value={
            progress.reductionPct !== null
              ? `${progress.reductionPct.toFixed(0)}%`
              : null
          }
        />
        <Figure
          label='Soil under treatment'
          value={soilQuantity !== null ? formatNumber(soilQuantity) : null}
          unit={WO_UNITS.MT}
        />
      </dl>

      <div className='flex items-center gap-2'>
        <div className='h-1.5 flex-1 overflow-hidden rounded-full bg-gray-100'>
          <div
            className='h-full rounded-full bg-emerald-500'
            style={{ width: `${progress.progressPct ?? 0}%` }}
          />
        </div>
        <span className='shrink-0 text-[11px] tabular-nums text-gray-500'>
          {progress.progressPct !== null
            ? `${progress.progressPct.toFixed(0)}% of the way to TPH below ${TPH_TARGET}`
            : "Needs a sample after the first"}
        </span>
      </div>

      <ol className='flex flex-col gap-2 md:flex-row'>
        {progress.milestones.map((milestone, index) => (
          <MilestoneStep
            key={milestone.key}
            milestone={milestone}
            index={index}
            isCurrent={milestone.key === progress.stage}
          />
        ))}
      </ol>
    </section>
  );
};

export default SiteTreatmentMilestones;
