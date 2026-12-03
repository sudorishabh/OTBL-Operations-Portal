import { constants } from "@pkg/utils";

const { ROLES } = constants;

export const formatJoinedAt = (value: Date | string | null | undefined) => {
  if (value == null) return "—";
  return new Date(value).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};

// How long ago someone joined: "3 days ago", "4 months ago".
export const timeSince = (value: Date | string | null | undefined) => {
  if (value == null) return null;
  const days = Math.floor(
    (Date.now() - new Date(value).getTime()) / (24 * 60 * 60 * 1000),
  );
  if (days < 1) return "today";
  const plural = (count: number, unit: string) =>
    `${count} ${unit}${count === 1 ? "" : "s"} ago`;
  if (days < 31) return plural(days, "day");
  if (days < 365) return plural(Math.floor(days / 30), "month");
  return plural(Math.floor(days / 365), "year");
};

// The first letters of a person's first and last names.
export const initialsOf = (name: string | null | undefined) => {
  const words = (name ?? "").trim().split(/\s+/).filter(Boolean);
  const first = words.at(0)?.charAt(0) ?? "";
  const last = words.length > 1 ? (words.at(-1)?.charAt(0) ?? "") : "";
  return `${first}${last}`.toUpperCase() || "?";
};

// "office_operator" reads "Office operator".
export const roleLabel = (role: string) => {
  const text = role.replace(/_/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
};

export interface RoleAccess {
  summary: string;
  can: string[];
  cannot: string[];
}

// What each role may do, in plain words, for the profile's access card.
export const ROLE_ACCESS: Record<string, RoleAccess> = {
  [ROLES.DEVELOPER]: {
    summary: "Everything an admin can do, plus the developer tools.",
    can: [
      "See and change every office, site, work order and vendor",
      "Add users, change roles and manage admins and developers",
      "Browse, edit, import and delete data in any table",
      "Reset tables, sign people out and view the portal as another user",
    ],
    cannot: [],
  },
  [ROLES.ADMIN]: {
    summary: "Full access to the portal's work and its people.",
    can: [
      "See and change every office, site, work order and vendor",
      "Add users, including admins and developers, and assign them to offices and sites",
      "Read the history of every change",
    ],
    cannot: ["Use the developer tools"],
  },
  [ROLES.OFFICE_OPERATOR]: {
    summary: "Runs the work of the offices you're assigned to.",
    can: [
      "Manage the sites and work orders of your offices",
      "Record expenses, activities and documents for them",
    ],
    cannot: [
      "Edit offices, their members or vendors",
      "Manage users or read the history",
    ],
  },
  [ROLES.SITE_OPERATOR]: {
    summary: "Works on the work order sites you're assigned to.",
    can: ["Record activities, expenses and documents on your sites"],
    cannot: [
      "See sites you aren't assigned to",
      "Manage vendors, users or offices",
    ],
  },
  [ROLES.VIEWER]: {
    summary: "Can look around the portal without changing anything.",
    can: ["View every work order, client, office, site and vendor"],
    cannot: ["Add, edit or delete anything"],
  },
};

// The rules a new password must meet, matching the server's.
export const PASSWORD_RULES: {
  label: string;
  test: (value: string) => boolean;
}[] = [
  {
    label: "8 to 128 characters",
    test: (v) => v.length >= 8 && v.length <= 128,
  },
  { label: "An uppercase letter", test: (v) => /[A-Z]/.test(v) },
  { label: "A lowercase letter", test: (v) => /[a-z]/.test(v) },
  { label: "A number", test: (v) => /[0-9]/.test(v) },
];
