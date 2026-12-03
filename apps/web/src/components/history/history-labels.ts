import { format } from "date-fns";

// The kinds of record the history covers, named as the portal names them.
export const ENTITY_LABELS: Record<string, { one: string; many: string }> = {
  work_order: { one: "Work order", many: "Work orders" },
  work_order_site: { one: "Work order site", many: "Work order sites" },
  job_order: { one: "Job order", many: "Job orders" },
  contract_order: {
    one: "Order",
    many: "Purchase orders & sub-contracts",
  },
  expense: { one: "Expense", many: "Expenses" },
  proposal: { one: "Proposal", many: "Proposals" },
  client: { one: "Client", many: "Clients" },
  parent_client: { one: "Main client", many: "Main clients" },
  client_contact: { one: "Client contact", many: "Client contacts" },
  office: { one: "Office", many: "Offices" },
  site: { one: "Site", many: "Sites" },
  vendor: { one: "Vendor", many: "Vendors" },
  user: { one: "User", many: "Users" },
  operator_upload: { one: "Operator upload", many: "Operator uploads" },
  site_document: { one: "Site document", many: "Site documents" },
  site_activity: { one: "Site activity", many: "Site activities" },
  bio_sample: { one: "Bio sample", many: "Bio samples" },
  oil_zapping: { one: "Oil zapper application", many: "Oil zapper" },
  database: { one: "Developer tools", many: "Developer tools" },
};

export const entityName = (entity: string) =>
  ENTITY_LABELS[entity]?.one ?? entity.replace(/_/g, " ");

export type ActivityAction = "created" | "updated" | "deleted";

export const ACTION_LABELS: Record<
  ActivityAction,
  { label: string; tone: "green" | "sky" | "red" }
> = {
  created: { label: "Added", tone: "green" },
  updated: { label: "Edited", tone: "sky" },
  deleted: { label: "Deleted", tone: "red" },
};

// Field names the plain rule below would get wrong.
const FIELD_LABELS: Record<string, string> = {
  jo_number: "Job order number",
  gst_number: "GST number",
  pan_number: "PAN number",
  tph_value: "TPH",
  tph_document_url: "TPH document",
  isCompleted: "Completed",
  is_completed: "Completed",
  is_exceeded: "Over the estimate",
  rc_noa_number: "RC / NOA number",
  rc_noa_date: "RC / NOA date",
  ola_number: "OLA number",
  po_number: "PO number",
  purchase_order_code: "Purchase order code",
  contractor_id: "Vendor",
  contractor_ids: "Vendors",
  date: "Start date",
  pincode: "PIN code",
  transportation_km: "Transportation (km)",
  estimated_quantity: "Quantity",
  ids: "Rows",
  rows: "Rows deleted",
  tables: "Tables emptied",
  users: "Users removed",
};

// A column's name as words: "start_date" is "Start date", and a link to
// another record, such as "office_id", is named after it.
export const fieldLabel = (field: string) => {
  if (FIELD_LABELS[field]) return FIELD_LABELS[field];
  const words = field
    .replace(/_id$/, "")
    .replace(/_url$/, "")
    .replace(/_/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

const ISO_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;

// A stored value as it reads best: dates as dates, with the time only when
// there is one, yes or no for true or false, and record numbers marked.
export const formatValue = (field: string, value: string | null) => {
  if (value === null) return null;
  if (ISO_DATE.test(value)) {
    const date = new Date(value);
    const hasTime = date.getHours() !== 0 || date.getMinutes() !== 0;
    return format(date, hasTime ? "d MMM yyyy, h:mm a" : "d MMM yyyy");
  }
  if (value === "true") return "Yes";
  if (value === "false") return "No";
  if (/_id$/.test(field) && /^\d+$/.test(value)) return `Record #${value}`;
  return value;
};

// "Added a job order" reads "added a job order" after a name.
export const lowerFirst = (text: string) =>
  text.charAt(0).toLowerCase() + text.slice(1);

// A person's initials, for their avatar.
export const initials = (name: string | null) =>
  (name ?? "?")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join("") || "?";

// The page a record can be opened on, while it still exists.
export const recordHref = (entry: {
  action: string;
  entity: string;
  entity_id: number | null;
  entity_label: string | null;
  work_order_id: number | null;
}) => {
  const id = entry.entity_id;
  if (!id || entry.action === "deleted") return null;
  switch (entry.entity) {
    case "work_order":
      return `/dashboard/work-order/${id}`;
    case "work_order_site":
      if (!entry.work_order_id) return null;
      return entry.entity_label === "Restoration"
        ? `/dashboard/work-order/${entry.work_order_id}/restoration`
        : `/dashboard/work-order/${entry.work_order_id}/sites/${id}`;
    case "client":
      return `/dashboard/client/${id}`;
    case "office":
      return `/dashboard/office-site/${id}`;
    case "vendor":
      return `/dashboard/vendor/${id}`;
    default:
      return null;
  }
};
