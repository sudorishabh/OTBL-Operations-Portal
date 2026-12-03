import { ROLES } from "../constants";

// The portal's roles. What each may do is Better Auth's access control, in
// @pkg/auth/permissions.
export const USER_ROLES = ROLES;

export type UserRole = (typeof USER_ROLES)[keyof typeof USER_ROLES];

// Roles that run the whole portal: admins, and developers, who can do all an
// admin can.
export const FULL_CONTROL_ROLES: readonly UserRole[] = [
  USER_ROLES.DEVELOPER,
  USER_ROLES.ADMIN,
];

// Whether a role runs the whole portal, as an admin or a developer.
export const hasFullControl = (role: string | null | undefined): boolean =>
  role === USER_ROLES.ADMIN || role === USER_ROLES.DEVELOPER;

// Whether a role has the developer tools.
export const isDeveloperRole = (role: string | null | undefined): boolean =>
  role === USER_ROLES.DEVELOPER;
