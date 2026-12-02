import type { TrpcContext } from "../context";

// The signed-in user's id, saved as the creator of each record they add.
export const creatorOf = (ctx: Pick<TrpcContext, "user">) =>
  ctx.user ? Number(ctx.user.sub) : null;
