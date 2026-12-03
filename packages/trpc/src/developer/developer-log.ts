// Records what the developer tools do in the history, as the activity log's
// middleware does for the rest of the portal, so bulk changes and resets are
// never silent.
import { eq } from "drizzle-orm";
import { schema } from "@pkg/db";
import type { TrpcAuthenticatedContext } from "../context";
import type { ActivityChange } from "../activity/activities";

const { activityLogTable, userTable } = schema;

// The history's name for changes made with the developer tools.
export const DEVELOPER_ENTITY = "database";

export const logDeveloperAction = async (
  ctx: TrpcAuthenticatedContext,
  entry: {
    action: "created" | "updated" | "deleted";
    procedure: string;
    summary: string;
    // What was changed, such as a table's name.
    label: string | null;
    changes?: ActivityChange[];
  },
) => {
  try {
    const userId = Number(ctx.user.sub);
    const [user] = await ctx.db
      .select({ name: userTable.name })
      .from(userTable)
      .where(eq(userTable.id, userId))
      .limit(1);
    await ctx.db.insert(activityLogTable).values({
      user_id: user ? userId : null,
      user_name: user?.name ?? null,
      action: entry.action,
      entity: DEVELOPER_ENTITY,
      entity_id: null,
      entity_label: entry.label,
      work_order_id: null,
      summary: entry.summary,
      procedure: `developer.${entry.procedure}`,
      changes: entry.changes ?? [],
    });
  } catch (error) {
    console.error(`Developer log: recording ${entry.procedure} failed`, error);
  }
};
