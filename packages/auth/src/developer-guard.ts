// Keeps developers' accounts in developers' hands. Admins manage accounts
// through Better Auth's admin API too, so it alone would let an admin make
// themselves or someone else a developer, or change, sign out or remove one.
import { APIError, getSessionFromCtx } from "better-auth/api";
import { constants } from "@pkg/utils";
import type { HookContext } from "./login-guard";

const { ROLES } = constants;

// The admin calls that act on one user, named by `userId` in the body.
const USER_PATHS = new Set([
  "/admin/set-role",
  "/admin/set-user-password",
  "/admin/update-user",
  "/admin/remove-user",
  "/admin/revoke-user-sessions",
  "/admin/ban-user",
  "/admin/unban-user",
  "/admin/impersonate-user",
]);

const refuse = (message: string) => {
  throw new APIError("FORBIDDEN", { message });
};

export const checkDeveloperAccounts = async (ctx: HookContext) => {
  const isCreate = ctx.path === "/admin/create-user";
  if (!isCreate && !USER_PATHS.has(ctx.path)) return;

  const body = (ctx.body ?? {}) as {
    role?: unknown;
    userId?: unknown;
    data?: { role?: unknown };
  };
  const newRole = body.role ?? body.data?.role;
  const roles = Array.isArray(newRole) ? newRole : [newRole];
  const givesDeveloper = roles.includes(ROLES.DEVELOPER);

  let targetIsDeveloper = false;
  if (!isCreate && body.userId !== undefined && body.userId !== null) {
    const target = await ctx.context.internalAdapter.findUserById(
      String(body.userId),
    );
    targetIsDeveloper =
      (target as { role?: string } | null)?.role === ROLES.DEVELOPER;
  }

  if (!givesDeveloper && !targetIsDeveloper) return;

  const session = await getSessionFromCtx(ctx);
  const callerRole = (session?.user as { role?: string } | undefined)?.role;
  if (callerRole === ROLES.DEVELOPER) return;

  refuse(
    givesDeveloper
      ? "Only a developer can make someone a developer."
      : "Only a developer can change a developer's account.",
  );
};
