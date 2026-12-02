import { inArray } from "drizzle-orm";
import { schema, type Database } from "@pkg/db";
import type { ActivityEntity } from "./activity-entities";

const { userTable, contractorTable } = schema;

type Input = Record<string, unknown> | undefined;

export type ActivityChange = schema.ActivityChangeRow;

export interface ActivityDef {
  action: "created" | "updated" | "deleted";
  entity: ActivityEntity;
  // What was done, as the history says it.
  summary: string;
  // The record changed, from the call's input. Records being added are found
  // in what the call sends back.
  id?: (input: Input) => unknown;
  // What else changed that the record's own row doesn't show, such as the
  // vendors given a job order.
  extra?: (db: Database, input: Input) => Promise<ActivityChange[]>;
}

const field =
  (key: string) =>
  (input: Input): unknown =>
    input?.[key];

const numbers = (value: unknown) =>
  Array.isArray(value)
    ? value.filter((item): item is number => typeof item === "number")
    : typeof value === "number"
      ? [value]
      : [];

const userNames = async (db: Database, ids: number[]) =>
  ids.length === 0
    ? []
    : (
        await db
          .select({ name: userTable.name })
          .from(userTable)
          .where(inArray(userTable.id, ids))
      ).map((row) => row.name);

const vendorNames = async (db: Database, ids: number[]) =>
  ids.length === 0
    ? []
    : (
        await db
          .select({ name: contractorTable.name })
          .from(contractorTable)
          .where(inArray(contractorTable.id, ids))
      ).map((row) => row.name);

const listed = (names: string[]) => (names.length ? names.join(", ") : null);

// Names the people or vendors a call gives a record.
const namesOf =
  (
    label: string,
    key: string,
    lookup: (db: Database, ids: number[]) => Promise<string[]>,
    { removed = false }: { removed?: boolean } = {},
  ) =>
  async (db: Database, input: Input): Promise<ActivityChange[]> => {
    const names = listed(await lookup(db, numbers(input?.[key])));
    return [
      {
        field: label,
        from: removed ? names : null,
        to: removed ? null : names,
      },
    ];
  };

// Every API call that changes something, by its path, and how the history
// records it. Calls not listed here, such as file uploads to SharePoint, are
// recorded with the record they belong to instead.
export const ACTIVITIES: Record<string, ActivityDef> = {
  // Main clients, clients and their contacts.
  "clientMutation.createParentClientWithContacts": {
    action: "created",
    entity: "parent_client",
    summary: "Added a main client",
  },
  "clientMutation.updateParentClientWithContacts": {
    action: "updated",
    entity: "parent_client",
    summary: "Edited a main client",
    id: field("parentClientId"),
  },
  "clientMutation.deleteParentClient": {
    action: "deleted",
    entity: "parent_client",
    summary: "Deleted a main client",
    id: field("parentClientId"),
  },
  "clientMutation.createClient": {
    action: "created",
    entity: "client",
    summary: "Added a client",
  },
  "clientMutation.createClientWithContacts": {
    action: "created",
    entity: "client",
    summary: "Added a client",
  },
  "clientMutation.updateClient": {
    action: "updated",
    entity: "client",
    summary: "Edited a client",
  },
  "clientMutation.updateClientWithContacts": {
    action: "updated",
    entity: "client",
    summary: "Edited a client",
    id: field("clientId"),
  },
  "clientMutation.deleteClient": {
    action: "deleted",
    entity: "client",
    summary: "Deleted a client",
    id: field("clientId"),
  },
  "clientMutation.createClientContact": {
    action: "created",
    entity: "client_contact",
    summary: "Added a client contact",
  },
  "clientMutation.updateClientContact": {
    action: "updated",
    entity: "client_contact",
    summary: "Edited a client contact",
  },
  "clientMutation.deleteClientContact": {
    action: "deleted",
    entity: "client_contact",
    summary: "Deleted a client contact",
    id: field("clientContactId"),
  },

  // Vendors.
  "contractorMutation.createContractor": {
    action: "created",
    entity: "vendor",
    summary: "Added a vendor",
  },
  "contractorMutation.updateContractor": {
    action: "updated",
    entity: "vendor",
    summary: "Edited a vendor",
  },
  "contractorMutation.deleteContractor": {
    action: "deleted",
    entity: "vendor",
    summary: "Deleted a vendor",
  },

  // Purchase orders and sub-contracts.
  "contractOrderMutation.createContractOrder": {
    action: "created",
    entity: "contract_order",
    summary: "Added an order",
  },
  "contractOrderMutation.updateContractOrder": {
    action: "updated",
    entity: "contract_order",
    summary: "Edited an order",
  },
  "contractOrderMutation.setCompletionDocuments": {
    action: "updated",
    entity: "contract_order",
    summary: "Changed an order's completion documents",
  },
  "contractOrderMutation.deleteContractOrder": {
    action: "deleted",
    entity: "contract_order",
    summary: "Deleted an order",
  },

  // Expenses.
  "expenseMutation.createExpense": {
    action: "created",
    entity: "expense",
    summary: "Recorded an expense",
  },
  "expenseMutation.createJobOrderExpenses": {
    action: "created",
    entity: "expense",
    summary: "Recorded a job order expense",
  },
  "expenseMutation.createOrderExpenses": {
    action: "created",
    entity: "expense",
    summary: "Recorded an order expense",
  },
  "expenseMutation.updateExpense": {
    action: "updated",
    entity: "expense",
    summary: "Edited an expense",
  },
  "expenseMutation.deleteExpense": {
    action: "deleted",
    entity: "expense",
    summary: "Deleted an expense",
  },

  // Job orders.
  "jobOrderMutation.createJobOrder": {
    action: "created",
    entity: "job_order",
    summary: "Added a job order",
  },
  "jobOrderMutation.updateJobOrder": {
    action: "updated",
    entity: "job_order",
    summary: "Edited a job order",
  },
  "jobOrderMutation.setJobOrderVendors": {
    action: "updated",
    entity: "job_order",
    summary: "Changed a job order's vendors",
    extra: namesOf("vendors", "contractor_ids", vendorNames),
  },
  "jobOrderMutation.setJobOrderCompletion": {
    action: "updated",
    entity: "job_order",
    summary: "Recorded the work done on a job order",
  },
  "jobOrderMutation.setJobOrderCertificates": {
    action: "updated",
    entity: "job_order",
    summary: "Changed a job order's completion certificates",
  },
  "jobOrderMutation.setJobOrderInvoices": {
    action: "updated",
    entity: "job_order",
    summary: "Changed a job order's invoices",
  },
  "jobOrderMutation.deleteJobOrder": {
    action: "deleted",
    entity: "job_order",
    summary: "Deleted a job order",
  },

  // Offices and their operators.
  "officeMutation.createOffice": {
    action: "created",
    entity: "office",
    summary: "Added an office",
  },
  "officeMutation.updateOffice": {
    action: "updated",
    entity: "office",
    summary: "Edited an office",
  },
  "officeMutation.assignUserToOffice": {
    action: "updated",
    entity: "office",
    summary: "Added an operator to an office",
    id: field("office_id"),
    extra: namesOf("operator", "user_id", userNames),
  },
  "officeMutation.removeUserFromOffice": {
    action: "updated",
    entity: "office",
    summary: "Removed an operator from an office",
    id: field("office_id"),
    extra: namesOf("operator", "user_id", userNames, { removed: true }),
  },

  // Proposals.
  "proposalMutation.createProposal": {
    action: "created",
    entity: "proposal",
    summary: "Added a proposal",
  },
  "proposalMutation.updateProposal": {
    action: "updated",
    entity: "proposal",
    summary: "Edited a proposal",
    id: field("proposal_id"),
  },
  "proposalMutation.approveProposal": {
    action: "updated",
    entity: "proposal",
    summary: "Approved a proposal",
    id: field("proposal_id"),
  },
  "proposalMutation.rejectProposal": {
    action: "updated",
    entity: "proposal",
    summary: "Rejected a proposal",
    id: field("proposal_id"),
  },

  // Restoration.
  "restorationMutation.setUpRestoration": {
    action: "created",
    entity: "work_order_site",
    summary: "Set up a work order's restoration",
  },

  // Sites.
  "siteMutation.createSite": {
    action: "created",
    entity: "site",
    summary: "Added a site",
  },
  "siteMutation.updateSite": {
    action: "updated",
    entity: "site",
    summary: "Edited a site",
    id: field("siteId"),
  },

  // Vendors on a work order site.
  "siteContractorMutation.addSiteContractor": {
    action: "updated",
    entity: "work_order_site",
    summary: "Gave a site's work to a vendor",
    id: field("work_order_site_id"),
    extra: namesOf("vendor", "contractor_id", vendorNames),
  },
  "siteContractorMutation.removeSiteContractor": {
    action: "updated",
    entity: "work_order_site",
    summary: "Took a site's work off a vendor",
    id: field("work_order_site_id"),
    extra: namesOf("vendor", "contractor_id", vendorNames, { removed: true }),
  },

  // Users.
  "userMutation.createUserByAdmin": {
    action: "created",
    entity: "user",
    summary: "Added a user",
  },
  "userMutation.updateUserByAdmin": {
    action: "updated",
    entity: "user",
    summary: "Edited a user",
  },

  // Work orders and their sites.
  "workOrderMutation.createWorkOrder": {
    action: "created",
    entity: "work_order",
    summary: "Added a work order",
  },
  "workOrderMutation.updateWorkOrder": {
    action: "updated",
    entity: "work_order",
    summary: "Edited a work order",
  },
  "workOrderMutation.updateScheduleOfRates": {
    action: "updated",
    entity: "work_order",
    summary: "Edited a work order's schedule of rates",
    id: field("work_order_id"),
  },
  "workOrderMutation.deleteWorkOrder": {
    action: "deleted",
    entity: "work_order",
    summary: "Deleted a work order",
  },
  "workOrderMutation.approveWorkOrder": {
    action: "updated",
    entity: "work_order",
    summary: "Approved a work order",
  },
  "workOrderMutation.setMobilizationCertificate": {
    action: "updated",
    entity: "work_order",
    summary: "Changed a work order's mobilization certificate",
  },
  "workOrderMutation.createWorkOrderSite": {
    action: "created",
    entity: "work_order_site",
    summary: "Added a site to a work order",
  },
  "workOrderMutation.updateWorkOrderSiteDates": {
    action: "updated",
    entity: "work_order_site",
    summary: "Changed a site's dates",
  },

  // A work order site's operators, uploads, documents and bioremediation.
  "workOrderSiteMutation.setWorkOrderSiteOperators": {
    action: "updated",
    entity: "work_order_site",
    summary: "Changed a site's operators",
    id: field("work_order_site_id"),
    extra: namesOf("operators", "user_ids", userNames),
  },
  "workOrderSiteMutation.createOperatorUpload": {
    action: "created",
    entity: "operator_upload",
    summary: "Uploaded an operator file",
  },
  "workOrderSiteMutation.deleteOperatorUpload": {
    action: "deleted",
    entity: "operator_upload",
    summary: "Deleted an operator file",
  },
  "workOrderSiteMutation.createMeasurementSheet": {
    action: "created",
    entity: "site_document",
    summary: "Uploaded a measurement sheet",
  },
  "workOrderSiteMutation.deleteMeasurementSheet": {
    action: "deleted",
    entity: "site_document",
    summary: "Deleted a measurement sheet",
  },
  "workOrderSiteMutation.updateSiteActivity": {
    action: "updated",
    entity: "site_activity",
    summary: "Edited a site activity",
  },
  "workOrderSiteMutation.deleteSiteActivity": {
    action: "deleted",
    entity: "site_activity",
    summary: "Deleted a site activity",
  },
  "workOrderSiteMutation.createSiteDocument": {
    action: "created",
    entity: "site_document",
    summary: "Uploaded a site document",
  },
  "workOrderSiteMutation.deleteSiteDocument": {
    action: "deleted",
    entity: "site_document",
    summary: "Deleted a site document",
  },
  "workOrderSiteMutation.saveContaminatedSoil": {
    action: "updated",
    entity: "work_order_site",
    summary: "Saved a site's contaminated soil",
    id: field("work_order_site_id"),
  },
  "workOrderSiteMutation.createBioSample": {
    action: "created",
    entity: "bio_sample",
    summary: "Recorded a bio sample",
  },
  "workOrderSiteMutation.deleteBioSample": {
    action: "deleted",
    entity: "bio_sample",
    summary: "Deleted a bio sample",
  },
  "workOrderSiteMutation.createOilZapping": {
    action: "created",
    entity: "oil_zapping",
    summary: "Recorded oil zapper applied",
  },
  "workOrderSiteMutation.deleteOilZapping": {
    action: "deleted",
    entity: "oil_zapping",
    summary: "Deleted an oil zapper application",
  },
  "workOrderSiteMutation.saveBioSamples": {
    action: "updated",
    entity: "work_order_site",
    summary: "Saved a site's bio samples",
    id: field("work_order_site_id"),
  },
  "workOrderSiteMutation.saveOilZapping": {
    action: "updated",
    entity: "work_order_site",
    summary: "Saved a site's oil zapper applications",
    id: field("work_order_site_id"),
  },
  "workOrderSiteMutation.saveBioremediationPhase": {
    action: "updated",
    entity: "work_order_site",
    summary: "Saved a site's bioremediation quantities",
    id: field("work_order_site_id"),
  },
};
