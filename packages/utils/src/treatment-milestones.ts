import { TPH_TARGET, ZERO_DAY_SAMPLE } from "./constants";

// How far a bioremediation site's soil treatment has come, read from its bio
// samples and oil zapping. Treatment passes three milestones in turn:
// - initial: the first bio sample is taken and oil zapper is applied;
// - intermediate: a sample shows the TPH down by half from that first one;
// - final: the latest sample's TPH is below the target, which also completes
//   the site.

export const TREATMENT_MILESTONE = {
  INITIAL: "initial",
  INTERMEDIATE: "intermediate",
  FINAL: "final",
} as const;

export type TreatmentMilestoneKey =
  (typeof TREATMENT_MILESTONE)[keyof typeof TREATMENT_MILESTONE];

// The share of the first sample's TPH a sample must reach for the
// intermediate milestone.
export const INTERMEDIATE_TPH_SHARE = 0.5;

export const TREATMENT_MILESTONE_INFO: Record<
  TreatmentMilestoneKey,
  { label: string; description: string }
> = {
  initial: {
    label: "Initial",
    description: "First bio sample and oil zapper application",
  },
  intermediate: {
    label: "Intermediate",
    description: `${INTERMEDIATE_TPH_SHARE * 100}% TPH reduction`,
  },
  final: {
    label: "Final",
    description: `TPH below the target of ${TPH_TARGET}`,
  },
};

// The fields read from a bio sample. Older rows have no sampling date, so
// they fall back to when they were added.
export interface MilestoneSample {
  tph_value: string | number;
  application_month: string | null;
  sampled_on?: Date | string | null;
  created_at: Date | string;
}

// The fields read from an oil zapping entry.
export interface MilestoneOilZapping {
  applied_on?: Date | string | null;
  created_at: Date | string;
}

export interface TreatmentMilestone {
  key: TreatmentMilestoneKey;
  label: string;
  description: string;
  reached: boolean;
  // When it was reached, if it was.
  reachedOn: Date | null;
}

export interface TreatmentProgress {
  milestones: TreatmentMilestone[];
  // The furthest milestone reached, or null before treatment starts.
  stage: TreatmentMilestoneKey | null;
  // The first sample's TPH, which the others are measured against.
  baselineTph: number | null;
  // The latest sample's TPH after the first, once there is one.
  latestTph: number | null;
  // How far the TPH has dropped from the baseline, 0 to 100.
  reductionPct: number | null;
  // How far the TPH has come from the baseline to the target, 0 to 100.
  progressPct: number | null;
}

const toDate = (value: Date | string) => new Date(value);

const sampleDate = (sample: MilestoneSample) =>
  toDate(sample.sampled_on ?? sample.created_at);

const zappingDate = (entry: MilestoneOilZapping) =>
  toDate(entry.applied_on ?? entry.created_at);

const clampPct = (value: number) => Math.min(100, Math.max(0, value));

const latestOf = (dates: Date[]) =>
  new Date(Math.max(...dates.map((date) => date.getTime())));

export const treatmentProgress = (
  samples: MilestoneSample[],
  oilZapping: MilestoneOilZapping[],
): TreatmentProgress => {
  const byDate = [...samples].sort(
    (a, b) => sampleDate(a).getTime() - sampleDate(b).getTime(),
  );
  // The zero day sample is the first; a site recorded without one starts
  // from its earliest sample.
  const first =
    byDate.find((sample) => sample.application_month === ZERO_DAY_SAMPLE) ??
    byDate[0];
  const readings = byDate.filter((sample) => sample !== first);
  const latest = readings[readings.length - 1];

  const baselineTph = first ? Number(first.tph_value) : null;
  const latestTph = latest ? Number(latest.tph_value) : null;

  const firstZapping = [...oilZapping].sort(
    (a, b) => zappingDate(a).getTime() - zappingDate(b).getTime(),
  )[0];
  const initialOn =
    first && firstZapping
      ? latestOf([sampleDate(first), zappingDate(firstZapping)])
      : null;

  const finalOn =
    latest && Number(latest.tph_value) < TPH_TARGET ? sampleDate(latest) : null;

  // Reaching the target counts as halving the TPH, even when the first
  // sample was too low for a sample to show half of it.
  const halved =
    baselineTph !== null && baselineTph > 0
      ? readings.find(
          (sample) =>
            Number(sample.tph_value) <= baselineTph * INTERMEDIATE_TPH_SHARE,
        )
      : undefined;
  const intermediateOn = halved ? sampleDate(halved) : finalOn;

  const reachedOn: Record<TreatmentMilestoneKey, Date | null> = {
    initial: initialOn,
    intermediate: intermediateOn,
    final: finalOn,
  };

  const milestones = Object.values(TREATMENT_MILESTONE).map((key) => ({
    key,
    ...TREATMENT_MILESTONE_INFO[key],
    reached: reachedOn[key] !== null,
    reachedOn: reachedOn[key],
  }));

  const stage =
    [...milestones].reverse().find((milestone) => milestone.reached)?.key ??
    null;

  const hasBoth = baselineTph !== null && latestTph !== null;
  const reductionPct =
    hasBoth && baselineTph > 0
      ? clampPct(((baselineTph - latestTph) / baselineTph) * 100)
      : null;
  const progressPct = !hasBoth
    ? null
    : baselineTph > TPH_TARGET
      ? clampPct(((baselineTph - latestTph) / (baselineTph - TPH_TARGET)) * 100)
      : latestTph < TPH_TARGET
        ? 100
        : 0;

  return {
    milestones,
    stage,
    baselineTph,
    latestTph,
    reductionPct,
    progressPct,
  };
};
