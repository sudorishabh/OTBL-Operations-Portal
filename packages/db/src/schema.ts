import {
  mysqlTable,
  timestamp,
  varchar,
  boolean,
  int,
  decimal,
  text,
  tinyint,
  index,
  uniqueIndex,
  json,
  foreignKey,
} from "drizzle-orm/mysql-core";
import { constants } from "@pkg/utils";

// One uploaded SharePoint file in a record's `documents` list.
export type StoredDocumentRow = {
  url: string;
  id?: string | null;
  name?: string | null;
};

// Transported quantity and rate per distance slab on a transportation SOR row.
export type TransportationSlabsRow = Record<
  (typeof constants.TRANSPORT_SLABS)[number]["key"],
  { quantity: number; rate: number }
>;

// One row of a job order form's or completion certificate's activity table:
// the quantity as written on it (a measurement, yes, no or "To be assessed
// later"), and the date its work is due or was done, as yyyy-MM-dd.
export type JobOrderActivityRow = {
  key: (typeof constants.JOB_ORDER_ACTIVITIES)[number]["key"];
  quantity: string;
  completion_date: string | null;
};

const {
  ROLES,
  PROPOSAL_STATUS,
  WORK_ORDER_STATUS,
  CONTRACT_ORDER_TYPE,
} = constants;

// The user who added a record, kept when they are removed as unknown.
const createdBy = () =>
  int("created_by").references(() => userTable.id, { onDelete: "set null" });

export const userTable = mysqlTable(
  "users",
  {
    id: int("id").autoincrement().primaryKey(),
    // The user's own code, such as USR-0007, numbered as they are added.
    code: varchar("code", { length: 20 }).notNull().unique(),
    name: varchar("name", { length: 255 }).notNull(),
    email: varchar("email", { length: 320 }).notNull().unique(),
    // Better Auth's own fields. Passwords live in `accounts`; the portal
    // doesn't verify emails, ban users or show pictures, so these stay unused.
    email_verified: boolean("email_verified").notNull().default(false),
    image: varchar("image", { length: 500 }),
    banned: boolean("banned").default(false),
    ban_reason: text("ban_reason"),
    ban_expires: timestamp("ban_expires"),
    contact_number: varchar("contact_number", { length: 15 }),
    role: varchar("role", {
      length: 50,
      enum: [
        ROLES.DEVELOPER,
        ROLES.ADMIN,
        ROLES.OFFICE_OPERATOR,
        ROLES.SITE_OPERATOR,
        ROLES.VIEWER,
      ],
    })
      .notNull()
      .default(ROLES.OFFICE_OPERATOR),
    created_by: int("created_by"),
    created_at: timestamp("created_at").notNull().defaultNow(),
    updated_at: timestamp("updated_at").notNull().defaultNow().onUpdateNow(),
  },
  (table) => [
    index("name_idx").on(table.name),
    uniqueIndex("email_idx").on(table.email),
  ],
);

// A main client (e.g. ONGC) groups its branches, which are clients, and has
// the same details as one. Main clients added before they had details have
// none, so those columns are nullable here.
// A signed-in browser or device: Better Auth's session, found by the token in
// its cookie. It ends at `expires_at`, or when the user signs out.
export const sessionTable = mysqlTable(
  "sessions",
  {
    id: int("id").autoincrement().primaryKey(),
    token: varchar("token", { length: 255 }).notNull().unique(),
    expires_at: timestamp("expires_at").notNull(),
    ip_address: varchar("ip_address", { length: 64 }),
    user_agent: text("user_agent"),
    user_id: int("user_id")
      .notNull()
      .references(() => userTable.id, { onDelete: "cascade" }),
    // Set by Better Auth's admin plugin when a developer sees the portal as
    // someone else: the developer's user id.
    impersonated_by: int("impersonated_by"),
    created_at: timestamp("created_at").notNull().defaultNow(),
    updated_at: timestamp("updated_at").notNull().defaultNow().onUpdateNow(),
  },
  (table) => [index("sessions_user_id_idx").on(table.user_id)],
);

// How a user signs in. Every user has one `credential` account holding their
// password's hash, with their user id as `account_id`.
export const accountTable = mysqlTable(
  "accounts",
  {
    id: int("id").autoincrement().primaryKey(),
    account_id: varchar("account_id", { length: 255 }).notNull(),
    provider_id: varchar("provider_id", { length: 255 }).notNull(),
    user_id: int("user_id")
      .notNull()
      .references(() => userTable.id, { onDelete: "cascade" }),
    access_token: text("access_token"),
    refresh_token: text("refresh_token"),
    id_token: text("id_token"),
    access_token_expires_at: timestamp("access_token_expires_at"),
    refresh_token_expires_at: timestamp("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    created_at: timestamp("created_at").notNull().defaultNow(),
    updated_at: timestamp("updated_at").notNull().defaultNow().onUpdateNow(),
  },
  (table) => [index("accounts_user_id_idx").on(table.user_id)],
);

// Short-lived values Better Auth checks a request against, such as a
// password reset token.
export const verificationTable = mysqlTable(
  "verifications",
  {
    id: int("id").autoincrement().primaryKey(),
    identifier: varchar("identifier", { length: 255 }).notNull(),
    value: text("value").notNull(),
    expires_at: timestamp("expires_at").notNull(),
    created_at: timestamp("created_at").notNull().defaultNow(),
    updated_at: timestamp("updated_at").notNull().defaultNow().onUpdateNow(),
  },
  (table) => [index("verifications_identifier_idx").on(table.identifier)],
);

export const parentClientTable = mysqlTable("parent_clients", {
  id: int("id").autoincrement().primaryKey(),
  // The main client's own code, such as MCL-0002, numbered as it is added.
  code: varchar("code", { length: 20 }).notNull().unique(),
  name: varchar("name", { length: 255 }).notNull().unique(),
  address: varchar("address", { length: 255 }),
  state: varchar("state", { length: 255 }),
  city: varchar("city", { length: 255 }),
  pincode: varchar("pincode", { length: 10 }),
  gst_number: varchar("gst_number", { length: 15 }),
  contact_number: varchar("contact_number", { length: 15 }),
  email: varchar("email", { length: 320 }),
  created_by: createdBy(),
  created_at: timestamp("created_at").notNull().defaultNow(),
  updated_at: timestamp("updated_at").notNull().defaultNow().onUpdateNow(),
});

export const clientTable = mysqlTable("clients", {
  id: int("id").autoincrement().primaryKey(),
  // The client's own code, such as CLT-0014, numbered as it is added.
  code: varchar("code", { length: 20 }).notNull().unique(),
  parent_client_id: int("parent_client_id").references(
    () => parentClientTable.id,
    { onDelete: "set null" },
  ),
  name: varchar("name", { length: 255 }).notNull(),
  address: varchar("address", { length: 255 }).notNull(),
  state: varchar("state", { length: 255 }).notNull(),
  city: varchar("city", { length: 255 }).notNull(),
  pincode: varchar("pincode", { length: 10 }).notNull(),
  gst_number: varchar("gst_number", { length: 15 }).notNull(),
  contact_number: varchar("contact_number", {
    length: 15,
  }),
  email: varchar("email", { length: 320 }),
  created_by: createdBy(),
  created_at: timestamp("created_at").notNull().defaultNow(),
  updated_at: timestamp("updated_at").notNull().defaultNow().onUpdateNow(),
});

export const proposalTable = mysqlTable(
  "proposals",
  {
    id: int("id").autoincrement().primaryKey(),
    client_id: int("client_id")
      .notNull()
      .references(() => clientTable.id, { onDelete: "cascade" }),
    office_id: int("office_id")
      .notNull()
      .references(() => officeTable.id, { onDelete: "cascade" }),
    // The proposal's own code, such as PRP-0005, numbered as it is added.
    code: varchar("code", { length: 20 }).notNull().unique(),
    // The code typed for a proposal added before proposals were numbered.
    reference_number: varchar("reference_number", { length: 255 }),
    title: varchar("title", { length: 255 }).notNull(),
    document_key: varchar("document_key", { length: 255 }).notNull(),
    documents: json("documents").$type<StoredDocumentRow[]>(),
    description: text("description"),
    proposal_submission_date: timestamp("proposal_submission_date").notNull(),

    status: varchar("status", {
      length: 50,
      enum: [
        PROPOSAL_STATUS.APPROVED,
        PROPOSAL_STATUS.REJECTED,
        PROPOSAL_STATUS.PENDING,
      ],
    })
      .notNull()
      .default(PROPOSAL_STATUS.PENDING),
    created_by: int("created_by").references(() => userTable.id, {
      onDelete: "set null",
    }),
    created_at: timestamp("created_at").notNull().defaultNow(),
    updated_at: timestamp("updated_at").notNull().defaultNow().onUpdateNow(),
  },
  (table) => [
    index("proposal_client_idx").on(table.client_id),
    index("proposal_status_idx").on(table.status),
  ],
);
export const officeTable = mysqlTable(
  "offices",
  {
    id: int("id").autoincrement().primaryKey(),
    // The office's own code, such as OFF-0003, numbered as it is added.
    code: varchar("code", { length: 20 }).notNull().unique(),
    name: varchar("name", { length: 255 }).notNull(),
    address: varchar("address", { length: 255 }).notNull(),
    state: varchar("state", { length: 255 }).notNull(),
    city: varchar("city", { length: 255 }).notNull(),
    gst_number: varchar("gst_number", { length: 15 }).notNull(),
    pincode: varchar("pincode", { length: 10 }).notNull(),
    email: varchar("email", { length: 320 }).notNull(),
    created_by: createdBy(),
    created_at: timestamp("created_at").notNull().defaultNow(),
    updated_at: timestamp("updated_at").notNull().defaultNow().onUpdateNow(),
  },
  (table) => [
    index("name_idx").on(table.name),
    index("city_idx").on(table.city),
    index("state_idx").on(table.state),
  ],
);

export const siteTable = mysqlTable(
  "sites",
  {
    id: int("id").autoincrement().primaryKey(),
    // The site's own code, such as SITE-0042, numbered as it is added.
    code: varchar("code", { length: 20 }).notNull().unique(),
    name: varchar("name", { length: 255 }).notNull(),
    address: varchar("address", { length: 255 }).notNull(),
    state: varchar("state", { length: 255 }).notNull(),
    city: varchar("city", { length: 255 }).notNull(),
    pincode: varchar("pincode", { length: 10 }).notNull(),
    office_id: int("office_id")
      .notNull()
      .references(() => officeTable.id, { onDelete: "cascade" })
      .notNull(),
    created_by: createdBy(),
    created_at: timestamp("created_at").notNull().defaultNow(),
    updated_at: timestamp("updated_at").notNull().defaultNow().onUpdateNow(),
  },
  (table) => [
    index("site_name_idx").on(table.name),
    index("site_city_idx").on(table.city),
    index("site_state_idx").on(table.state),
    index("site_office_idx").on(table.office_id),
  ],
);

export const workOrderTable = mysqlTable(
  "work_orders",
  {
    id: int("id").autoincrement().primaryKey(),
    code: varchar("code", { length: 255 }).notNull().unique(),
    // What the code is made of: the financial year the work order starts in,
    // such as "2025-26", its serial number within that year, and its serial
    // number across all work orders.
    financial_year: varchar("financial_year", { length: 7 }).notNull(),
    fy_serial: int("fy_serial").notNull(),
    serial: int("serial").notNull().unique(),
    // The client's purchase order code, typed in when the work order is
    // created. Work orders numbered before it was asked for may have none.
    purchase_order_code: varchar("purchase_order_code", { length: 255 }),
    agreement_number: varchar("agreement_number", { length: 255 }).notNull(),
    rate_contract_number: varchar("rate_contract_number", {
      length: 255,
    }).notNull(),
    proposal_id: int("proposal_id")
      .notNull()
      .references(() => proposalTable.id, { onDelete: "cascade" }),
    client_id: int("client_id")
      .notNull()
      .references(() => clientTable.id, { onDelete: "cascade" }),
    office_id: int("office_id")
      .notNull()
      .references(() => officeTable.id, { onDelete: "cascade" }),
    start_date: timestamp("start_date").notNull(),
    end_date: timestamp("end_date").notNull(),
    handing_over_date: timestamp("handing_over_date").notNull(),
    document_key: varchar("document_key", { length: 255 }).notNull(),
    documents: json("documents").$type<StoredDocumentRow[]>(),
    // The mobilization certificate, uploaded once the work order is created,
    // which records the authorization to start work.
    mobilization_documents: json("mobilization_documents").$type<
      StoredDocumentRow[]
    >(),
    process_type: varchar("process_type", {
      length: 50,
    }).notNull(),
    description: text("description"),
    area: varchar("area", { length: 255 }).notNull(),
    remarks: varchar("remarks", { length: 255 }).notNull(),
    status: varchar("status", {
      length: 50,
      enum: [
        WORK_ORDER_STATUS.PENDING,
        WORK_ORDER_STATUS.COMPLETED,
      ],
    })
      .notNull()
      .default(WORK_ORDER_STATUS.PENDING),
    approved_at: timestamp("approved_at"),
    approved_by: int("approved_by").references(() => userTable.id, {
      onDelete: "set null",
    }),
    created_by: int("created_by").references(() => userTable.id, {
      onDelete: "set null",
    }),
    created_at: timestamp("created_at").notNull().defaultNow(),
    updated_at: timestamp("updated_at").notNull().defaultNow().onUpdateNow(),
  },
  (table) => [
    index("wo_client_idx").on(table.client_id),
    index("wo_office_idx").on(table.office_id),
    index("wo_status_idx").on(table.status),
    index("wo_dates_idx").on(table.start_date, table.end_date),
    index("wo_approved_at_idx").on(table.approved_at),
    uniqueIndex("wo_fy_serial_idx").on(table.financial_year, table.fy_serial),
    index("wo_po_code_idx").on(table.purchase_order_code),
  ],
);

export const scheduleOfRatesTable = mysqlTable("schedule_of_rates", {
  id: int("id").autoincrement().primaryKey(),
  work_order_id: int("work_order_id")
    .notNull()
    .references(() => workOrderTable.id, { onDelete: "cascade" }),
  activity: varchar("activity", { length: 255 }).notNull(),
  unit: varchar("unit", { length: 10 }).notNull(),
  estimated_quantity: decimal("estimated_quantity", {
    precision: 20,
    scale: 2,
  }).notNull(),
  rc_unit_rate: decimal("rc_unit_rate", {
    precision: 20,
    scale: 2,
  }).notNull(),
  gst_percentage: decimal("gst_percentage", {
    precision: 10,
    scale: 2,
  })
    .default("18")
    .notNull(),
  unit_rate_inc_gst: decimal("unit_rate_inc_gst", {
    precision: 20,
    scale: 2,
  }).notNull(),
  total_cost: decimal("total_cost", {
    precision: 20,
    scale: 2,
  }).notNull(),
  // Legacy distance; new transportation rows record their slabs instead.
  transportation_km: decimal("transportation_km", {
    precision: 10,
    scale: 2,
  }),
  transportation_slabs: json(
    "transportation_slabs",
  ).$type<TransportationSlabsRow>(),
  created_at: timestamp("created_at").notNull().defaultNow(),

  updated_at: timestamp("updated_at").notNull().defaultNow().onUpdateNow(),
});

// A contact person of either a branch/client (client_id) or a main client
// (parent_client_id); exactly one is set, which the API enforces.
export const clientContactTable = mysqlTable("client_contacts", {
  id: int("id").autoincrement().primaryKey(),
  client_id: int("client_id").references(() => clientTable.id, {
    onDelete: "cascade",
  }),
  parent_client_id: int("parent_client_id").references(
    () => parentClientTable.id,
    { onDelete: "cascade" },
  ),
  name: varchar("name", { length: 255 }).notNull(),
  designation: varchar("designation", { length: 255 }),
  contact_number: varchar("contact_number", {
    length: 15,
  }).notNull(),
  email: varchar("email", { length: 320 }).notNull(),
  contact_type: varchar("contact_type", { length: 255 }),
  created_at: timestamp("created_at").notNull().defaultNow(),
  updated_at: timestamp("updated_at").notNull().defaultNow().onUpdateNow(),
});

export const officeUserTable = mysqlTable(
  "office_users",
  {
    id: int("id").autoincrement().primaryKey(),
    user_id: int("user_id")
      .notNull()
      .references(() => userTable.id, { onDelete: "cascade" }),
    office_id: int("office_id")
      .notNull()
      .references(() => officeTable.id, { onDelete: "cascade" }),
    assigned_by: int("assigned_by").references(() => userTable.id, {
      onDelete: "set null",
    }),
    created_at: timestamp("created_at").notNull().defaultNow(),
    updated_at: timestamp("updated_at").notNull().defaultNow().onUpdateNow(),
  },
  (table) => [
    uniqueIndex("office_user_unique_idx").on(table.office_id, table.user_id),
    index("office_user_office_idx").on(table.office_id),
    index("office_user_user_idx").on(table.user_id),
  ],
);

export const workOrderSiteTable = mysqlTable(
  "work_order_sites",
  {
    id: int("id").autoincrement().primaryKey(),
    work_order_id: int("work_order_id")
      .notNull()
      .references(() => workOrderTable.id, { onDelete: "cascade" }),
    client_id: int("client_id")
      .notNull()
      .references(() => clientTable.id, { onDelete: "cascade" }),
    // Null for a work order's restoration row, which has no physical site.
    site_id: int("site_id").references(() => siteTable.id, {
      onDelete: "cascade",
    }),
    // Unset for a site added before its dates are known.
    date: timestamp("date"),
    end_date: timestamp("end_date"),
    process_type: varchar("process_type", {
      length: 50,
    }).notNull(),
    status: varchar("status", {
      length: 50,
      enum: [
        WORK_ORDER_STATUS.PENDING,
        WORK_ORDER_STATUS.COMPLETED,
      ],
    })
      .notNull()
      .default(WORK_ORDER_STATUS.PENDING),
    is_completed: boolean("isCompleted").notNull().default(false),
    created_by: createdBy(),
    created_at: timestamp("created_at").notNull().defaultNow(),
    updated_at: timestamp("updated_at").notNull().defaultNow().onUpdateNow(),
  },
  (table) => [
    uniqueIndex("wo_site_unique_idx").on(table.work_order_id, table.site_id),
    index("wo_site_work_order_idx").on(table.work_order_id),
    index("wo_site_site_idx").on(table.site_id),
    index("wo_site_status_idx").on(table.status),
  ],
);

export const workOrderSiteUserTable = mysqlTable(
  "work_order_site_users",
  {
    id: int("id").autoincrement().primaryKey(),
    work_order_site_id: int("work_order_site_id")
      .notNull()
      .references(() => workOrderSiteTable.id, { onDelete: "cascade" }),
    user_id: int("user_id")
      .notNull()
      .references(() => userTable.id, { onDelete: "cascade" }),
    created_at: timestamp("created_at").notNull().defaultNow(),
    updated_at: timestamp("updated_at").notNull().defaultNow().onUpdateNow(),
  },
  (table) => [
    uniqueIndex("wosu_wo_site_user_idx").on(
      table.work_order_site_id,
      table.user_id,
    ),
    index("wosu_user_idx").on(table.user_id),
  ],
);

export const workOrderSiteOperatorUploadTable = mysqlTable(
  "wo_site_oprtr_docs",
  {
    id: int("id").autoincrement().primaryKey(),
    work_order_site_id: int("work_order_site_id")
      .notNull()
      .references(() => workOrderSiteTable.id, { onDelete: "cascade" }),
    uploaded_by_user_id: int("uploaded_by_user_id")
      .notNull()
      .references(() => userTable.id, { onDelete: "cascade" }),
    // The upload's own code, such as UPL-0031, numbered as it is added.
    code: varchar("code", { length: 20 }).notNull().unique(),
    description: text("description").notNull(),
    file_name: varchar("file_name", { length: 512 }),
    document_url: text("document_url").notNull(),
    document_id: varchar("document_id", { length: 255 }),
    created_at: timestamp("created_at").notNull().defaultNow(),
    updated_at: timestamp("updated_at").notNull().defaultNow().onUpdateNow(),
  },
  (table) => [
    index("wosou_wo_site_idx").on(table.work_order_site_id),
    index("wosou_user_idx").on(table.uploaded_by_user_id),
  ],
);

export const siteActivityTable = mysqlTable("site_activity_items", {
  id: int("id").autoincrement().primaryKey(),
  work_order_site_id: int("work_order_site_id")
    .notNull()
    .references(() => workOrderSiteTable.id, { onDelete: "cascade" }),
  schedule_of_rates_id: int("schedule_of_rates_id")
    .notNull()
    .references(() => scheduleOfRatesTable.id, { onDelete: "cascade" }),
  activity: varchar("activity", { length: 255 }).notNull(),
  unit: varchar("unit", { length: 255 }).notNull(),
  created_at: timestamp("created_at").notNull().defaultNow(),
  updated_at: timestamp("updated_at").notNull().defaultNow().onUpdateNow(),
});

export const workOrderSiteDocsTable = mysqlTable("work_order_site_docs", {
  id: int("id").autoincrement().primaryKey(),
  work_order_site_id: int("work_order_site_id")
    .notNull()
    .references(() => workOrderSiteTable.id, { onDelete: "cascade" }),
  document_url: varchar("document_url", { length: 255 }).notNull(),
  document_id: varchar("document_id", { length: 255 }),

  type: varchar("type", {
    enum: [
      "estimate",
      "completion",
      "measurement_sheet",
      "completion_certificate",
      "mobilization",
    ],
    length: 255,
  }).notNull(),
  created_by: createdBy(),
  created_at: timestamp("created_at").notNull().defaultNow(),
  updated_at: timestamp("updated_at").notNull().defaultNow().onUpdateNow(),
});

export const bioremediationContSoilTable = mysqlTable("biorem_cont_soil", {
  id: int("id").autoincrement().primaryKey(),
  site_activity_id: int("site_activity_id").references(
    () => siteActivityTable.id,
    { onDelete: "cascade" },
  ),
  work_order_site_id: int("work_order_site_id")
    .notNull()
    .references(() => workOrderSiteTable.id, { onDelete: "cascade" }),
  estimated_quantity: decimal("estimated_quantity", {
    precision: 20,
    scale: 2,
  }).notNull(),
  amount: decimal("amount", { precision: 20, scale: 2 }),
  transportation_km: decimal("transportation_km", {
    precision: 10,
    scale: 2,
  }),
  // Planned oil zapper, in kg, for the estimated soil.
  oil_zapper_quantity: decimal("oil_zapper_quantity", {
    precision: 20,
    scale: 2,
  }),
  type: varchar("type", {
    enum: ["estimate_sub-wo", "completion"],
    length: 255,
  }).notNull(),
  created_by: createdBy(),
  created_at: timestamp("created_at").notNull().defaultNow(),
  updated_at: timestamp("updated_at").notNull().defaultNow().onUpdateNow(),
});

export const bioSampleTable = mysqlTable("bio_samples", {
  id: int("id").autoincrement().primaryKey(),
  site_activity_id: int("site_activity_id").references(
    () => siteActivityTable.id,
    { onDelete: "cascade" },
  ),
  work_order_site_id: int("work_order_site_id")
    .notNull()
    .references(() => workOrderSiteTable.id, { onDelete: "cascade" }),
  biorem_cont_soil_id: int("biorem_cont_soil_id").references(
    () => bioremediationContSoilTable.id,
    { onDelete: "cascade" },
  ),
  tph_document_url: varchar("tph_document_url", { length: 255 }).notNull(),
  documents: json("documents").$type<StoredDocumentRow[]>(),
  tph_value: decimal("tph_value", {
    precision: 10,
    scale: 2,
  }).notNull(),

  application_month: varchar("application_month", { length: 255 }).notNull(),
  // The day the sample was taken; older samples only have created_at.
  sampled_on: timestamp("sampled_on"),

  created_by: createdBy(),
  created_at: timestamp("created_at").notNull().defaultNow(),
  updated_at: timestamp("updated_at").notNull().defaultNow().onUpdateNow(),
});

export const bioOilZappingTable = mysqlTable("bio_oil_zapping", {
  id: int("id").autoincrement().primaryKey(),
  site_activity_id: int("site_activity_id").references(
    () => siteActivityTable.id,
    { onDelete: "cascade" },
  ),
  work_order_site_id: int("work_order_site_id")
    .notNull()
    .references(() => workOrderSiteTable.id, { onDelete: "cascade" }),
  bio_sample_id: int("bio_sample_id").references(() => bioSampleTable.id, {
    onDelete: "cascade",
  }),
  document_url: varchar("document_url", { length: 255 }),
  documents: json("documents").$type<StoredDocumentRow[]>(),
  estimated_quantity: decimal("estimated_quantity", {
    precision: 20,
    scale: 2,
  }),
  // The day the oil zapper was applied; older entries only have created_at.
  applied_on: timestamp("applied_on"),
  created_by: createdBy(),
  created_at: timestamp("created_at").notNull().defaultNow(),
  updated_at: timestamp("updated_at").notNull().defaultNow().onUpdateNow(),
});

// Vendors: the contractors work is ordered to, shared by every office.
export const contractorTable = mysqlTable(
  "contractors",
  {
    id: int("id").autoincrement().primaryKey(),
    // The vendor's own code, such as VEN-0012, so vendors with similar names
    // can be told apart and found.
    code: varchar("code", { length: 20 }).notNull().unique(),
    name: varchar("name", { length: 255 }).notNull(),
    contact_number: varchar("contact_number", { length: 15 }),
    email: varchar("email", { length: 320 }),
    address: varchar("address", { length: 500 }),
    // Lowercase, as offices' and sites' states are.
    state: varchar("state", { length: 100 }),
    gst_number: varchar("gst_number", { length: 15 }),
    pan_number: varchar("pan_number", { length: 10 }),
    created_by: createdBy(),
    created_at: timestamp("created_at").notNull().defaultNow(),
    updated_at: timestamp("updated_at").notNull().defaultNow().onUpdateNow(),
  },
  (table) => [
    index("contractor_name_idx").on(table.name),
  ],
);

// The vendors a work order site's work is ordered to; restoration and
// bioremediation sites can each have several.
export const workOrderSiteContractorTable = mysqlTable(
  "wo_site_contractors",
  {
    id: int("id").autoincrement().primaryKey(),
    work_order_site_id: int("work_order_site_id")
      .notNull()
      .references(() => workOrderSiteTable.id, { onDelete: "cascade" }),
    contractor_id: int("contractor_id")
      .notNull()
      .references(() => contractorTable.id, { onDelete: "cascade" }),
    assigned_by: int("assigned_by").references(() => userTable.id, {
      onDelete: "set null",
    }),
    created_at: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("wosc_wo_site_contractor_idx").on(
      table.work_order_site_id,
      table.contractor_id,
    ),
    index("wosc_contractor_idx").on(table.contractor_id),
  ],
);

// A job order under a work order's restoration. Restoration work is given out
// through job orders, each to one or more vendors, and each proven complete by
// its own certificate.
export const jobOrderTable = mysqlTable(
  "job_orders",
  {
    id: int("id").autoincrement().primaryKey(),
    // The work order's restoration row.
    work_order_site_id: int("work_order_site_id")
      .notNull()
      .references(() => workOrderSiteTable.id, { onDelete: "cascade" }),
    // The job order's own code, such as JOB-0004, numbered as it is added.
    // It is the portal's, apart from the job number the client gives it.
    code: varchar("code", { length: 20 }).notNull().unique(),
    jo_number: varchar("jo_number", { length: 255 }).notNull(),
    start_date: timestamp("start_date").notNull(),
    end_date: timestamp("end_date").notNull(),
    description: text("description"),
    // The client's job order form, issued by the installation manager. Older
    // job orders were saved without it.
    issued_by: varchar("issued_by", { length: 255 }),
    rc_noa_number: varchar("rc_noa_number", { length: 255 }),
    rc_noa_date: timestamp("rc_noa_date"),
    ola_number: varchar("ola_number", { length: 255 }),
    po_number: varchar("po_number", { length: 255 }),
    installation_name: varchar("installation_name", { length: 255 }),
    location: varchar("location", { length: 255 }),
    // Only for ex-situ bioremediation jobs.
    mobilization_date: timestamp("mobilization_date"),
    activities: json("activities").$type<JobOrderActivityRow[]>(),
    // The work as done, for the client's work completion certificate: the
    // actual quantities and dates, and the date the job was finished.
    completed_on: timestamp("completed_on"),
    completion_activities: json("completion_activities").$type<
      JobOrderActivityRow[]
    >(),
    // The job order's completion certificates.
    documents: json("documents").$type<StoredDocumentRow[]>(),
    // The invoices raised for the job order's work.
    invoices: json("invoices").$type<StoredDocumentRow[]>(),
    created_by: int("created_by").references(() => userTable.id, {
      onDelete: "set null",
    }),
    created_at: timestamp("created_at").notNull().defaultNow(),
    updated_at: timestamp("updated_at").notNull().defaultNow().onUpdateNow(),
  },
  (table) => [
    uniqueIndex("jo_wo_site_number_idx").on(
      table.work_order_site_id,
      table.jo_number,
    ),
  ],
);

// The vendors a job order is given to.
export const jobOrderContractorTable = mysqlTable(
  "job_order_contractors",
  {
    id: int("id").autoincrement().primaryKey(),
    job_order_id: int("job_order_id")
      .notNull()
      .references(() => jobOrderTable.id, { onDelete: "cascade" }),
    contractor_id: int("contractor_id")
      .notNull()
      .references(() => contractorTable.id, { onDelete: "cascade" }),
    created_at: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("joc_job_order_contractor_idx").on(
      table.job_order_id,
      table.contractor_id,
    ),
    index("joc_contractor_idx").on(table.contractor_id),
  ],
);

// A purchase order or sub-contract that bioremediation work is given out
// through. A purchase order buys oil zapper from one vendor for one or more
// sites, at its own rate; a sub-contract gives out work at one or more sites,
// whose expenses are recorded at each.
export const contractOrderTable = mysqlTable(
  "contract_orders",
  {
    id: int("id").autoincrement().primaryKey(),
    work_order_id: int("work_order_id")
      .notNull()
      .references(() => workOrderTable.id, { onDelete: "cascade" }),
    type: varchar("type", {
      length: 50,
      enum: [
        CONTRACT_ORDER_TYPE.PURCHASE_ORDER,
        CONTRACT_ORDER_TYPE.SUB_CONTRACT,
      ],
    }).notNull(),
    // The order's code, PO-0003 or SC-0003, numbered by type as it is added.
    code: varchar("code", { length: 20 }).notNull().unique(),
    // The number typed for an order added before orders had codes.
    order_number: varchar("order_number", { length: 255 }),
    order_date: timestamp("order_date").notNull(),
    description: text("description"),
    // A purchase order's cost: its rate per unit of oil zapper before GST,
    // the GST on it, and the vendor's invoice.
    unit_rate: decimal("unit_rate", { precision: 20, scale: 2 }),
    gst_percentage: decimal("gst_percentage", { precision: 10, scale: 2 }),
    invoice_number: varchar("invoice_number", { length: 100 }),
    // A sub-contract whose requirements each take one expense at the site,
    // with its total quantity, rather than one for each stretch of work.
    single_expense: tinyint("single_expense").notNull().default(0),
    // The order's own paperwork, and the completion documents uploaded once
    // its work is done.
    documents: json("documents").$type<StoredDocumentRow[]>(),
    completion_documents: json("completion_documents").$type<
      StoredDocumentRow[]
    >(),
    created_by: int("created_by").references(() => userTable.id, {
      onDelete: "set null",
    }),
    created_at: timestamp("created_at").notNull().defaultNow(),
    updated_at: timestamp("updated_at").notNull().defaultNow().onUpdateNow(),
  },
  (table) => [
    uniqueIndex("co_wo_type_number_idx").on(
      table.work_order_id,
      table.type,
      table.order_number,
    ),
  ],
);

// What a contract order requires at one of its sites, such as oil zapper or
// a JCB. A purchase order says how much oil zapper; a sub-contract sets the
// rate per unit, and the quantity is recorded with each expense at the site.
export const contractOrderItemTable = mysqlTable(
  "contract_order_items",
  {
    id: int("id").autoincrement().primaryKey(),
    contract_order_id: int("contract_order_id")
      .notNull()
      .references(() => contractOrderTable.id, { onDelete: "cascade" }),
    work_order_site_id: int("work_order_site_id")
      .notNull()
      .references(() => workOrderSiteTable.id, { onDelete: "cascade" }),
    item: varchar("item", { length: 100 }).notNull(),
    // Names the item when it is "other".
    description: varchar("description", { length: 255 }),
    // A purchase order's oil zapper for the site. Sub-contract requirements
    // added before they were rated may still carry one.
    quantity: decimal("quantity", { precision: 20, scale: 2 }),
    unit: varchar("unit", { length: 20 }).notNull(),
    // A sub-contract requirement's rate per unit, which prices its expenses.
    unit_rate: decimal("unit_rate", { precision: 20, scale: 2 }),
    created_at: timestamp("created_at").notNull().defaultNow(),
    updated_at: timestamp("updated_at").notNull().defaultNow().onUpdateNow(),
  },
  (table) => [
    index("coi_contract_order_idx").on(table.contract_order_id),
    index("coi_wo_site_idx").on(table.work_order_site_id),
  ],
);

// The vendors a contract order is given to.
export const contractOrderContractorTable = mysqlTable(
  "contract_order_contractors",
  {
    id: int("id").autoincrement().primaryKey(),
    contract_order_id: int("contract_order_id").notNull(),
    contractor_id: int("contractor_id")
      .notNull()
      .references(() => contractorTable.id, { onDelete: "cascade" }),
    created_at: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    // Named here, as the generated name is longer than MySQL allows.
    foreignKey({
      name: "coc_contract_order_fk",
      columns: [table.contract_order_id],
      foreignColumns: [contractOrderTable.id],
    }).onDelete("cascade"),
    uniqueIndex("coc_order_contractor_idx").on(
      table.contract_order_id,
      table.contractor_id,
    ),
    index("coc_contractor_idx").on(table.contractor_id),
  ],
);

export const workOrderSiteExpenseTable = mysqlTable(
  "wo_site_expenses",
  {
    id: int("id").autoincrement().primaryKey(),
    work_order_site_id: int("work_order_site_id")
      .notNull()
      .references(() => workOrderSiteTable.id, { onDelete: "cascade" }),
    contractor_id: int("contractor_id").references(() => contractorTable.id, {
      onDelete: "set null",
    }),
    // The contract order requirement the expense is spent on, if any.
    contract_order_item_id: int("contract_order_item_id"),
    // Recorded by its purchase order, from the order's rate, rather than at
    // the site. Kept in step with the order.
    from_order: tinyint("from_order").notNull().default(0),
    // The restoration job order the expense is spent on, if any.
    job_order_id: int("job_order_id").references(() => jobOrderTable.id, {
      onDelete: "set null",
    }),
    // What the expense was for, if given.
    description: varchar("description", { length: 500 }),
    amount: decimal("amount", { precision: 20, scale: 2 }).notNull(),
    // The days the expense covers; one day when they match.
    start_date: timestamp("start_date").notNull(),
    end_date: timestamp("end_date").notNull(),
    invoice_number: varchar("invoice_number", { length: 100 }),
    activity_key: varchar("activity_key", { length: 100 }),
    quantity: decimal("quantity", { precision: 20, scale: 4 }),
    is_exceeded: tinyint("is_exceeded").notNull().default(0),
    document_url: varchar("document_url", { length: 500 }),
    document_id: varchar("document_id", { length: 255 }),
    documents: json("documents").$type<StoredDocumentRow[]>(),
    created_by: int("created_by").references(() => userTable.id, {
      onDelete: "set null",
    }),
    created_at: timestamp("created_at").notNull().defaultNow(),
    updated_at: timestamp("updated_at").notNull().defaultNow().onUpdateNow(),
  },
  (table) => [
    index("expense_wo_site_idx").on(table.work_order_site_id),
    index("expense_contractor_idx").on(table.contractor_id),
    index("expense_contract_order_item_idx").on(table.contract_order_item_id),
    index("expense_job_order_idx").on(table.job_order_id),
    // Named here, as the generated name is longer than MySQL allows.
    foreignKey({
      name: "expense_contract_order_item_fk",
      columns: [table.contract_order_item_id],
      foreignColumns: [contractOrderItemTable.id],
    }).onDelete("set null"),
    index("expense_start_date_idx").on(table.start_date),
  ],
);

// One value an edit changed, or a deleted record's value, as text.
export type ActivityChangeRow = {
  field: string;
  from: string | null;
  to: string | null;
};

// Every change made in the app: who made it and when, what they did to which
// record, and for edits the values that changed. Rows stay when the record or
// the user is removed, so they keep the names as they were.
export const activityLogTable = mysqlTable(
  "activity_log",
  {
    id: int("id").autoincrement().primaryKey(),
    user_id: int("user_id").references(() => userTable.id, {
      onDelete: "set null",
    }),
    user_name: varchar("user_name", { length: 255 }),
    action: varchar("action", {
      length: 20,
      enum: ["created", "updated", "deleted"],
    }).notNull(),
    // The kind of record, such as work_order or job_order.
    entity: varchar("entity", { length: 50 }).notNull(),
    entity_id: int("entity_id"),
    // The record's code or name when the change was made.
    entity_label: varchar("entity_label", { length: 255 }),
    // The work order the record belongs to, if any.
    work_order_id: int("work_order_id"),
    // What was done, such as "Added a job order".
    summary: varchar("summary", { length: 255 }).notNull(),
    // The API call that made the change.
    procedure: varchar("procedure", { length: 120 }).notNull(),
    changes: json("changes").$type<ActivityChangeRow[]>(),
    created_at: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("activity_created_idx").on(table.created_at),
    index("activity_entity_idx").on(table.entity, table.entity_id),
    index("activity_user_idx").on(table.user_id),
    index("activity_work_order_idx").on(table.work_order_id),
  ],
);
