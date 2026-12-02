import { eq } from "drizzle-orm";
import type { MySqlColumn, MySqlTable } from "drizzle-orm/mysql-core";
import { schema, type Database } from "@pkg/db";

const {
  userTable,
  officeTable,
  siteTable,
  clientTable,
  parentClientTable,
  clientContactTable,
  contractorTable,
  proposalTable,
  workOrderTable,
  workOrderSiteTable,
  scheduleOfRatesTable,
  siteActivityTable,
  jobOrderTable,
  contractOrderTable,
  workOrderSiteExpenseTable,
  workOrderSiteOperatorUploadTable,
  workOrderSiteDocsTable,
  bioSampleTable,
  bioOilZappingTable,
} = schema;

type Row = Record<string, unknown>;

interface EntityDef {
  table: MySqlTable;
  id: MySqlColumn;
  // The record's code or name, to tell it apart in the history.
  label: (row: Row, db: Database) => Promise<string | null> | string | null;
  // The work order it belongs to, if any.
  workOrderId?: (row: Row, db: Database) => Promise<number | null>;
}

const text = (value: unknown) =>
  value === null || value === undefined || value === "" ? null : String(value);

// The work order of a work order site.
const workOrderOfSite = async (db: Database, workOrderSiteId: unknown) => {
  if (typeof workOrderSiteId !== "number") return null;
  const [row] = await db
    .select({ work_order_id: workOrderSiteTable.work_order_id })
    .from(workOrderSiteTable)
    .where(eq(workOrderSiteTable.id, workOrderSiteId))
    .limit(1);
  return row?.work_order_id ?? null;
};

const bySite = (row: Row, db: Database) =>
  workOrderOfSite(db, row.work_order_site_id);
const ownWorkOrder = async (row: Row) =>
  typeof row.work_order_id === "number" ? row.work_order_id : null;

// The kinds of record the history covers: their table, how each is named,
// and the work order each falls under.
export const ACTIVITY_ENTITIES = {
  user: { table: userTable, id: userTable.id, label: (row) => text(row.name) },
  office: {
    table: officeTable,
    id: officeTable.id,
    label: (row) => text(row.name),
  },
  site: { table: siteTable, id: siteTable.id, label: (row) => text(row.name) },
  client: {
    table: clientTable,
    id: clientTable.id,
    label: (row) => text(row.name),
  },
  parent_client: {
    table: parentClientTable,
    id: parentClientTable.id,
    label: (row) => text(row.name),
  },
  client_contact: {
    table: clientContactTable,
    id: clientContactTable.id,
    label: (row) => text(row.name),
  },
  vendor: {
    table: contractorTable,
    id: contractorTable.id,
    label: (row) => text(row.name),
  },
  proposal: {
    table: proposalTable,
    id: proposalTable.id,
    label: (row) => text(row.code),
  },
  work_order: {
    table: workOrderTable,
    id: workOrderTable.id,
    label: (row) => text(row.code),
    workOrderId: async (row) => (typeof row.id === "number" ? row.id : null),
  },
  work_order_site: {
    table: workOrderSiteTable,
    id: workOrderSiteTable.id,
    label: async (row, db) => {
      if (typeof row.site_id !== "number") return "Restoration";
      const [site] = await db
        .select({ name: siteTable.name })
        .from(siteTable)
        .where(eq(siteTable.id, row.site_id))
        .limit(1);
      return text(site?.name);
    },
    workOrderId: ownWorkOrder,
  },
  schedule_of_rates: {
    table: scheduleOfRatesTable,
    id: scheduleOfRatesTable.id,
    label: (row) => text(row.activity),
    workOrderId: ownWorkOrder,
  },
  site_activity: {
    table: siteActivityTable,
    id: siteActivityTable.id,
    label: (row) => text(row.activity),
    workOrderId: bySite,
  },
  job_order: {
    table: jobOrderTable,
    id: jobOrderTable.id,
    label: (row) =>
      [text(row.code), text(row.jo_number)].filter(Boolean).join(" · ") || null,
    workOrderId: bySite,
  },
  contract_order: {
    table: contractOrderTable,
    id: contractOrderTable.id,
    label: (row) => text(row.code),
    workOrderId: ownWorkOrder,
  },
  expense: {
    table: workOrderSiteExpenseTable,
    id: workOrderSiteExpenseTable.id,
    label: (row) =>
      text(row.description) ??
      (row.amount != null
        ? `₹${Number(row.amount).toLocaleString("en-IN")}`
        : null),
    workOrderId: bySite,
  },
  operator_upload: {
    table: workOrderSiteOperatorUploadTable,
    id: workOrderSiteOperatorUploadTable.id,
    label: (row) => text(row.code),
    workOrderId: bySite,
  },
  site_document: {
    table: workOrderSiteDocsTable,
    id: workOrderSiteDocsTable.id,
    label: (row) => text(row.type)?.replace(/_/g, " ") ?? null,
    workOrderId: bySite,
  },
  bio_sample: {
    table: bioSampleTable,
    id: bioSampleTable.id,
    label: (row) => text(row.application_month),
    workOrderId: bySite,
  },
  oil_zapping: {
    table: bioOilZappingTable,
    id: bioOilZappingTable.id,
    label: (row) =>
      row.estimated_quantity != null ? `${row.estimated_quantity} kg` : null,
    workOrderId: bySite,
  },
} satisfies Record<string, EntityDef>;

export type ActivityEntity = keyof typeof ACTIVITY_ENTITIES;

// A record as it is now, or undefined once it is gone.
export const readRecord = async (
  db: Database,
  entity: ActivityEntity,
  id: number,
): Promise<Row | undefined> => {
  const def: EntityDef = ACTIVITY_ENTITIES[entity];
  const [row] = await db
    .select()
    .from(def.table)
    .where(eq(def.id, id))
    .limit(1);
  return row as Row | undefined;
};

// How a record is named and the work order it falls under.
export const describeRecord = async (
  db: Database,
  entity: ActivityEntity,
  row: Row,
) => {
  const def: EntityDef = ACTIVITY_ENTITIES[entity];
  const [label, workOrderId] = await Promise.all([
    def.label(row, db),
    def.workOrderId ? def.workOrderId(row, db) : Promise.resolve(null),
  ]);
  return { label: label?.slice(0, 255) ?? null, workOrderId };
};
