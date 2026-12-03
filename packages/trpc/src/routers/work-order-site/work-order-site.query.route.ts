import {
  eq,
  desc,
  asc,
  and,
  or,
  like,
  inArray,
  count,
  getTableColumns,
} from "drizzle-orm";
import { schema } from "@pkg/db";
import { constants } from "@pkg/utils";
import { router } from "../../trpc";
import { protectedProcedure } from "../../core";
import {
  assertCanAccessOffice,
  assertCanAccessWorkOrder,
  assertCanAccessWorkOrderSite,
  getAccessScope,
} from "../../access-scope";
import { assertOfficeMember } from "../../helper/office-permissions";
import { handleQuery } from "../../helper/typed-handler";
import { escapeLike } from "../../helper/escape-like";
import { siteNameOrRestoration } from "../../helper/restoration";
import { z } from "zod";
import { fromDatabaseError, notFound } from "../../errors";
import { getOilZapperStock } from "./oil-zapper-stock";
import { creatorTable } from "../../helper/created-by";

const getWorkOrderSiteDetailsSchema = z.object({
  work_order_site_id: z.number().positive(),
});

const getSiteActivitiesSchema = z.object({
  work_order_site_id: z.number().positive(),
});

const getSiteDocumentsSchema = z.object({
  work_order_site_id: z.number().positive(),
});

const {
  workOrderSiteTable,
  workOrderSiteUserTable,
  siteTable,
  workOrderTable,
  clientTable,
  userTable,
  siteActivityTable,
  workOrderSiteDocsTable,
  workOrderSiteOperatorUploadTable,
  scheduleOfRatesTable,
  bioremediationContSoilTable,
  bioSampleTable,
  bioOilZappingTable,
} = schema;

const { WO_PROCESS } = constants;

const UPLOAD_SORTS = ["newest", "oldest", "site", "file"] as const;

const operatorUploadsByWorkOrderSchema = z.object({
  work_order_id: z.number().positive(),
  page: z.number().int().min(1).default(1),
  limit: z.number().int().min(1).max(100).default(20),
  process_type: z
    .enum([WO_PROCESS.RESTORATION, WO_PROCESS.BIOREMEDIATION])
    .optional(),
  work_order_site_id: z.number().int().positive().optional(),
  sort: z.enum(UPLOAD_SORTS).default("newest"),
});

// Each sort ends on the newest first, then the id, so pages never repeat or
// skip an upload.
const uploadOrder = (sort: (typeof UPLOAD_SORTS)[number]) => {
  const newest = [
    desc(workOrderSiteOperatorUploadTable.created_at),
    desc(workOrderSiteOperatorUploadTable.id),
  ];
  switch (sort) {
    case "oldest":
      return [
        asc(workOrderSiteOperatorUploadTable.created_at),
        asc(workOrderSiteOperatorUploadTable.id),
      ];
    case "site":
      return [asc(siteNameOrRestoration), ...newest];
    case "file":
      return [asc(workOrderSiteOperatorUploadTable.file_name), ...newest];
    default:
      return newest;
  }
};

export const workOrderSiteQueryRouter = router({
  // How many documents field operators have uploaded across a work order.
  countOperatorUploadsByWorkOrder: protectedProcedure
    .input(z.object({ work_order_id: z.number().positive() }))
    .query(
      handleQuery(async ({ input, ctx }) => {
        const scope = await getAccessScope(
          ctx.db,
          Number(ctx.user!.sub),
          ctx.user!.role,
        );
        await assertCanAccessWorkOrder(ctx.db, scope, input.work_order_id);

        try {
          const [row] = await ctx.db
            .select({ count: count() })
            .from(workOrderSiteOperatorUploadTable)
            .innerJoin(
              workOrderSiteTable,
              eq(
                workOrderSiteOperatorUploadTable.work_order_site_id,
                workOrderSiteTable.id,
              ),
            )
            .where(eq(workOrderSiteTable.work_order_id, input.work_order_id));
          return { count: Number(row?.count ?? 0) };
        } catch (error) {
          throw fromDatabaseError(error, "Counting operator uploads");
        }
      }),
    ),

  // Everything field operators uploaded across a work order, a page at a
  // time, each with the restoration or site it was uploaded to. Narrowed by
  // process and site and sorted by date, site or file name, with the counts
  // and sites the filters offer.
  getOperatorUploadsByWorkOrder: protectedProcedure
    .input(operatorUploadsByWorkOrderSchema)
    .query(
      handleQuery(async ({ input, ctx }) => {
        const { work_order_id, page, limit, process_type, sort } = input;
        const offset = (page - 1) * limit;

        try {
          const scope = await getAccessScope(
            ctx.db,
            Number(ctx.user!.sub),
            ctx.user!.role,
          );
          await assertCanAccessWorkOrder(ctx.db, scope, work_order_id);

          const inWorkOrder = eq(
            workOrderSiteTable.work_order_id,
            work_order_id,
          );
          const inProcess = and(
            inWorkOrder,
            process_type
              ? eq(workOrderSiteTable.process_type, process_type)
              : undefined,
          );
          const where = and(
            inProcess,
            input.work_order_site_id
              ? eq(
                  workOrderSiteOperatorUploadTable.work_order_site_id,
                  input.work_order_site_id,
                )
              : undefined,
          );

          const [processCounts, sites, [totalRow]] = await Promise.all([
            ctx.db
              .select({
                process_type: workOrderSiteTable.process_type,
                count: count(),
              })
              .from(workOrderSiteOperatorUploadTable)
              .innerJoin(
                workOrderSiteTable,
                eq(
                  workOrderSiteOperatorUploadTable.work_order_site_id,
                  workOrderSiteTable.id,
                ),
              )
              .where(inWorkOrder)
              .groupBy(workOrderSiteTable.process_type),
            // The sites with uploads in the chosen process, by name.
            ctx.db
              .selectDistinct({
                id: workOrderSiteTable.id,
                name: siteNameOrRestoration,
              })
              .from(workOrderSiteOperatorUploadTable)
              .innerJoin(
                workOrderSiteTable,
                eq(
                  workOrderSiteOperatorUploadTable.work_order_site_id,
                  workOrderSiteTable.id,
                ),
              )
              .leftJoin(siteTable, eq(workOrderSiteTable.site_id, siteTable.id))
              .where(inProcess)
              .orderBy(asc(siteNameOrRestoration)),
            ctx.db
              .select({ count: count() })
              .from(workOrderSiteOperatorUploadTable)
              .innerJoin(
                workOrderSiteTable,
                eq(
                  workOrderSiteOperatorUploadTable.work_order_site_id,
                  workOrderSiteTable.id,
                ),
              )
              .where(where),
          ]);

          const uploads = await ctx.db
            .select({
              id: workOrderSiteOperatorUploadTable.id,
              code: workOrderSiteOperatorUploadTable.code,
              work_order_site_id:
                workOrderSiteOperatorUploadTable.work_order_site_id,
              site_name: siteNameOrRestoration,
              // None for the restoration, which isn't a site.
              site_code: siteTable.code,
              process_type: workOrderSiteTable.process_type,
              description: workOrderSiteOperatorUploadTable.description,
              file_name: workOrderSiteOperatorUploadTable.file_name,
              document_url: workOrderSiteOperatorUploadTable.document_url,
              document_id: workOrderSiteOperatorUploadTable.document_id,
              created_at: workOrderSiteOperatorUploadTable.created_at,
              uploaded_by_name: userTable.name,
            })
            .from(workOrderSiteOperatorUploadTable)
            .innerJoin(
              workOrderSiteTable,
              eq(
                workOrderSiteOperatorUploadTable.work_order_site_id,
                workOrderSiteTable.id,
              ),
            )
            .leftJoin(siteTable, eq(workOrderSiteTable.site_id, siteTable.id))
            .innerJoin(
              userTable,
              eq(
                workOrderSiteOperatorUploadTable.uploaded_by_user_id,
                userTable.id,
              ),
            )
            .where(where)
            .orderBy(...uploadOrder(sort))
            .limit(limit)
            .offset(offset);

          const countOf = (process: string) =>
            Number(
              processCounts.find((row) => row.process_type === process)
                ?.count ?? 0,
            );
          const total = Number(totalRow?.count ?? 0);

          return {
            uploads,
            counts: {
              all: processCounts.reduce(
                (sum, row) => sum + Number(row.count),
                0,
              ),
              [WO_PROCESS.RESTORATION]: countOf(WO_PROCESS.RESTORATION),
              [WO_PROCESS.BIOREMEDIATION]: countOf(WO_PROCESS.BIOREMEDIATION),
            },
            sites,
            pagination: {
              page,
              limit,
              total,
              totalPages: Math.ceil(total / limit),
              hasMore: offset + uploads.length < total,
            },
          };
        } catch (error) {
          if (error && typeof error === "object" && "errorCode" in error) {
            throw error;
          }
          throw fromDatabaseError(
            error,
            "Fetching operator uploads for work order",
          );
        }
      }),
    ),

  getMyAssignedWorkOrderSites: protectedProcedure.query(
    handleQuery(async ({ ctx }) => {
      try {
        const scope = await getAccessScope(
          ctx.db,
          Number(ctx.user!.sub),
          ctx.user!.role,
        );

        const assignedIds =
          scope.kind === "restricted" && scope.ui === "wo_site_upload"
            ? scope.workOrderSiteIds
            : [];
        if (assignedIds.length === 0) return [];

        const rows = await ctx.db
          .select({
            work_order_site_id: workOrderSiteTable.id,
            work_order_id: workOrderTable.id,
            wo_code: workOrderTable.code,
            wo_purchase_order_code: workOrderTable.purchase_order_code,
            site_name: siteNameOrRestoration,
            site_address: siteTable.address,
            site_city: siteTable.city,
            site_state: siteTable.state,
            area: workOrderTable.area,
            process_type: workOrderSiteTable.process_type,
            start_date: workOrderSiteTable.date,
            end_date: workOrderSiteTable.end_date,
            status: workOrderSiteTable.status,
            is_completed: workOrderSiteTable.is_completed,
          })
          .from(workOrderSiteTable)
          .innerJoin(
            workOrderTable,
            eq(workOrderSiteTable.work_order_id, workOrderTable.id),
          )
          .leftJoin(siteTable, eq(workOrderSiteTable.site_id, siteTable.id))
          .where(inArray(workOrderSiteTable.id, assignedIds))
          .orderBy(desc(workOrderSiteTable.date));

        if (rows.length === 0) return [];

        const ids = rows.map((r) => r.work_order_site_id);
        const uploadCounts = await ctx.db
          .select({
            work_order_site_id:
              workOrderSiteOperatorUploadTable.work_order_site_id,
            uploads_count: count(),
          })
          .from(workOrderSiteOperatorUploadTable)
          .where(
            inArray(
              workOrderSiteOperatorUploadTable.work_order_site_id,
              ids,
            ),
          )
          .groupBy(workOrderSiteOperatorUploadTable.work_order_site_id);

        const countByWoSiteId = new Map<number, number>(
          uploadCounts.map((c) => [
            c.work_order_site_id,
            Number(c.uploads_count),
          ]),
        );

        return rows.map((r) => ({
          ...r,
          uploads_count: countByWoSiteId.get(r.work_order_site_id) ?? 0,
        }));
      } catch (error) {
        throw fromDatabaseError(error, "Fetching assigned work order sites");
      }
    }),
  ),

  getWorkOrderSiteOperatorAssignments: protectedProcedure
    .input(z.object({ work_order_site_id: z.number().positive() }))
    .query(
      handleQuery(async ({ input, ctx }) => {
        const { work_order_site_id } = input;

        const [woSite] = await ctx.db
          .select({
            site_id: workOrderSiteTable.site_id,
            office_id: workOrderTable.office_id,
          })
          .from(workOrderSiteTable)
          .innerJoin(
            workOrderTable,
            eq(workOrderSiteTable.work_order_id, workOrderTable.id),
          )
          .where(eq(workOrderSiteTable.id, work_order_site_id))
          .limit(1);
        if (!woSite) {
          throw notFound("Work order site", work_order_site_id);
        }
        await assertOfficeMember(ctx, woSite.office_id);

        try {
          const siteOperators = await ctx.db
            .select({
              user_id: userTable.id,
              name: userTable.name,
              email: userTable.email,
            })
            .from(userTable)
            .where(eq(userTable.role, constants.ROLES.SITE_OPERATOR));

          const assignedRows = await ctx.db
            .select({
              user_id: workOrderSiteUserTable.user_id,
              name: userTable.name,
              email: userTable.email,
            })
            .from(workOrderSiteUserTable)
            .innerJoin(
              userTable,
              eq(workOrderSiteUserTable.user_id, userTable.id),
            )
            .where(
              eq(
                workOrderSiteUserTable.work_order_site_id,
                work_order_site_id,
              ),
            );
          const assignedIds = new Set(assignedRows.map((r) => r.user_id));

          const byId = new Map<
            number,
            {
              user_id: number;
              name: string | null;
              email: string | null;
              assigned: boolean;
            }
          >();
          for (const o of siteOperators) {
            byId.set(o.user_id, {
              ...o,
              assigned: assignedIds.has(o.user_id),
            });
          }
          for (const a of assignedRows) {
            if (!byId.has(a.user_id)) {
              byId.set(a.user_id, { ...a, assigned: true });
            }
          }

          return [...byId.values()].sort((a, b) =>
            (a.name ?? "").localeCompare(b.name ?? ""),
          );
        } catch (error) {
          throw fromDatabaseError(
            error,
            "Fetching work order site operator assignments",
          );
        }
      }),
    ),

  getWorkOrderSiteOperatorsPaginated: protectedProcedure
    .input(
      z.object({
        work_order_site_id: z.number().positive(),
        page: z.number().int().positive().default(1),
        limit: z.number().int().positive().max(100).default(20),
        search: z.string().optional().default(""),
      }),
    )
    .query(
      handleQuery(async ({ input, ctx }) => {
        const { work_order_site_id, page, limit, search } = input;

        const [woSite] = await ctx.db
          .select({ office_id: workOrderTable.office_id })
          .from(workOrderSiteTable)
          .innerJoin(
            workOrderTable,
            eq(workOrderSiteTable.work_order_id, workOrderTable.id),
          )
          .where(eq(workOrderSiteTable.id, work_order_site_id))
          .limit(1);
        if (!woSite) {
          throw notFound("Work order site", work_order_site_id);
        }
        await assertOfficeMember(ctx, woSite.office_id);

        try {
          const offset = (page - 1) * limit;

          let condition = eq(userTable.role, constants.ROLES.SITE_OPERATOR);
          if (search.trim() !== "") {
            condition =
              and(
                condition,
                or(
                  like(userTable.name, `%${escapeLike(search)}%`),
                  like(userTable.email, `%${escapeLike(search)}%`),
                ),
              ) ?? condition;
          }

          const [totalResult] = await ctx.db
            .select({ count: count() })
            .from(userTable)
            .where(condition);
          const total = totalResult?.count || 0;

          if (total === 0) {
            return {
              operators: [],
              pagination: { page, limit, total, hasMore: false, totalPages: 0 },
            };
          }

          const rows = await ctx.db
            .select({
              user_id: userTable.id,
              name: userTable.name,
              email: userTable.email,
              assigned_user_id: workOrderSiteUserTable.user_id,
            })
            .from(userTable)
            .leftJoin(
              workOrderSiteUserTable,
              and(
                eq(workOrderSiteUserTable.user_id, userTable.id),
                eq(
                  workOrderSiteUserTable.work_order_site_id,
                  work_order_site_id,
                ),
              ),
            )
            .where(condition)
            .orderBy(asc(userTable.name))
            .limit(limit)
            .offset(offset);

          const operators = rows.map((r) => ({
            user_id: r.user_id,
            name: r.name,
            email: r.email,
            assigned: r.assigned_user_id != null,
          }));

          return {
            operators,
            pagination: {
              page,
              limit,
              total,
              hasMore: offset + rows.length < total,
              totalPages: Math.ceil(total / limit),
            },
          };
        } catch (error) {
          throw fromDatabaseError(
            error,
            "Fetching paginated work order site operators",
          );
        }
      }),
    ),

  getWorkOrderSiteAssignedOperators: protectedProcedure
    .input(z.object({ work_order_site_id: z.number().positive() }))
    .query(
      handleQuery(async ({ input, ctx }) => {
        const { work_order_site_id } = input;

        const [woSite] = await ctx.db
          .select({ office_id: workOrderTable.office_id })
          .from(workOrderSiteTable)
          .innerJoin(
            workOrderTable,
            eq(workOrderSiteTable.work_order_id, workOrderTable.id),
          )
          .where(eq(workOrderSiteTable.id, work_order_site_id))
          .limit(1);
        if (!woSite) {
          throw notFound("Work order site", work_order_site_id);
        }
        await assertOfficeMember(ctx, woSite.office_id);

        try {
          const assigned = await ctx.db
            .select({
              user_id: workOrderSiteUserTable.user_id,
              name: userTable.name,
              email: userTable.email,
            })
            .from(workOrderSiteUserTable)
            .innerJoin(
              userTable,
              eq(workOrderSiteUserTable.user_id, userTable.id),
            )
            .where(
              eq(workOrderSiteUserTable.work_order_site_id, work_order_site_id),
            )
            .orderBy(asc(userTable.name));

          return assigned;
        } catch (error) {
          throw fromDatabaseError(
            error,
            "Fetching assigned work order site operators",
          );
        }
      }),
    ),

  getWorkOrderSitesBySite: protectedProcedure
    .input(z.object({ site_id: z.number().positive() }))
    .query(
      handleQuery(async ({ input, ctx }) => {
        const [site] = await ctx.db
          .select({ office_id: siteTable.office_id })
          .from(siteTable)
          .where(eq(siteTable.id, input.site_id))
          .limit(1);
        if (!site) {
          throw notFound("Site", input.site_id);
        }

        const scope = await getAccessScope(
          ctx.db,
          Number(ctx.user!.sub),
          ctx.user!.role,
        );
        await assertCanAccessOffice(ctx.db, scope, site.office_id);

        try {
          const woSites = await ctx.db
            .select({
              work_order_site_id: workOrderSiteTable.id,
              work_order_id: workOrderTable.id,
              wo_code: workOrderTable.code,
              wo_purchase_order_code: workOrderTable.purchase_order_code,
              status: workOrderSiteTable.status,
            })
            .from(workOrderSiteTable)
            .innerJoin(
              workOrderTable,
              eq(workOrderSiteTable.work_order_id, workOrderTable.id),
            )
            .where(eq(workOrderSiteTable.site_id, input.site_id))
            .orderBy(desc(workOrderSiteTable.created_at));

          if (woSites.length === 0) return [];

          const ids = woSites.map((w) => w.work_order_site_id);
          const opRows = await ctx.db
            .select({
              work_order_site_id: workOrderSiteUserTable.work_order_site_id,
              user_id: workOrderSiteUserTable.user_id,
              name: userTable.name,
              email: userTable.email,
            })
            .from(workOrderSiteUserTable)
            .innerJoin(
              userTable,
              eq(workOrderSiteUserTable.user_id, userTable.id),
            )
            .where(inArray(workOrderSiteUserTable.work_order_site_id, ids));

          const byWoSite = new Map<
            number,
            { user_id: number; name: string | null; email: string | null }[]
          >();
          for (const r of opRows) {
            const arr = byWoSite.get(r.work_order_site_id) ?? [];
            arr.push({ user_id: r.user_id, name: r.name, email: r.email });
            byWoSite.set(r.work_order_site_id, arr);
          }

          return woSites.map((w) => ({
            ...w,
            operators: byWoSite.get(w.work_order_site_id) ?? [],
          }));
        } catch (error) {
          throw fromDatabaseError(error, "Fetching work order sites for site");
        }
      }),
    ),

  // What field operators uploaded at a site, newest first, a page at a time.
  getOperatorUploads: protectedProcedure
    .input(
      z.object({
        work_order_site_id: z.number().positive(),
        page: z.number().int().min(1).default(1),
        limit: z.number().int().min(1).max(100).default(20),
      }),
    )
    .query(
      handleQuery(async ({ input, ctx }) => {
        const { work_order_site_id, page, limit } = input;
        const offset = (page - 1) * limit;

        try {
          const scope = await getAccessScope(
            ctx.db,
            Number(ctx.user!.sub),
            ctx.user!.role,
          );
          await assertCanAccessWorkOrderSite(
            ctx.db,
            scope,
            work_order_site_id,
          );

          const atSite = eq(
            workOrderSiteOperatorUploadTable.work_order_site_id,
            work_order_site_id,
          );
          const [[totalRow], uploads] = await Promise.all([
            ctx.db
              .select({ count: count() })
              .from(workOrderSiteOperatorUploadTable)
              .where(atSite),
            ctx.db
              .select({
                id: workOrderSiteOperatorUploadTable.id,
                code: workOrderSiteOperatorUploadTable.code,
                work_order_site_id:
                  workOrderSiteOperatorUploadTable.work_order_site_id,
                description: workOrderSiteOperatorUploadTable.description,
                file_name: workOrderSiteOperatorUploadTable.file_name,
                document_url: workOrderSiteOperatorUploadTable.document_url,
                document_id: workOrderSiteOperatorUploadTable.document_id,
                created_at: workOrderSiteOperatorUploadTable.created_at,
                uploaded_by_name: userTable.name,
              })
              .from(workOrderSiteOperatorUploadTable)
              .innerJoin(
                userTable,
                eq(
                  workOrderSiteOperatorUploadTable.uploaded_by_user_id,
                  userTable.id,
                ),
              )
              .where(atSite)
              .orderBy(...uploadOrder("newest"))
              .limit(limit)
              .offset(offset),
          ]);

          const total = Number(totalRow?.count ?? 0);
          return {
            uploads,
            pagination: {
              page,
              limit,
              total,
              totalPages: Math.ceil(total / limit),
              hasMore: offset + uploads.length < total,
            },
          };
        } catch (error) {
          if (error && typeof error === "object" && "errorCode" in error) {
            throw error;
          }
          throw fromDatabaseError(error, "Fetching operator uploads");
        }
      }),
    ),

  getMeasurementSheets: protectedProcedure
    .input(
      z.object({
        work_order_site_id: z.number().positive(),
      }),
    )
    .query(
      handleQuery(async ({ input, ctx }) => {
        const { work_order_site_id } = input;

        try {
          const scope = await getAccessScope(
            ctx.db,
            Number(ctx.user!.sub),
            ctx.user!.role,
          );
          await assertCanAccessWorkOrderSite(ctx.db, scope, work_order_site_id);

          const sheets = await ctx.db
            .select()
            .from(workOrderSiteDocsTable)
            .where(
              and(
                eq(
                  workOrderSiteDocsTable.work_order_site_id,
                  work_order_site_id,
                ),
                eq(workOrderSiteDocsTable.type, "measurement_sheet"),
              ),
            );

          return sheets;
        } catch (error) {
          throw fromDatabaseError(error, "Fetching measurement sheets");
        }
      }),
    ),

  getWorkOrderSiteDetails: protectedProcedure
    .input(getWorkOrderSiteDetailsSchema)
    .query(
      handleQuery(async ({ input, ctx }) => {
        const { work_order_site_id } = input;

        try {
          const scope = await getAccessScope(
            ctx.db,
            Number(ctx.user!.sub),
            ctx.user!.role,
          );
          await assertCanAccessWorkOrderSite(ctx.db, scope, work_order_site_id);

          const woSites = await ctx.db
            .select({
              id: workOrderSiteTable.id,
              work_order_id: workOrderSiteTable.work_order_id,
              client_id: workOrderSiteTable.client_id,
              site_id: workOrderSiteTable.site_id,
              date: workOrderSiteTable.date,
              end_date: workOrderSiteTable.end_date,
              process_type: workOrderSiteTable.process_type,
              status: workOrderSiteTable.status,
              is_completed: workOrderSiteTable.is_completed,
              created_at: workOrderSiteTable.created_at,
              updated_at: workOrderSiteTable.updated_at,
              site_name: siteNameOrRestoration,
              site_address: siteTable.address,
              site_city: siteTable.city,
              site_state: siteTable.state,
              site_pincode: siteTable.pincode,
              wo_code: workOrderTable.code,
              wo_purchase_order_code: workOrderTable.purchase_order_code,
              wo_process_type: workOrderTable.process_type,
              wo_office_id: workOrderTable.office_id,
              wo_client_id: workOrderTable.client_id,
              wo_client_name: clientTable.name,
              wo_area: workOrderTable.area,
              wo_remarks: workOrderTable.remarks,
            })
            .from(workOrderSiteTable)
            .leftJoin(siteTable, eq(workOrderSiteTable.site_id, siteTable.id))
            .leftJoin(
              workOrderTable,
              eq(workOrderSiteTable.work_order_id, workOrderTable.id),
            )
            .leftJoin(clientTable, eq(workOrderTable.client_id, clientTable.id))
            .where(eq(workOrderSiteTable.id, work_order_site_id));

          if (woSites.length === 0) {
            return null;
          }

          const woSite = woSites[0]!;

          const activities = await ctx.db
            .select()
            .from(siteActivityTable)
            .where(
              eq(siteActivityTable.work_order_site_id, work_order_site_id),
            );

          return {
            id: woSite.id,
            work_order_id: woSite.work_order_id,
            client_id: woSite.client_id,
            site_id: woSite.site_id,
            date: woSite.date,
            end_date: woSite.end_date,
            process_type: woSite.process_type,
            status: woSite.status,
            is_completed: woSite.is_completed,
            created_at: woSite.created_at,
            updated_at: woSite.updated_at,
            site: {
              id: woSite.site_id,
              name: woSite.site_name,
              address: woSite.site_address,
              city: woSite.site_city,
              state: woSite.site_state,
              pincode: woSite.site_pincode,
            },
            work_order: {
              id: woSite.work_order_id,
              code: woSite.wo_code,
              purchase_order_code: woSite.wo_purchase_order_code,
              process_type: woSite.wo_process_type,
              office_id: woSite.wo_office_id,
              client_id: woSite.wo_client_id,
              client_name: woSite.wo_client_name,
              area: woSite.wo_area,
              remarks: woSite.wo_remarks,
            },
            activities,
          };
        } catch (error) {
          throw fromDatabaseError(error, "Fetching work order site details");
        }
      }),
    ),

  getSiteActivities: protectedProcedure.input(getSiteActivitiesSchema).query(
    handleQuery(async ({ input, ctx }) => {
      const { work_order_site_id } = input;

      try {
        const scope = await getAccessScope(
          ctx.db,
          Number(ctx.user!.sub),
          ctx.user!.role,
        );
        await assertCanAccessWorkOrderSite(ctx.db, scope, work_order_site_id);

        const activities = await ctx.db
          .select({
            id: siteActivityTable.id,
            work_order_site_id: siteActivityTable.work_order_site_id,
            schedule_of_rates_id: siteActivityTable.schedule_of_rates_id,
            activity: siteActivityTable.activity,
            unit: siteActivityTable.unit,
            created_at: siteActivityTable.created_at,
            updated_at: siteActivityTable.updated_at,
            rate: scheduleOfRatesTable.unit_rate_inc_gst,
            sor_estimated_quantity: scheduleOfRatesTable.estimated_quantity,
          })
          .from(siteActivityTable)
          .leftJoin(
            scheduleOfRatesTable,
            eq(siteActivityTable.schedule_of_rates_id, scheduleOfRatesTable.id),
          )
          .where(eq(siteActivityTable.work_order_site_id, work_order_site_id));

        if (activities.length === 0) return [];

        const sorIds = activities
          .map((a: any) => a.schedule_of_rates_id)
          .filter(Boolean) as number[];

        const allSiteActivities = await ctx.db
          .select({
            id: siteActivityTable.id,
            schedule_of_rates_id: siteActivityTable.schedule_of_rates_id,
          })
          .from(siteActivityTable)
          .where(inArray(siteActivityTable.schedule_of_rates_id, sorIds));

        const saIds = allSiteActivities.map((sa: any) => sa.id);

        if (saIds.length > 0) {
          const relatedSites = await ctx.db
            .select({
              id: workOrderSiteTable.id,
              is_completed: workOrderSiteTable.is_completed,
            })
            .from(workOrderSiteTable)
            .where(
              inArray(
                workOrderSiteTable.work_order_id,
                ctx.db
                  .select({ id: workOrderTable.id })
                  .from(workOrderTable)
                  .where(
                    inArray(
                      workOrderTable.id,
                      ctx.db
                        .select({ id: scheduleOfRatesTable.work_order_id })
                        .from(scheduleOfRatesTable)
                        .where(inArray(scheduleOfRatesTable.id, sorIds)),
                    ),
                  ),
              ),
            );

          const siteIds = relatedSites.map((s: any) => s.id);

          const bioremEntries = await ctx.db
            .select()
            .from(bioremediationContSoilTable)
            .where(
              inArray(bioremediationContSoilTable.work_order_site_id, siteIds),
            );

          // A completed site has used its whole share of the schedule of
          // rates: the soil its estimate allocated to it.
          const completedSiteIds = new Set(
            relatedSites
              .filter((site: any) => site.is_completed)
              .map((site: any) => site.id),
          );
          const usedAllocationBySite = new Map<number, number>();
          for (const entry of bioremEntries) {
            if (
              entry.type === "estimate_sub-wo" &&
              completedSiteIds.has(entry.work_order_site_id)
            ) {
              usedAllocationBySite.set(
                entry.work_order_site_id,
                parseFloat(entry.estimated_quantity || "0"),
              );
            }
          }

          const utilizationMap = new Map<number, number>();
          const completionUtilizationMap = new Map<number, number>();

          for (const sorId of sorIds) {
            let totalUsed = 0;
            let totalCompletion = 0;
            const relatedSaEntries = await ctx.db
              .select()
              .from(siteActivityTable)
              .where(eq(siteActivityTable.schedule_of_rates_id, sorId));

            for (const sa of relatedSaEntries) {
              // Only bioremediation records quantities; restoration tracks
              // its expenses alone.
              if (sa.activity !== "bioremediation_oil_contaminated_soil") {
                continue;
              }

              totalUsed += usedAllocationBySite.get(sa.work_order_site_id) || 0;
              totalCompletion += bioremEntries
                .filter(
                  (e: any) =>
                    e.work_order_site_id === sa.work_order_site_id &&
                    e.type === "completion",
                )
                .reduce(
                  (sum: number, e: any) =>
                    sum + parseFloat(e.estimated_quantity || "0"),
                  0,
                );
            }
            utilizationMap.set(sorId, totalUsed);
            completionUtilizationMap.set(sorId, totalCompletion);
          }

          return activities.map((a: any) => ({
            ...a,
            total_used_quantity: (
              utilizationMap.get(a.schedule_of_rates_id!) || 0
            ).toFixed(2),
            total_completion_quantity: (
              completionUtilizationMap.get(a.schedule_of_rates_id!) || 0
            ).toFixed(2),
          }));
        }

        return activities.map((a: any) => ({
          ...a,
          total_used_quantity: "0.00",
          total_completion_quantity: "0.00",
        }));
      } catch (error) {
        throw fromDatabaseError(error, "Fetching site activities");
      }
    }),
  ),

  getSiteDocuments: protectedProcedure.input(getSiteDocumentsSchema).query(
    handleQuery(async ({ input, ctx }) => {
      const { work_order_site_id } = input;

      try {
        const scope = await getAccessScope(
          ctx.db,
          Number(ctx.user!.sub),
          ctx.user!.role,
        );
        await assertCanAccessWorkOrderSite(ctx.db, scope, work_order_site_id);

        const documents = await ctx.db
          .select()
          .from(workOrderSiteDocsTable)
          .where(
            eq(workOrderSiteDocsTable.work_order_site_id, work_order_site_id),
          );

        return documents;
      } catch (error) {
        throw fromDatabaseError(error, "Fetching site documents");
      }
    }),
  ),

  // Estimated, procured, used and left oil zapper for a bioremediation site.
  getOilZapperStock: protectedProcedure
    .input(z.object({ work_order_site_id: z.number().positive() }))
    .query(
      handleQuery(async ({ input, ctx }) => {
        const scope = await getAccessScope(
          ctx.db,
          Number(ctx.user!.sub),
          ctx.user!.role,
        );
        await assertCanAccessWorkOrderSite(
          ctx.db,
          scope,
          input.work_order_site_id,
        );

        try {
          return await getOilZapperStock(ctx.db, input.work_order_site_id);
        } catch (error) {
          throw fromDatabaseError(error, "Fetching oil zapper stock");
        }
      }),
    ),

  getBioremediationData: protectedProcedure
    .input(
      z.object({
        work_order_site_id: z.number().positive(),
      }),
    )
    .query(
      handleQuery(async ({ input, ctx }) => {
        const { work_order_site_id } = input;

        try {
          const scope = await getAccessScope(
            ctx.db,
            Number(ctx.user!.sub),
            ctx.user!.role,
          );
          await assertCanAccessWorkOrderSite(ctx.db, scope, work_order_site_id);

          const contaminatedSoil = await ctx.db
            .select()
            .from(bioremediationContSoilTable)
            .where(
              eq(
                bioremediationContSoilTable.work_order_site_id,
                work_order_site_id,
              ),
            );

          const bioSamples = await ctx.db
            .select({
              ...getTableColumns(bioSampleTable),
              created_by_name: creatorTable.name,
            })
            .from(bioSampleTable)
            .leftJoin(creatorTable, eq(bioSampleTable.created_by, creatorTable.id))
            .where(eq(bioSampleTable.work_order_site_id, work_order_site_id))
            .orderBy(desc(bioSampleTable.id));

          const oilZapping = await ctx.db
            .select({
              ...getTableColumns(bioOilZappingTable),
              created_by_name: creatorTable.name,
            })
            .from(bioOilZappingTable)
            .leftJoin(
              creatorTable,
              eq(bioOilZappingTable.created_by, creatorTable.id),
            )
            .where(
              eq(bioOilZappingTable.work_order_site_id, work_order_site_id),
            )
            .orderBy(desc(bioOilZappingTable.id));

          return {
            contaminatedSoil,
            bioSamples,
            oilZapping,
          };
        } catch (error) {
          throw fromDatabaseError(error, "Fetching bioremediation data");
        }
      }),
    ),

});
