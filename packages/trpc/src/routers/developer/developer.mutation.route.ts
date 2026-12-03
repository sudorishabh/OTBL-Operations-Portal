import { eq, inArray, lt, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { schema } from "@pkg/db";
import { constants } from "@pkg/utils";
import { router } from "../../trpc";
import { developerProcedure } from "../../core";
import { forbidden, fromDatabaseError, validationError } from "../../errors";
import { handleProtectedMutation } from "../../helper/typed-handler";
import { devTables, type DevTable } from "../../developer/developer-tables";
import {
  selectionWhere,
  tableOrThrow,
  toColumnChanges,
} from "../../developer/developer-data";
import { rowSelection, tableName } from "../../developer/developer-schemas";
import { logDeveloperAction } from "../../developer/developer-log";
import {
  importRows as importIntoTable,
  unknownColumns,
} from "../../developer/developer-import";
import type { TrpcAuthenticatedContext } from "../../context";
import type { Database } from "@pkg/db";

const { ROLES } = constants;
const { sessionTable, userTable, activityLogTable } = schema;

// What has to be typed to reset the whole portal.
export const RESET_EVERYTHING_PHRASE = "RESET EVERYTHING";

// Tables a full reset leaves alone: who can sign in, and the history when
// it is kept. Better Auth's own tables aren't in the developer tables.
const USERS_TABLE = "users";
const HISTORY_TABLE = "activity_log";

type Ctx = TrpcAuthenticatedContext;

const affectedRows = (result: unknown) => {
  const header = Array.isArray(result) ? result[0] : result;
  return Number((header as { affectedRows?: number })?.affectedRows ?? 0);
};

const plural = (count: number, one: string, many = `${one}s`) =>
  `${count} ${count === 1 ? one : many}`;

// The ids of the rows a selection means.
const selectedIds = async (db: Database, table: DevTable, selection: object) =>
  (
    await db
      .select({ id: table.id })
      .from(table.table)
      .where(selectionWhere(table, selection))
  ).map((row) => row.id as number);

// Signs the given users out everywhere, so a new role or a removal takes
// hold at once.
const signOut = (db: Database, userIds: number[]) =>
  userIds.length === 0
    ? Promise.resolve()
    : db.delete(sessionTable).where(inArray(sessionTable.user_id, userIds));

// The developer can't lock themselves out: their own account stays, keeps
// its role, and there is always a developer left.
const guardUsers = async (
  ctx: Ctx,
  ids: number[],
  change: "delete" | { role?: unknown },
) => {
  const self = Number(ctx.user.sub);
  if (change === "delete") {
    if (ids.includes(self)) {
      throw forbidden("delete your own account", {
        userMessage:
          "Your own account can't be deleted here. Untick it and try again.",
      });
    }
    return;
  }
  if (change.role === undefined) return;
  if (ids.includes(self) && change.role !== ROLES.DEVELOPER) {
    throw forbidden("change your own role", {
      userMessage:
        "You can't take the developer role from yourself. Untick your account.",
    });
  }
};

// Puts a table's numbering back to 1 once it is empty.
const restartNumbering = async (db: Database, table: DevTable) => {
  const [row] = await db
    .select({ total: sql<number>`count(*)` })
    .from(table.table);
  if (Number(row?.total ?? 0) === 0) {
    await db.execute(
      sql.raw(`alter table \`${table.name}\` auto_increment = 1`),
    );
  }
};

// The developer tools' changes: bulk edits and deletes, resetting a table
// or the whole portal, signing people out and clearing the history. Each is
// recorded in the history.
export const developerMutationRouter = router({
  // Sets the same values on every row picked, or every row matching.
  updateRows: developerProcedure
    .input(
      z.object({
        table: tableName,
        selection: rowSelection,
        changes: z.record(z.string(), z.unknown()),
      }),
    )
    .mutation(
      handleProtectedMutation(async ({ input, ctx }) => {
        const table = tableOrThrow(input.table);
        const set = toColumnChanges(table, input.changes);
        const ids = await selectedIds(ctx.db, table, input.selection);
        if (ids.length === 0) {
          throw validationError("No rows match", undefined, {
            userMessage: "No rows match what you picked.",
          });
        }
        const isUsers = table.name === USERS_TABLE;
        if (isUsers) await guardUsers(ctx, ids, { role: input.changes.role });

        let updated = 0;
        try {
          for (let start = 0; start < ids.length; start += 1000) {
            const chunk = ids.slice(start, start + 1000);
            const result = await ctx.db
              .update(table.table)
              .set(set)
              .where(inArray(table.id, chunk));
            updated += affectedRows(result);
          }
          if (isUsers && input.changes.role !== undefined) {
            await signOut(ctx.db, ids);
          }
        } catch (error) {
          throw fromDatabaseError(error, `Editing ${table.name}`);
        }

        await logDeveloperAction(ctx, {
          action: "updated",
          procedure: "updateRows",
          summary: `Edited ${plural(ids.length, "row")} of`,
          label: table.label,
          changes: Object.entries(input.changes).map(([field, value]) => ({
            field,
            from: null,
            to: value === null || value === "" ? null : String(value),
          })),
        });

        return { matched: ids.length, updated };
      }),
    ),

  // Deletes the rows picked, or every row matching. Linked rows go with them
  // as the database's links say.
  deleteRows: developerProcedure
    .input(z.object({ table: tableName, selection: rowSelection }))
    .mutation(
      handleProtectedMutation(async ({ input, ctx }) => {
        const table = tableOrThrow(input.table);
        const ids = await selectedIds(ctx.db, table, input.selection);
        if (ids.length === 0) {
          throw validationError("No rows match", undefined, {
            userMessage: "No rows match what you picked.",
          });
        }
        if (table.name === USERS_TABLE) await guardUsers(ctx, ids, "delete");

        let deleted = 0;
        try {
          for (let start = 0; start < ids.length; start += 1000) {
            const result = await ctx.db
              .delete(table.table)
              .where(inArray(table.id, ids.slice(start, start + 1000)));
            deleted += affectedRows(result);
          }
          await restartNumbering(ctx.db, table);
        } catch (error) {
          throw fromDatabaseError(error, `Deleting from ${table.name}`);
        }

        await logDeveloperAction(ctx, {
          action: "deleted",
          procedure: "deleteRows",
          summary: `Deleted ${plural(deleted, "row")} of`,
          label: table.label,
          changes: [
            {
              field: "ids",
              from: ids.slice(0, 60).join(", ") + (ids.length > 60 ? "…" : ""),
              to: null,
            },
          ],
        });

        return { deleted };
      }),
    ),

  // Empties one table, and with it every row linked to it that the database
  // deletes along. Developers stay when users are reset.
  resetTable: developerProcedure
    .input(z.object({ table: tableName, confirm: z.string() }))
    .mutation(
      handleProtectedMutation(async ({ input, ctx }) => {
        const table = tableOrThrow(input.table);
        if (input.confirm.trim() !== table.name) {
          throw validationError("Confirmation doesn't match", [
            { field: "confirm", message: `Type ${table.name} to confirm` },
          ]);
        }

        let deleted = 0;
        try {
          if (table.name === USERS_TABLE) {
            const result = await ctx.db
              .delete(userTable)
              .where(ne(userTable.role, ROLES.DEVELOPER));
            deleted = affectedRows(result);
          } else {
            deleted = affectedRows(await ctx.db.delete(table.table));
            await restartNumbering(ctx.db, table);
          }
        } catch (error) {
          throw fromDatabaseError(error, `Resetting ${table.name}`);
        }

        await logDeveloperAction(ctx, {
          action: "deleted",
          procedure: "resetTable",
          summary: "Reset the table",
          label: table.label,
          changes: [{ field: "rows", from: String(deleted), to: null }],
        });

        return { deleted };
      }),
    ),

  // Empties every table, leaving a fresh portal. Users, and the history, can
  // be kept; developers always are.
  resetEverything: developerProcedure
    .input(
      z.object({
        confirm: z.string(),
        keepUsers: z.boolean().default(true),
        keepHistory: z.boolean().default(false),
      }),
    )
    .mutation(
      handleProtectedMutation(async ({ input, ctx }) => {
        if (input.confirm.trim() !== RESET_EVERYTHING_PHRASE) {
          throw validationError("Confirmation doesn't match", [
            {
              field: "confirm",
              message: `Type ${RESET_EVERYTHING_PHRASE} to confirm`,
            },
          ]);
        }

        const kept = new Set([USERS_TABLE]);
        if (input.keepHistory) kept.add(HISTORY_TABLE);
        const emptied = [...devTables().values()].filter(
          (table) => !kept.has(table.name),
        );

        // Truncating needs the links switched off, on one connection, and
        // starts every table's numbering again.
        const connection = await ctx.db.$client.getConnection();
        try {
          await connection.query("SET FOREIGN_KEY_CHECKS = 0");
          for (const table of emptied) {
            await connection.query(`TRUNCATE TABLE \`${table.name}\``);
          }
        } catch (error) {
          throw fromDatabaseError(error, "Resetting the portal");
        } finally {
          await connection.query("SET FOREIGN_KEY_CHECKS = 1").catch(() => {});
          connection.release();
        }

        let usersRemoved = 0;
        if (!input.keepUsers) {
          try {
            usersRemoved = affectedRows(
              await ctx.db
                .delete(userTable)
                .where(ne(userTable.role, ROLES.DEVELOPER)),
            );
          } catch (error) {
            throw fromDatabaseError(error, "Removing users");
          }
        }

        await logDeveloperAction(ctx, {
          action: "deleted",
          procedure: "resetEverything",
          summary: "Reset the whole portal:",
          label: input.keepUsers
            ? "every record, users kept"
            : "every record and every user but developers",
          changes: [
            {
              field: "tables",
              from: emptied.map((table) => table.label).join(", "),
              to: null,
            },
            ...(usersRemoved
              ? [{ field: "users", from: String(usersRemoved), to: null }]
              : []),
          ],
        });

        return { tables: emptied.length, usersRemoved };
      }),
    ),

  // Loads rows read from a file into a table: added, or matched to rows
  // already there by id and updated. A check run tries every row and keeps
  // none; otherwise every row goes in or none does.
  importRows: developerProcedure
    .input(
      z.object({
        table: tableName,
        rows: z.array(z.record(z.string(), z.unknown())).min(1).max(1000),
        mode: z.enum(["insert", "upsert"]).default("insert"),
        keepIds: z.boolean().default(false),
        dryRun: z.boolean().default(false),
        // The file's row number of the first row sent, for messages.
        firstRow: z.number().int().min(1).default(1),
      }),
    )
    .mutation(
      handleProtectedMutation(async ({ input, ctx }) => {
        const table = tableOrThrow(input.table);
        // Your own account keeps its developer role, as in bulk edits.
        if (table.name === USERS_TABLE && input.mode === "upsert") {
          const self = Number(ctx.user.sub);
          const own = input.rows.find((row) => Number(row.id) === self);
          if (own && "role" in own && own.role !== ROLES.DEVELOPER) {
            throw forbidden("change your own role", {
              userMessage:
                "The file would take the developer role from your own account. Remove or change that row.",
            });
          }
        }
        const result = await importIntoTable(ctx.db, table, input.rows, {
          mode: input.mode,
          keepIds: input.keepIds,
          dryRun: input.dryRun,
          firstRow: input.firstRow,
        });

        if (result.saved) {
          await logDeveloperAction(ctx, {
            action: "created",
            procedure: "importRows",
            summary: `Imported ${plural(result.inserted + result.updated, "row")} into`,
            label: table.label,
            changes: [
              { field: "added", from: null, to: String(result.inserted) },
              ...(result.updated
                ? [{ field: "updated", from: null, to: String(result.updated) }]
                : []),
            ],
          });
        }

        return {
          ...result,
          unknownColumns: unknownColumns(table, input.rows),
        };
      }),
    ),

  // Ends one sign-in.
  revokeSession: developerProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(
      handleProtectedMutation(async ({ input, ctx }) => {
        const result = await ctx.db
          .delete(sessionTable)
          .where(eq(sessionTable.id, input.id));
        return { revoked: affectedRows(result) };
      }),
    ),

  // Signs one person out everywhere.
  revokeUserSessions: developerProcedure
    .input(z.object({ userId: z.number().int().positive() }))
    .mutation(
      handleProtectedMutation(async ({ input, ctx }) => {
        const result = await ctx.db
          .delete(sessionTable)
          .where(eq(sessionTable.user_id, input.userId));
        return { revoked: affectedRows(result) };
      }),
    ),

  // Signs everyone out but the developer doing it.
  revokeAllSessions: developerProcedure.mutation(
    handleProtectedMutation(async ({ ctx }) => {
      const result = await ctx.db
        .delete(sessionTable)
        .where(ne(sessionTable.user_id, Number(ctx.user.sub)));
      const revoked = affectedRows(result);
      await logDeveloperAction(ctx, {
        action: "deleted",
        procedure: "revokeAllSessions",
        summary: `Signed everyone out, ending ${plural(revoked, "session")}`,
        label: null,
      });
      return { revoked };
    }),
  ),

  // Deletes history older than some days, or all of it.
  clearHistory: developerProcedure
    .input(z.object({ olderThanDays: z.number().int().min(0).max(3650) }))
    .mutation(
      handleProtectedMutation(async ({ input, ctx }) => {
        const cutoff = new Date(Date.now() - input.olderThanDays * 86_400_000);
        const result = await ctx.db
          .delete(activityLogTable)
          .where(
            input.olderThanDays === 0
              ? undefined
              : lt(activityLogTable.created_at, cutoff),
          );
        const deleted = affectedRows(result);
        await logDeveloperAction(ctx, {
          action: "deleted",
          procedure: "clearHistory",
          summary:
            input.olderThanDays === 0
              ? `Cleared the history, ${plural(deleted, "entry", "entries")}`
              : `Cleared ${plural(deleted, "history entry", "history entries")} older than ${plural(input.olderThanDays, "day")}`,
          label: null,
        });
        return { deleted };
      }),
    ),
});
