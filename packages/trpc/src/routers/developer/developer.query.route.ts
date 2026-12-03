import os from "node:os";
import { asc, count, desc, eq, gt, sql } from "drizzle-orm";
import { z } from "zod";
import { schema } from "@pkg/db";
import { router } from "../../trpc";
import { developerProcedure } from "../../core";
import { fromDatabaseError } from "../../errors";
import { handleProtectedQuery } from "../../helper/typed-handler";
import { buildPagination, pageOffset } from "../../helper/pagination";
import { devTables, columnOf } from "../../developer/developer-tables";
import {
  deleteImpact,
  selectionWhere,
  tableOrThrow,
  toPlainRow,
} from "../../developer/developer-data";
import { rowSelection, tableName } from "../../developer/developer-schemas";

const { sessionTable, userTable } = schema;

// The most rows an export or a delete preview reads.
const MAX_EXPORT_ROWS = 50_000;
const MAX_PREVIEW_IDS = 20_000;

type RawResult = [Record<string, unknown>[], unknown];

// The rows a raw query sends back, whichever driver shape it comes in.
const rowsOf = (result: unknown) =>
  (Array.isArray(result) ? (result as RawResult)[0] : []) ?? [];

// The developer tools' reads: the database at a glance, any table's rows, what
// a delete would take with it, who is signed in, and exports.
export const developerQueryRouter = router({
  // Every table with its row count and size, the database and server, and
  // who has which role.
  getOverview: developerProcedure.query(
    handleProtectedQuery(async ({ ctx }) => {
      try {
        const tables = [...devTables().values()];
        const [counts, sizeResult, infoResult, migrationResult, roles, live] =
          await Promise.all([
            Promise.all(
              tables.map(async (table) => {
                const [row] = await ctx.db
                  .select({ total: count() })
                  .from(table.table);
                return Number(row?.total ?? 0);
              }),
            ),
            ctx.db.execute(
              sql`select table_name as name, data_length + index_length as bytes
                  from information_schema.tables
                  where table_schema = database()`,
            ),
            ctx.db.execute(
              sql`select version() as version, database() as name`,
            ),
            ctx.db
              .execute(
                sql`select count(*) as applied, max(created_at) as last
                    from __drizzle_migrations`,
              )
              .catch(() => null),
            ctx.db
              .select({ role: userTable.role, total: count() })
              .from(userTable)
              .groupBy(userTable.role),
            ctx.db
              .select({ total: count() })
              .from(sessionTable)
              .where(gt(sessionTable.expires_at, new Date())),
          ]);

        const sizes = new Map(
          rowsOf(sizeResult).map((row) => [
            String(row.name ?? row.NAME ?? row.TABLE_NAME),
            Number(row.bytes ?? 0),
          ]),
        );
        const info = rowsOf(infoResult)[0] ?? {};
        const migrations = migrationResult ? rowsOf(migrationResult)[0] : null;
        const lastMigration = migrations?.last ? Number(migrations.last) : null;
        const memory = process.memoryUsage();

        return {
          tables: tables.map((table, index) => ({
            name: table.name,
            label: table.label,
            group: table.group,
            rows: counts[index] ?? 0,
            bytes: sizes.get(table.name) ?? 0,
            dependents: table.dependents.length,
          })),
          database: {
            name: String(info.name ?? ""),
            version: String(info.version ?? ""),
            bytes: [...sizes.values()].reduce((sum, bytes) => sum + bytes, 0),
            migrations: migrations ? Number(migrations.applied ?? 0) : null,
            lastMigrationAt:
              lastMigration && Number.isFinite(lastMigration)
                ? new Date(lastMigration).toISOString()
                : null,
          },
          server: {
            node: process.version,
            platform: `${os.type()} ${os.release()}`,
            environment: process.env.NODE_ENV ?? "development",
            uptimeSeconds: Math.round(process.uptime()),
            memoryBytes: memory.rss,
            heapBytes: memory.heapUsed,
            systemMemoryBytes: os.totalmem(),
            freeMemoryBytes: os.freemem(),
            startedAt: new Date(
              Date.now() - process.uptime() * 1000,
            ).toISOString(),
          },
          roles: Object.fromEntries(
            roles.map((row) => [row.role, Number(row.total)]),
          ),
          activeSessions: Number(live[0]?.total ?? 0),
        };
      } catch (error) {
        throw fromDatabaseError(error, "Reading the database overview");
      }
    }),
  ),

  // Every table's columns and links, for the table browser.
  getTables: developerProcedure.query(
    handleProtectedQuery(async () =>
      [...devTables().values()].map((table) => ({
        name: table.name,
        label: table.label,
        group: table.group,
        columns: table.info,
        dependents: table.dependents,
      })),
    ),
  ),

  // A page of a table's rows, searched, filtered by a column and sorted.
  getRows: developerProcedure
    .input(
      z.object({
        table: tableName,
        page: z.number().int().min(1).default(1),
        limit: z.number().int().min(1).max(200).default(50),
        selection: rowSelection,
        sort: z
          .object({
            column: z.string().min(1).max(64),
            order: z.enum(["asc", "desc"]),
          })
          .optional(),
      }),
    )
    .query(
      handleProtectedQuery(async ({ input, ctx }) => {
        const table = tableOrThrow(input.table);
        const where = selectionWhere(table, {
          search: input.selection.search,
          filter: input.selection.filter,
        });
        const sortColumn =
          (input.sort && columnOf(table, input.sort.column)) || table.id;
        const order = input.sort?.order === "asc" ? asc : desc;

        try {
          const [rows, [totalRow]] = await Promise.all([
            ctx.db
              .select()
              .from(table.table)
              .where(where)
              .orderBy(order(sortColumn))
              .limit(input.limit)
              .offset(pageOffset(input.page, input.limit)),
            ctx.db.select({ total: count() }).from(table.table).where(where),
          ]);
          const total = Number(totalRow?.total ?? 0);
          return {
            rows: rows.map((row) =>
              toPlainRow(table, row as Record<string, unknown>),
            ),
            pagination: buildPagination({
              page: input.page,
              limit: input.limit,
              total,
              shown: rows.length,
            }),
          };
        } catch (error) {
          throw fromDatabaseError(error, `Reading ${table.name}`);
        }
      }),
    ),

  // How many rows a delete would remove, and what goes with them in the
  // tables linked to them.
  getDeletePreview: developerProcedure
    .input(z.object({ table: tableName, selection: rowSelection }))
    .query(
      handleProtectedQuery(async ({ input, ctx }) => {
        const table = tableOrThrow(input.table);
        try {
          const rows = await ctx.db
            .select({ id: table.id })
            .from(table.table)
            .where(selectionWhere(table, input.selection))
            .limit(MAX_PREVIEW_IDS + 1);
          const ids = rows.map((row) => row.id as number);
          const [totalRow] = await ctx.db
            .select({ total: count() })
            .from(table.table)
            .where(selectionWhere(table, input.selection));
          const { impact, truncated } = await deleteImpact(
            ctx.db,
            table,
            ids.slice(0, MAX_PREVIEW_IDS),
          );
          return {
            count: Number(totalRow?.total ?? 0),
            impact,
            truncated: truncated || ids.length > MAX_PREVIEW_IDS,
          };
        } catch (error) {
          throw fromDatabaseError(
            error,
            `Previewing a delete in ${table.name}`,
          );
        }
      }),
    ),

  // Every sign-in that hasn't ended: whose, from where, and since when.
  getSessions: developerProcedure.query(
    handleProtectedQuery(async ({ ctx }) => {
      const current = await ctx.auth.api
        .getSession({ headers: ctx.headers })
        .catch(() => null);
      const currentId = current?.session?.id
        ? Number(current.session.id)
        : null;
      try {
        const rows = await ctx.db
          .select({
            id: sessionTable.id,
            user_id: sessionTable.user_id,
            user_name: userTable.name,
            user_email: userTable.email,
            user_role: userTable.role,
            ip_address: sessionTable.ip_address,
            user_agent: sessionTable.user_agent,
            impersonated_by: sessionTable.impersonated_by,
            created_at: sessionTable.created_at,
            updated_at: sessionTable.updated_at,
            expires_at: sessionTable.expires_at,
          })
          .from(sessionTable)
          .innerJoin(userTable, eq(sessionTable.user_id, userTable.id))
          .where(gt(sessionTable.expires_at, new Date()))
          .orderBy(desc(sessionTable.updated_at));
        return rows.map((row) => ({
          ...row,
          is_current: row.id === currentId,
        }));
      } catch (error) {
        throw fromDatabaseError(error, "Reading sessions");
      }
    }),
  ),

  // A table's rows, or those picked, in full, to save before changing them.
  exportRows: developerProcedure
    .input(z.object({ table: tableName, selection: rowSelection }))
    .query(
      handleProtectedQuery(async ({ input, ctx }) => {
        const table = tableOrThrow(input.table);
        try {
          const rows = await ctx.db
            .select()
            .from(table.table)
            .where(selectionWhere(table, input.selection))
            .orderBy(asc(table.id))
            .limit(MAX_EXPORT_ROWS + 1);
          return {
            table: table.name,
            columns: table.info.map((column) => column.name),
            rows: rows
              .slice(0, MAX_EXPORT_ROWS)
              .map((row) => toPlainRow(table, row as Record<string, unknown>)),
            truncated: rows.length > MAX_EXPORT_ROWS,
          };
        } catch (error) {
          throw fromDatabaseError(error, `Exporting ${table.name}`);
        }
      }),
    ),
});
