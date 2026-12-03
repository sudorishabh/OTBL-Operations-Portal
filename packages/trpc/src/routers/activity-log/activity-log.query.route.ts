import {
  and,
  count,
  desc,
  eq,
  gte,
  isNotNull,
  like,
  lt,
  or,
} from "drizzle-orm";
import { z } from "zod";
import { schema } from "@pkg/db";
import { router } from "../../trpc";
import { adminProcedure } from "../../core";
import { fromDatabaseError } from "../../errors";
import { handleQuery } from "../../helper/typed-handler";
import { escapeLike } from "../../helper/escape-like";
import { buildPagination, pageOffset } from "../../helper/pagination";
import { ACTIVITY_ENTITIES } from "../../activity/activity-entities";
import { DEVELOPER_ENTITY } from "../../developer/developer-log";

const { activityLogTable, workOrderTable } = schema;

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use yyyy-MM-dd");
// Every kind of record, and changes made with the developer tools.
const entities: [string, ...string[]] = [
  DEVELOPER_ENTITY,
  ...Object.keys(ACTIVITY_ENTITIES),
];

const getActivitySchema = z.object({
  page: z.number().int().min(1).default(1),
  limit: z.number().int().min(1).max(100).default(25),
  // Matches the record's code or name, who made the change, or what it was.
  search: z.string().trim().max(100).optional(),
  entity: z.enum(entities).optional(),
  action: z.enum(["created", "updated", "deleted"]).optional(),
  user_id: z.number().int().positive().optional(),
  work_order_id: z.number().int().positive().optional(),
  // The first and last day to show, both included.
  from: day.optional(),
  to: day.optional(),
});

// The day after a yyyy-MM-dd day, so a range can include its last day.
const dayAfter = (value: string) => {
  const date = new Date(`${value}T00:00:00`);
  date.setDate(date.getDate() + 1);
  return date;
};

// The history of changes made in the app, for admins: newest first, a page
// at a time, narrowed by kind of record, action, person, work order and day.
export const activityLogQueryRouter = router({
  getActivity: adminProcedure.input(getActivitySchema).query(
    handleQuery(async ({ input, ctx }) => {
      const { page, limit, search, entity, action, user_id, from, to } = input;
      const term = search ? `%${escapeLike(search)}%` : null;
      const where = and(
        entity ? eq(activityLogTable.entity, entity) : undefined,
        action ? eq(activityLogTable.action, action) : undefined,
        user_id ? eq(activityLogTable.user_id, user_id) : undefined,
        input.work_order_id
          ? eq(activityLogTable.work_order_id, input.work_order_id)
          : undefined,
        from
          ? gte(activityLogTable.created_at, new Date(`${from}T00:00:00`))
          : undefined,
        to ? lt(activityLogTable.created_at, dayAfter(to)) : undefined,
        term
          ? or(
              like(activityLogTable.entity_label, term),
              like(activityLogTable.user_name, term),
              like(activityLogTable.summary, term),
              like(workOrderTable.code, term),
            )
          : undefined,
      );

      try {
        const offset = pageOffset(page, limit);
        const [entries, [totalRow]] = await Promise.all([
          ctx.db
            .select({
              id: activityLogTable.id,
              user_id: activityLogTable.user_id,
              user_name: activityLogTable.user_name,
              action: activityLogTable.action,
              entity: activityLogTable.entity,
              entity_id: activityLogTable.entity_id,
              entity_label: activityLogTable.entity_label,
              work_order_id: activityLogTable.work_order_id,
              work_order_code: workOrderTable.code,
              summary: activityLogTable.summary,
              changes: activityLogTable.changes,
              created_at: activityLogTable.created_at,
            })
            .from(activityLogTable)
            .leftJoin(
              workOrderTable,
              eq(activityLogTable.work_order_id, workOrderTable.id),
            )
            .where(where)
            .orderBy(
              desc(activityLogTable.created_at),
              desc(activityLogTable.id),
            )
            .limit(limit)
            .offset(offset),
          ctx.db
            .select({ count: count() })
            .from(activityLogTable)
            .leftJoin(
              workOrderTable,
              eq(activityLogTable.work_order_id, workOrderTable.id),
            )
            .where(where),
        ]);

        return {
          entries,
          pagination: buildPagination({
            page,
            limit,
            total: totalRow?.count ?? 0,
            shown: entries.length,
          }),
        };
      } catch (error) {
        throw fromDatabaseError(error, "Fetching the history of changes");
      }
    }),
  ),

  // The people who have made changes, to filter the history by.
  getActivityPeople: adminProcedure.query(
    handleQuery(async ({ ctx }) => {
      try {
        return await ctx.db
          .selectDistinct({
            id: activityLogTable.user_id,
            name: activityLogTable.user_name,
          })
          .from(activityLogTable)
          .where(isNotNull(activityLogTable.user_id))
          .orderBy(activityLogTable.user_name);
      } catch (error) {
        throw fromDatabaseError(error, "Fetching who made changes");
      }
    }),
  ),
});
