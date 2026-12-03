import { alias } from "drizzle-orm/mysql-core";
import { schema } from "@pkg/db";
import type { TrpcContext } from "../context";

// The signed-in user's id, saved as the creator of each record they add.
export const creatorOf = (ctx: Pick<TrpcContext, "user">) =>
  ctx.user ? Number(ctx.user.sub) : null;

// The user who added a record, joined under its own name so a query can also
// join users for other reasons, such as a record's operators.
export const creatorTable = alias(schema.userTable, "creator");
