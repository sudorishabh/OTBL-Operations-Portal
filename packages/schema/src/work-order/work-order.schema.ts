import { z } from "zod";
import {
  agreementNumberValidator,
  documentsValidator,
  optionalDocumentsValidator,
  positiveIntValidator,
  longDescriptionValidator,
  searchQueryValidator,
  dateValidator,
} from "../validators";
import { createSiteSchema } from "../site/site.schema";
import { constants } from "@pkg/utils";

const { WO_ACTIVITIES, WO_PROCESS, allActivityOptions } = constants;

export const activityTypeEnum = z.enum(["insitu", "exsitu"]);

export const workOrderStatusEnum = z.enum(["pending", "completed"]);

export const processTypeEnum = z.enum(
  ["bioremediation", "restoration", "bioremediation_restoration"],
  { message: "Choose the work order's process" },
);

export const woActivityNameEnum = z.enum([
  "clean_soil_area",
  "lifting_oily_slush_or_recovery_of_oil",
  "excavation_oil_contaminated_soil",
  "transportation_contaminated_soil",
  "refilling_excavated_oil_contaminated_soil_land",
  "bioremediation_oil_contaminated_soil",
]);

export const woActivitySchema = z.object({
  name: woActivityNameEnum,
  unit: z.string(),
});

export const woActivitySchemaWithId = woActivitySchema.extend({
  schedule_of_rate_id: positiveIntValidator,
});

const transportationSlabSchema = z.object({
  quantity: z.number().min(0, "Quantity cannot be negative"),
  rate: z.number().min(0, "Rate cannot be negative"),
});

// Transported quantity and rate per distance slab (see TRANSPORT_SLABS).
export const transportationSlabsSchema = z.object({
  up_to_5_km: transportationSlabSchema,
  over_20_km: transportationSlabSchema,
  over_40_km: transportationSlabSchema,
});

export const scheduleOfRateSchema = z
  .object({
    activity: woActivitySchema,
    unit: z
      .string()
      .min(1, "Unit is required")
      .max(10, "Unit cannot exceed 10 characters"),
    estimated_quantity: z.number().gt(0, "Quantity must be greater than zero"),
    rc_unit_rate: z.number().gt(0, "Rate must be greater than zero"),
    gst_percentage: z.number().min(1, "Min 1%"),
    unit_rate_inc_gst: z.number().min(0, "Rate cannot be negative"),
    total_cost: z.number().min(0, "Total cost cannot be negative"),
    transportation_slabs: transportationSlabsSchema.optional(),
  })
  .superRefine((sor, ctx) => {
    const fixedUnit = allActivityOptions.find(
      (option) => option.value === sor.activity.name,
    )?.unit;
    if (fixedUnit && sor.unit !== fixedUnit) {
      ctx.addIssue({
        code: "custom",
        path: ["unit"],
        message: `Unit must be ${fixedUnit}`,
      });
    }

    if (sor.activity.name !== WO_ACTIVITIES.TRANSPORTATION_CONTAMINATED_SOIL) {
      return;
    }
    if (!sor.transportation_slabs) {
      ctx.addIssue({
        code: "custom",
        path: ["transportation_slabs"],
        message: "Enter the quantity and rate for each distance slab",
      });
      return;
    }
    const slabs = Object.values(sor.transportation_slabs);
    const totalQuantity = slabs.reduce((sum, slab) => sum + slab.quantity, 0);
    const totalRate = slabs.reduce((sum, slab) => sum + slab.rate, 0);
    if (Math.abs(totalQuantity - sor.estimated_quantity) > 0.005) {
      ctx.addIssue({
        code: "custom",
        path: ["estimated_quantity"],
        message: "Quantity must equal the sum of the distance slabs",
      });
    }
    if (Math.abs(totalRate - sor.rc_unit_rate) > 0.005) {
      ctx.addIssue({
        code: "custom",
        path: ["rc_unit_rate"],
        message: "RC rate must equal the sum of the distance slab rates",
      });
    }
  });

// The work order's own code isn't typed: the server numbers each new one.
// The purchase order code is the client's, typed as issued.
export const baseWorkOrderSchema = z.object({
  purchase_order_code: z
    .string({ message: "Purchase order code is required" })
    .trim()
    .min(1, "Purchase order code is required")
    .max(255, "Purchase order code cannot exceed 255 characters"),
  agreement_number: agreementNumberValidator,
  rate_contract_number: z
    .string({ message: "Rate contract number is required" })
    .trim()
    .min(1, "Rate contract number is required")
    .max(255, "Rate contract number cannot exceed 255 characters"),
  start_date: dateValidator,
  end_date: dateValidator,
  handing_over_date: dateValidator,
  documents: documentsValidator,
  process_type: processTypeEnum,
  description: longDescriptionValidator,
  area: z
    .string()
    .trim()
    .min(1, "Area is required")
    .max(255, "Area cannot exceed 255 characters"),
  remarks: z
    .string()
    .trim()
    .max(255, "Remarks cannot exceed 255 characters")
    .optional(),
  schedule_of_rates: z
    .array(scheduleOfRateSchema)
    .min(1, "At least one schedule of rate entry is required"),
});

const isBioremediationActivity = (name: string) =>
  allActivityOptions.some(
    (option) => option.value === name && option.isBioremediation,
  );

// Which activities a work order's schedule of rates holds is picked as its
// work needs them, within its process: each activity once and only the
// process's own, with the bioremediation activity its sites treat soil
// under, and at least one restoration activity when it restores land.
export const checkScheduleOfRatesActivities = (
  workOrder: {
    process_type?: string;
    schedule_of_rates?: { activity: { name: string } }[];
  },
  ctx: z.RefinementCtx,
) => {
  const names = (workOrder.schedule_of_rates ?? []).map(
    (row) => row.activity.name,
  );
  // An empty schedule of rates, or no process yet, is reported elsewhere.
  if (!workOrder.process_type || names.length === 0) return;

  const treatsSoil = workOrder.process_type !== WO_PROCESS.RESTORATION;
  const restoresLand = workOrder.process_type !== WO_PROCESS.BIOREMEDIATION;
  const issue = (message: string) =>
    ctx.addIssue({ code: "custom", path: ["schedule_of_rates"], message });

  if (
    names.some((name) =>
      isBioremediationActivity(name) ? !treatsSoil : !restoresLand,
    )
  ) {
    issue(
      "Only this process type's activities can be in its schedule of rates",
    );
  }
  if (new Set(names).size !== names.length) {
    issue("Each activity can be in the schedule of rates only once");
  }
  if (treatsSoil && !names.some(isBioremediationActivity)) {
    issue("Bioremediation needs its activity in the schedule of rates");
  }
  if (restoresLand && !names.some((name) => !isBioremediationActivity(name))) {
    issue("Pick at least one restoration activity");
  }
};

export const createWorkOrderSchema = baseWorkOrderSchema
  .extend({
    proposal_id: positiveIntValidator,
    client_id: positiveIntValidator,
  })
  .superRefine(checkScheduleOfRatesActivities);

// The process type and schedule of rates shape the work order's sites and
// restoration, so an edit covers only its details and documents.
export const updateWorkOrderSchema = baseWorkOrderSchema
  .omit({ process_type: true, schedule_of_rates: true })
  .extend({
    id: positiveIntValidator,
  })
  .refine(
    (data) => {
      if (data.start_date && data.end_date) {
        return data.end_date >= data.start_date;
      }
      return true;
    },
    {
      message: "End date must be on or after start date",
      path: ["end_date"],
    },
  );

// A correction to one schedule of rates row. Its activity, unit and GST stay;
// the rate including GST and the total are worked out again from these.
export const updateScheduleOfRateRowSchema = z.object({
  id: positiveIntValidator,
  estimated_quantity: z.number().gt(0, "Quantity must be greater than zero"),
  rc_unit_rate: z.number().gt(0, "Rate must be greater than zero"),
  transportation_slabs: transportationSlabsSchema.optional(),
});

export const updateScheduleOfRatesSchema = z.object({
  work_order_id: positiveIntValidator,
  rates: z
    .array(updateScheduleOfRateRowSchema)
    .min(1, "At least one schedule of rate entry is required"),
});

export const approveWorkOrderSchema = z.object({
  id: positiveIntValidator,
});

// The mobilization certificate is uploaded after the work order is created,
// so it is saved on its own; an empty list removes it.
export const setMobilizationCertificateSchema = z.object({
  id: positiveIntValidator,
  mobilization_documents: optionalDocumentsValidator,
});

export const deleteWorkOrderSchema = z.object({
  id: positiveIntValidator,
});

export const getWorkOrdersByClientSchema = z.object({
  client_id: positiveIntValidator,
});

export const getWorkOrdersByOfficeSchema = z.object({
  office_id: positiveIntValidator,
});

export const getWorkOrderSchema = z.object({
  id: positiveIntValidator,
  limit: z.number().min(1).max(100).default(10),
  page: z.number().min(1).default(1),
  search: z.string().optional(),
  sort_by: z.string().optional(),
  sort_order: z.string().optional(),
});

export const getAllWorkOrdersPaginatedSchema = z.object({
  page: z.number().min(1).default(1),
  limit: z.number().min(1).max(100).default(10),
  searchQuery: z.string().optional(),
  status: z.enum(["all", "pending", "completed"]).optional(),
  office_id: z.number().optional(),
  client_id: z.number().optional(),
  process_type: z
    .enum(["bioremediation", "restoration", "bioremediation_restoration"])
    .optional(),
  // ending_soonest orders by end date.
  workOrderOrder: z.enum(["latest", "oldest", "ending_soonest"]).optional(),
});

// A site can be added to a work order before its dates are known.
export const createWorkOrderSiteSchema = z
  .object({
    work_order_id: positiveIntValidator,
    client_id: positiveIntValidator,
    site_id: positiveIntValidator.optional(),
    date: dateValidator.nullable().optional(),
    end_date: dateValidator.nullable().optional(),
    selected_activities: z.array(woActivitySchemaWithId).optional(),
    new_site: createSiteSchema.optional(),
  })
  .refine(
    (data) => !data.date || !data.end_date || data.end_date >= data.date,
    {
      message: "End date must be on or after start date",
      path: ["end_date"],
    },
  );

// An admin's correction to the dates a work order site runs over.
export const updateWorkOrderSiteDatesSchema = z
  .object({
    id: positiveIntValidator,
    date: dateValidator,
    end_date: dateValidator,
  })
  .refine((data) => data.end_date >= data.date, {
    message: "End date must be on or after start date",
    path: ["end_date"],
  });
