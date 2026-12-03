// Keeps developers' accounts in developers' hands. Admins may add developers,
// as a new user or by giving someone the role, but once someone is a
// developer only a developer can change, sign out, remove or act as them.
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
  if (!USER_PATHS.has(ctx.path)) return;

  const body = (ctx.body ?? {}) as { userId?: unknown };
  let targetIsDeveloper = false;
  if (body.userId !== undefined && body.userId !== null) {
    const target = await ctx.context.internalAdapter.findUserById(
      String(body.userId),
    );
    targetIsDeveloper =
      (target as { role?: string } | null)?.role === ROLES.DEVELOPER;
  }

  if (!targetIsDeveloper) return;

  const session = await getSessionFromCtx(ctx);
  const callerRole = (session?.user as { role?: string } | undefined)?.role;
  if (callerRole === ROLES.DEVELOPER) return;

  refuse("Only a developer can change a developer's account.");
};
