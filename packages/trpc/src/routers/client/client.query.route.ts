import {
  and,
  asc,
  count,
  countDistinct,
  desc,
  eq,
  getTableColumns,
  inArray,
  isNull,
  like,
  or,
  sql,
  sum,
  type SQL,
} from "drizzle-orm";
import { z } from "zod";
import { schema, type Database } from "@pkg/db";
import { router } from "../../trpc";
import { protectedProcedure } from "../../core";
import {
  type AccessScope,
  assertCanAccessClient,
  assertCanAccessParentClient,
  clientIdsVisibleToScope,
  getAccessScope,
  parentClientIdsOfClients,
} from "../../access-scope";
import { clientSchemas } from "@pkg/schema";
import { notFound, fromDatabaseError, isAppError } from "../../errors";
import { handleQuery } from "../../helper/typed-handler";
import { escapeLike } from "../../helper/escape-like";
import { codeMatches } from "../../helper/record-code";
import { buildPagination, pageOffset } from "../../helper/pagination";
import { hasPhysicalSite } from "../../helper/restoration";
import { sorFullyConsumedSql } from "../work-order/batch-effective-work-order-status";
import { CODE_PREFIX } from "@pkg/utils";
import { creatorTable } from "../../helper/created-by";

const {
  parentClientTable,
  clientTable,
  clientContactTable,
  workOrderTable,
  workOrderSiteTable,
  proposalTable,
  scheduleOfRatesTable,
  bioremediationContSoilTable
} = schema;

type ClientSort = "name_asc" | "name_desc" | "newest" | "oldest";

type ClientListFilters = {
  searchQuery?: string;
  parentClientId?: number | "none";
  state?: string;
};

// The clients a list shows: its search and filters, within what the user may
// see. The search also matches the main client's name, so queries using this
// must join parentClientTable.
const clientListWhere = (
  { searchQuery, parentClientId, state }: ClientListFilters,
  scope: AccessScope,
  clientIds: number[] | null,
) => {
  const term = searchQuery ? `%${escapeLike(searchQuery)}%` : undefined;

  return and(
    parentClientId === "none"
      ? isNull(clientTable.parent_client_id)
      : parentClientId
        ? eq(clientTable.parent_client_id, parentClientId)
        : undefined,
    state ? eq(clientTable.state, state) : undefined,
    term && searchQuery
      ? or(
          codeMatches(clientTable.code, CODE_PREFIX.CLIENT, searchQuery),
          codeMatches(
            parentClientTable.code,
            CODE_PREFIX.MAIN_CLIENT,
            searchQuery,
          ),
          like(clientTable.name, term),
          like(clientTable.email, term),
          like(clientTable.gst_number, term),
          like(clientTable.city, term),
          like(clientTable.contact_number, term),
          like(parentClientTable.name, term),
        )
      : undefined,
    scope.kind === "restricted"
      ? clientIds && clientIds.length > 0
        ? inArray(clientTable.id, clientIds)
        : eq(clientTable.id, -1)
      : undefined,
  );
};

// Main clients by name or by when they were added; ids break ties so pages
// never repeat or skip one.
const parentClientOrder = (sort: ClientSort | undefined) => {
  switch (sort) {
    case "name_desc":
      return [desc(parentClientTable.name), desc(parentClientTable.id)];
    case "newest":
      return [desc(parentClientTable.created_at), desc(parentClientTable.id)];
    case "oldest":
      return [asc(parentClientTable.created_at), asc(parentClientTable.id)];
    default:
      return [asc(parentClientTable.name), asc(parentClientTable.id)];
  }
};

// Branches and clients without a main client; newest first unless sorted.
const clientOrder = (sort: ClientSort | undefined) => {
  switch (sort) {
    case "name_asc":
      return [asc(clientTable.name), asc(clientTable.id)];
    case "name_desc":
      return [desc(clientTable.name), desc(clientTable.id)];
    case "oldest":
      return [asc(clientTable.created_at), asc(clientTable.id)];
    default:
      return [desc(clientTable.created_at), desc(clientTable.id)];
  }
};

// Contacts of the clients a user may see and of those clients' main clients;
// undefined for a full-access user.
const visibleContactsWhere = async (
  db: Database,
  clientIds: number[] | null,
) => {
  if (clientIds === null) return undefined;
  if (clientIds.length === 0) return eq(clientContactTable.id, -1);

  const parentClientIds = await parentClientIdsOfClients(db, clientIds);
  return or(
    inArray(clientContactTable.client_id, clientIds),
    parentClientIds.length > 0
      ? inArray(clientContactTable.parent_client_id, parentClientIds)
      : undefined,
  );
};

type WithClientCounts<T> = T & {
  contacts_count: number;
  work_order_number: number;
  proposal_number: number;
  sites_work_done: number;
};

// Adds the counts each client row on the clients list shows.
const withClientCounts = async <T extends { id: number }>(
  db: Database,
  clients: T[],
): Promise<WithClientCounts<T>[]> => {
  if (clients.length === 0) return [];

  const ids = clients.map((c) => c.id);

  const [contactCounts, workOrderCounts, proposalCounts, siteCounts] =
    await Promise.all([
      db
        .select({ client_id: clientContactTable.client_id, cnt: count() })
        .from(clientContactTable)
        .where(inArray(clientContactTable.client_id, ids))
        .groupBy(clientContactTable.client_id),
      db
        .select({ client_id: workOrderTable.client_id, cnt: count() })
        .from(workOrderTable)
        .where(inArray(workOrderTable.client_id, ids))
        .groupBy(workOrderTable.client_id),
      db
        .select({ client_id: proposalTable.client_id, cnt: count() })
        .from(proposalTable)
        .where(inArray(proposalTable.client_id, ids))
        .groupBy(proposalTable.client_id),
      db
        .select({
          client_id: workOrderTable.client_id,
          cnt: count(workOrderSiteTable.id),
        })
        .from(workOrderTable)
        .leftJoin(
          workOrderSiteTable,
          and(
            eq(workOrderSiteTable.work_order_id, workOrderTable.id),
            hasPhysicalSite,
          ),
        )
        .where(inArray(workOrderTable.client_id, ids))
        .groupBy(workOrderTable.client_id),
    ]);

  const contactMap = new Map(contactCounts.map((r) => [r.client_id, r.cnt]));
  const workOrderMap = new Map(
    workOrderCounts.map((r) => [r.client_id, r.cnt]),
  );
  const proposalMap = new Map(proposalCounts.map((r) => [r.client_id, r.cnt]));
  const siteMap = new Map(siteCounts.map((r) => [r.client_id, r.cnt]));

  return clients.map((client) => ({
    ...client,
    contacts_count: contactMap.get(client.id) ?? 0,
    work_order_number: workOrderMap.get(client.id) ?? 0,
    proposal_number: proposalMap.get(client.id) ?? 0,
    sites_work_done: siteMap.get(client.id) ?? 0,
  }));
};

export const clientQueryRouter = router({
  // Restricted users only see main clients that have a branch visible to them.
  getParentClients: protectedProcedure.query(
    handleQuery(async ({ ctx }) => {
      const scope = await getAccessScope(
        ctx.db,
        Number(ctx.user!.sub),
        ctx.user!.role,
      );
      const clientIds = await clientIdsVisibleToScope(ctx.db, scope);

      try {
        if (scope.kind === "full") {
          return await ctx.db
            .select({
              id: parentClientTable.id,
              code: parentClientTable.code,
              name: parentClientTable.name,
            })
            .from(parentClientTable)
            .orderBy(asc(parentClientTable.name));
        }

        if (!clientIds || clientIds.length === 0) return [];

        return await ctx.db
          .selectDistinct({
            id: parentClientTable.id,
            code: parentClientTable.code,
            name: parentClientTable.name,
          })
          .from(parentClientTable)
          .innerJoin(
            clientTable,
            eq(clientTable.parent_client_id, parentClientTable.id),
          )
          .where(inArray(clientTable.id, clientIds))
          .orderBy(asc(parentClientTable.name));
      } catch (error) {
        throw fromDatabaseError(error, "Fetching main clients");
      }
    }),
  ),

  // A few of the main clients the user can see, matching a search on their
  // code or name, for pickers that search as you type. The one already
  // picked comes too, so its name shows whatever the search.
  findParentClientOptions: protectedProcedure
    .input(
      z.object({
        search: z.string().trim().max(100).optional(),
        selected_id: z.number().int().positive().optional(),
        limit: z.number().int().min(1).max(50).default(20),
      }),
    )
    .query(
      handleQuery(async ({ input, ctx }) => {
        const scope = await getAccessScope(
          ctx.db,
          Number(ctx.user!.sub),
          ctx.user!.role,
        );
        const clientIds = await clientIdsVisibleToScope(ctx.db, scope);
        if (scope.kind !== "full" && (!clientIds || clientIds.length === 0)) {
          return { parentClients: [], has_more: false, selected: null };
        }

        const option = {
          id: parentClientTable.id,
          code: parentClientTable.code,
          name: parentClientTable.name,
        };
        // A full-access user sees every main client; others, those of the
        // clients they can see.
        const fromParents = (where: SQL | undefined) =>
          scope.kind === "full"
            ? ctx.db.select(option).from(parentClientTable).where(where)
            : ctx.db
                .selectDistinct(option)
                .from(parentClientTable)
                .innerJoin(
                  clientTable,
                  eq(clientTable.parent_client_id, parentClientTable.id),
                )
                .where(and(where, inArray(clientTable.id, clientIds!)));

        const term = input.search?.trim();
        const matching = term
          ? or(
              codeMatches(parentClientTable.code, CODE_PREFIX.MAIN_CLIENT, term),
              like(parentClientTable.name, `%${escapeLike(term)}%`),
            )
          : undefined;

        try {
          const [matches, selected] = await Promise.all([
            fromParents(matching)
              .orderBy(asc(parentClientTable.name), asc(parentClientTable.id))
              // One more than shown tells whether there are more.
              .limit(input.limit + 1),
            input.selected_id
              ? fromParents(eq(parentClientTable.id, input.selected_id)).limit(1)
              : Promise.resolve([]),
          ]);

          return {
            parentClients: matches.slice(0, input.limit),
            has_more: matches.length > input.limit,
            selected: selected[0] ?? null,
          };
        } catch (error) {
          throw fromDatabaseError(error, "Finding main client options");
        }
      }),
    ),

  // A main client's details and contact persons.
  getParentClient: protectedProcedure
    .input(clientSchemas.getParentClientSchema)
    .query(
      handleQuery(async ({ input, ctx }) => {
        try {
          const [parentClient] = await ctx.db
            .select({
              ...getTableColumns(parentClientTable),
              created_by_name: creatorTable.name,
            })
            .from(parentClientTable)
            .leftJoin(
              creatorTable,
              eq(parentClientTable.created_by, creatorTable.id),
            )
            .where(eq(parentClientTable.id, input.parentClientId));

          if (!parentClient) {
            throw notFound("Main client", input.parentClientId);
          }

          const scope = await getAccessScope(
            ctx.db,
            Number(ctx.user!.sub),
            ctx.user!.role,
          );
          await assertCanAccessParentClient(
            ctx.db,
            scope,
            input.parentClientId,
          );

          const contacts = await ctx.db
            .select()
            .from(clientContactTable)
            .where(eq(clientContactTable.parent_client_id, input.parentClientId))
            .orderBy(asc(clientContactTable.name), asc(clientContactTable.id));

          return { parentClient, contacts };
        } catch (error) {
          if (isAppError(error)) {
            throw error;
          }
          throw fromDatabaseError(error, "Fetching main client");
        }
      }),
    ),

  // Every client the user can see, with only what list filters show and
  // search by; also gives the states clients are in.
  getClientOptions: protectedProcedure.query(
    handleQuery(async ({ ctx }) => {
      const scope = await getAccessScope(
        ctx.db,
        Number(ctx.user!.sub),
        ctx.user!.role,
      );
      const clientIds = await clientIdsVisibleToScope(ctx.db, scope);

      try {
        return await ctx.db
          .select({
            id: clientTable.id,
            code: clientTable.code,
            name: clientTable.name,
            city: clientTable.city,
            state: clientTable.state,
            parent_client_name: parentClientTable.name,
          })
          .from(clientTable)
          .leftJoin(
            parentClientTable,
            eq(parentClientTable.id, clientTable.parent_client_id),
          )
          .where(clientListWhere({}, scope, clientIds))
          .orderBy(asc(clientTable.name), asc(clientTable.id));
      } catch (error) {
        throw fromDatabaseError(error, "Fetching client options");
      }
    }),
  ),

  // A few of the clients the user can see, matching a search on their code,
  // name, city or main client, for a picker that searches as you type. The
  // one already picked comes too, so its name shows whatever the search.
  findClientOptions: protectedProcedure
    .input(
      z.object({
        search: z.string().trim().max(100).optional(),
        selected_id: z.number().int().positive().optional(),
        limit: z.number().int().min(1).max(50).default(20),
      }),
    )
    .query(
      handleQuery(async ({ input, ctx }) => {
        const scope = await getAccessScope(
          ctx.db,
          Number(ctx.user!.sub),
          ctx.user!.role,
        );
        const clientIds = await clientIdsVisibleToScope(ctx.db, scope);
        const visible = clientListWhere({}, scope, clientIds);
        const option = {
          id: clientTable.id,
          code: clientTable.code,
          name: clientTable.name,
          city: clientTable.city,
          state: clientTable.state,
          parent_client_name: parentClientTable.name,
        };
        const fromClients = () =>
          ctx.db
            .select(option)
            .from(clientTable)
            .leftJoin(
              parentClientTable,
              eq(parentClientTable.id, clientTable.parent_client_id),
            );

        try {
          const [matches, selected] = await Promise.all([
            fromClients()
              .where(
                clientListWhere(
                  { searchQuery: input.search || undefined },
                  scope,
                  clientIds,
                ),
              )
              .orderBy(asc(clientTable.name), asc(clientTable.id))
              // One more than shown tells whether there are more.
              .limit(input.limit + 1),
            input.selected_id
              ? fromClients()
                  .where(and(visible, eq(clientTable.id, input.selected_id)))
                  .limit(1)
              : Promise.resolve([]),
          ]);

          return {
            clients: matches.slice(0, input.limit),
            has_more: matches.length > input.limit,
            selected: selected[0] ?? null,
          };
        } catch (error) {
          throw fromDatabaseError(error, "Finding client options");
        }
      }),
    ),

  // The states the user's clients are in, each once, for a filter.
  getClientStates: protectedProcedure.query(
    handleQuery(async ({ ctx }) => {
      const scope = await getAccessScope(
        ctx.db,
        Number(ctx.user!.sub),
        ctx.user!.role,
      );
      const clientIds = await clientIdsVisibleToScope(ctx.db, scope);

      try {
        const rows = await ctx.db
          .selectDistinct({ state: clientTable.state })
          .from(clientTable)
          .leftJoin(
            parentClientTable,
            eq(parentClientTable.id, clientTable.parent_client_id),
          )
          .where(clientListWhere({}, scope, clientIds))
          .orderBy(asc(clientTable.state));
        return rows.map((row) => row.state).filter(Boolean);
      } catch (error) {
        throw fromDatabaseError(error, "Fetching client states");
      }
    }),
  ),

  totalClientAndContact: protectedProcedure.query(
    handleQuery(async ({ ctx }) => {
      try {
        const scope = await getAccessScope(
          ctx.db,
          Number(ctx.user!.sub),
          ctx.user!.role,
        );
        const clientIds = await clientIdsVisibleToScope(ctx.db, scope);

        if (scope.kind === "restricted" && (!clientIds || clientIds.length === 0)) {
          return { totalClients: 0, totalContacts: 0 };
        }

        const clientWhere =
          scope.kind === "full"
            ? undefined
            : clientIds && clientIds.length > 0
              ? inArray(clientTable.id, clientIds)
              : eq(clientTable.id, -1);

        const clientsResult = await ctx.db
          .select({ count: count() })
          .from(clientTable)
          .where(clientWhere);

        // Main clients' contacts count too.
        const contactWhere = await visibleContactsWhere(ctx.db, clientIds);

        const contactsResult = await ctx.db
          .select({ count: count() })
          .from(clientContactTable)
          .where(contactWhere);

        return {
          totalClients: clientsResult[0]?.count ?? 0,
          totalContacts: contactsResult[0]?.count ?? 0,
        };
      } catch (error) {
        throw fromDatabaseError(error, "Fetching client and contact counts");
      }
    }),
  ),

  getClients: protectedProcedure.input(clientSchemas.getAllClientsSchema).query(
    handleQuery(async ({ input, ctx }) => {
      const scope = await getAccessScope(
        ctx.db,
        Number(ctx.user!.sub),
        ctx.user!.role,
      );
      const clientIds = await clientIdsVisibleToScope(ctx.db, scope);
      const clientQuery = clientListWhere(input, scope, clientIds);

      try {
        const clients = await ctx.db
          .select({
            ...getTableColumns(clientTable),
            parent_client_name: parentClientTable.name,
          })
          .from(clientTable)
          .leftJoin(
            parentClientTable,
            eq(parentClientTable.id, clientTable.parent_client_id),
          )
          .where(clientQuery)
          .orderBy(desc(clientTable.created_at));

        return await withClientCounts(ctx.db, clients);
      } catch (error) {
        throw fromDatabaseError(error, "Fetching clients");
      }
    }),
  ),

  // The clients page, paged so a main client always arrives with all of its
  // branches: main clients by name first, then clients without one.
  getClientGroups: protectedProcedure
    .input(clientSchemas.getClientGroupsSchema)
    .query(
      handleQuery(async ({ input, ctx }) => {
        const { page, limit, searchQuery, parentClientId, state, sort } =
          input;
        const isFiltered = !!searchQuery || !!parentClientId || !!state;

        const scope = await getAccessScope(
          ctx.db,
          Number(ctx.user!.sub),
          ctx.user!.role,
        );
        const clientIds = await clientIdsVisibleToScope(ctx.db, scope);
        const clientWhere = clientListWhere(input, scope, clientIds);
        const standaloneWhere = and(
          clientWhere,
          isNull(clientTable.parent_client_id),
        );

        const listClients = (where: SQL | undefined) =>
          ctx.db
            .select({
              ...getTableColumns(clientTable),
              parent_client_name: parentClientTable.name,
            })
            .from(clientTable)
            .leftJoin(
              parentClientTable,
              eq(parentClientTable.id, clientTable.parent_client_id),
            )
            .where(where);

        const countClients = async (where: SQL | undefined) => {
          const [row] = await ctx.db
            .select({ count: count() })
            .from(clientTable)
            .leftJoin(
              parentClientTable,
              eq(parentClientTable.id, clientTable.parent_client_id),
            )
            .where(where);
          return row?.count ?? 0;
        };

        try {
          // Main clients come first, a page at a time from the database, then
          // clients without one. Unfiltered, a full-access user also sees
          // main clients without branches. All columns are selected, as
          // DISTINCT can only order by them.
          const parentColumns = {
            ...getTableColumns(parentClientTable),
            created_by_name: creatorTable.name,
          };
          const creatorJoin = eq(parentClientTable.created_by, creatorTable.id);
          const offset = pageOffset(page, limit);
          const allParents = scope.kind === "full" && !isFiltered;
          const [pageParents, [parentCountRow]] = await Promise.all([
            allParents
              ? ctx.db
                  .select(parentColumns)
                  .from(parentClientTable)
                  .leftJoin(creatorTable, creatorJoin)
                  .orderBy(...parentClientOrder(sort))
                  .limit(limit)
                  .offset(offset)
              : ctx.db
                  .selectDistinct(parentColumns)
                  .from(parentClientTable)
                  .innerJoin(
                    clientTable,
                    eq(clientTable.parent_client_id, parentClientTable.id),
                  )
                  .leftJoin(creatorTable, creatorJoin)
                  .where(clientWhere)
                  .orderBy(...parentClientOrder(sort))
                  .limit(limit)
                  .offset(offset),
            allParents
              ? ctx.db.select({ count: count() }).from(parentClientTable)
              : ctx.db
                  .select({ count: countDistinct(parentClientTable.id) })
                  .from(parentClientTable)
                  .innerJoin(
                    clientTable,
                    eq(clientTable.parent_client_id, parentClientTable.id),
                  )
                  .where(clientWhere),
          ]);
          const parentTotal = Number(parentCountRow?.count ?? 0);
          const standaloneLimit = limit - pageParents.length;
          const standaloneOffset = Math.max(0, offset - parentTotal);

          const branchRows =
            pageParents.length === 0
              ? []
              : await listClients(
                  and(
                    clientWhere,
                    inArray(
                      clientTable.parent_client_id,
                      pageParents.map((parent) => parent.id),
                    ),
                  ),
                ).orderBy(...clientOrder(sort));

          const standaloneRows =
            standaloneLimit === 0
              ? []
              : await listClients(standaloneWhere)
                  .orderBy(...clientOrder(sort))
                  .limit(standaloneLimit)
                  .offset(standaloneOffset);

          const pageParentIds = pageParents.map((parent) => parent.id);
          const [standaloneTotal, totalClients, clients, parentContactCounts] =
            await Promise.all([
              countClients(standaloneWhere),
              countClients(clientWhere),
              withClientCounts(ctx.db, [...branchRows, ...standaloneRows]),
              pageParentIds.length === 0
                ? []
                : ctx.db
                    .select({
                      parent_client_id: clientContactTable.parent_client_id,
                      cnt: count(),
                    })
                    .from(clientContactTable)
                    .where(
                      inArray(clientContactTable.parent_client_id, pageParentIds),
                    )
                    .groupBy(clientContactTable.parent_client_id),
            ]);
          const parentContactMap = new Map(
            parentContactCounts.map((r) => [r.parent_client_id, r.cnt]),
          );

          return {
            groups: pageParents.map((parent) => ({
              parentClient: {
                ...parent,
                contacts_count: parentContactMap.get(parent.id) ?? 0,
              },
              branches: clients.filter(
                (client) => client.parent_client_id === parent.id,
              ),
            })),
            standalone: clients.filter(
              (client) => client.parent_client_id === null,
            ),
            // Every client matching the filters, branches included.
            totalClients,
            totalStandalone: standaloneTotal,
            pagination: buildPagination({
              page,
              limit,
              total: parentTotal + standaloneTotal,
              shown: pageParents.length + standaloneRows.length,
            }),
          };
        } catch (error) {
          throw fromDatabaseError(error, "Fetching client groups");
        }
      }),
    ),

  getClient: protectedProcedure.input(clientSchemas.getClientSchema).query(
    handleQuery(async ({ input, ctx }) => {
      try {
        const scope = await getAccessScope(
          ctx.db,
          Number(ctx.user!.sub),
          ctx.user!.role,
        );

        const client = await ctx.db
          .select({
            ...getTableColumns(clientTable),
            parent_client_name: parentClientTable.name,
            created_by_name: creatorTable.name,
          })
          .from(clientTable)
          .leftJoin(
            parentClientTable,
            eq(parentClientTable.id, clientTable.parent_client_id),
          )
          .leftJoin(creatorTable, eq(clientTable.created_by, creatorTable.id))
          .where(eq(clientTable.id, input.clientId));

        if (client.length === 0) {
          throw notFound("Client", input.clientId);
        }

        await assertCanAccessClient(ctx.db, scope, input.clientId);

        const clientUsers = await ctx.db
          .select()
          .from(clientContactTable)
          .where(eq(clientContactTable.client_id, input.clientId));

        let workOrderWhere = eq(workOrderTable.client_id, input.clientId);
        if (scope.kind === "restricted" && scope.ui === "office") {
          if (scope.officeIds.length > 0) {
            workOrderWhere = and(
              workOrderWhere,
              inArray(workOrderTable.office_id, scope.officeIds),
            )!;
          }
        } else if (
          scope.kind === "restricted" &&
          scope.ui === "wo_site_upload" &&
          scope.workOrderIdsFromSiteAssignment.length > 0
        ) {
          workOrderWhere = and(
            workOrderWhere,
            inArray(workOrderTable.id, scope.workOrderIdsFromSiteAssignment),
          )!;
        }

        // The client's totals, counted and added up by the database. A
        // pending work order whose schedule of rates is used up counts as
        // completed.
        const [[completedRow], [siteRow], [budgetRow], [incomeRow]] =
          await Promise.all([
            ctx.db
              .select({ count: count() })
              .from(workOrderTable)
              .where(
                and(
                  workOrderWhere,
                  or(
                    eq(workOrderTable.status, "completed"),
                    and(
                      eq(workOrderTable.status, "pending"),
                      sorFullyConsumedSql(),
                    ),
                  ),
                ),
              ),
            ctx.db
              .select({ count: count() })
              .from(workOrderSiteTable)
              .innerJoin(
                workOrderTable,
                eq(workOrderSiteTable.work_order_id, workOrderTable.id),
              )
              .where(and(workOrderWhere, hasPhysicalSite)),
            ctx.db
              .select({ total: sum(scheduleOfRatesTable.total_cost) })
              .from(scheduleOfRatesTable)
              .innerJoin(
                workOrderTable,
                eq(scheduleOfRatesTable.work_order_id, workOrderTable.id),
              )
              .where(workOrderWhere),
            // Only bioremediation completion earns income; restoration
            // tracks its expenses alone.
            ctx.db
              .select({ total: sum(bioremediationContSoilTable.amount) })
              .from(bioremediationContSoilTable)
              .innerJoin(
                workOrderSiteTable,
                eq(
                  bioremediationContSoilTable.work_order_site_id,
                  workOrderSiteTable.id,
                ),
              )
              .innerJoin(
                workOrderTable,
                eq(workOrderSiteTable.work_order_id, workOrderTable.id),
              )
              .where(
                and(
                  workOrderWhere,
                  eq(bioremediationContSoilTable.type, "completion"),
                ),
              ),
          ]);
        const completedWorkOrders = Number(completedRow?.count ?? 0);
        const siteCount = Number(siteRow?.count ?? 0);
        const totalBudgetAmount = Number(budgetRow?.total ?? 0);
        const totalExpenseAmount = Number(incomeRow?.total ?? 0);

        return {
          client: client[0],
          clientUsers,
          siteCount,
          completedWorkOrders,
          totalBudgetAmount,
          totalExpenseAmount,
        };
      } catch (error) {
        if (isAppError(error)) {
          throw error;
        }
        throw fromDatabaseError(error, "Fetching client details");
      }
    }),
  ),

  getAllClientContacts: protectedProcedure
    .input(clientSchemas.getAllClientContactsSchema)
    .query(
      handleQuery(async ({ input, ctx }) => {
        const { searchQuery, clientId, sort, page, limit } = input;

        const scope = await getAccessScope(
          ctx.db,
          Number(ctx.user!.sub),
          ctx.user!.role,
        );
        const clientIds = await clientIdsVisibleToScope(ctx.db, scope);

        if (
          scope.kind === "restricted" &&
          (!clientIds || clientIds.length === 0)
        ) {
          return {
            contacts: [],
            pagination: buildPagination({ page, limit, total: 0, shown: 0 }),
          };
        }

        let contactQuery: SQL | undefined = undefined;

        if (clientId && clientId !== "all") {
          contactQuery = eq(clientContactTable.client_id, parseInt(clientId));
        }

        if (searchQuery && searchQuery.trim() !== "") {
          const term = `%${escapeLike(searchQuery)}%`;
          const searchCondition = or(
            like(clientContactTable.name, term),
            like(clientContactTable.email, term),
            like(clientContactTable.contact_number, term),
            like(clientContactTable.designation, term),
            like(clientTable.name, term),
            like(parentClientTable.name, term),
          );
          contactQuery = contactQuery
            ? and(contactQuery, searchCondition)
            : searchCondition;
        }

        contactQuery = and(
          contactQuery,
          await visibleContactsWhere(ctx.db, clientIds),
        );

        const contactOrder =
          sort === "oldest"
            ? [asc(clientContactTable.id)]
            : sort === "name_asc"
              ? [asc(clientContactTable.name), asc(clientContactTable.id)]
              : sort === "name_desc"
                ? [desc(clientContactTable.name), desc(clientContactTable.id)]
                : [desc(clientContactTable.id)];

        try {
          // The client or main client is joined for its name, which the
          // search matches too.
          const contactList = ctx.db
            .select({
              ...getTableColumns(clientContactTable),
              client_name: sql<string>`coalesce(${clientTable.name}, ${parentClientTable.name})`,
            })
            .from(clientContactTable)
            .leftJoin(clientTable, eq(clientTable.id, clientContactTable.client_id))
            .leftJoin(
              parentClientTable,
              eq(parentClientTable.id, clientContactTable.parent_client_id),
            )
            .where(contactQuery)
            .orderBy(...contactOrder);

          const contacts = page
            ? await contactList.limit(limit).offset(pageOffset(page, limit))
            : await contactList;

          let total = contacts.length;
          if (page) {
            const [totalResult] = await ctx.db
              .select({ count: count() })
              .from(clientContactTable)
              .leftJoin(clientTable, eq(clientTable.id, clientContactTable.client_id))
              .leftJoin(
                parentClientTable,
                eq(parentClientTable.id, clientContactTable.parent_client_id),
              )
              .where(contactQuery);
            total = totalResult?.count ?? 0;
          }

          return {
            contacts,
            pagination: buildPagination({
              page,
              limit,
              total,
              shown: contacts.length,
            }),
          };
        } catch (error) {
          throw fromDatabaseError(error, "Fetching client contacts");
        }
      }),
    ),

  getClientContacts: protectedProcedure
    .input(clientSchemas.getClientContactsSchema)
    .query(
      handleQuery(async ({ input, ctx }) => {
        try {
          const scope = await getAccessScope(
            ctx.db,
            Number(ctx.user!.sub),
            ctx.user!.role,
          );
          if (input.clientId) {
            await assertCanAccessClient(ctx.db, scope, input.clientId);
          } else {
            await assertCanAccessParentClient(
              ctx.db,
              scope,
              input.parentClientId!,
            );
          }

          return await ctx.db
            .select()
            .from(clientContactTable)
            .where(
              input.clientId
                ? eq(clientContactTable.client_id, input.clientId)
                : eq(clientContactTable.parent_client_id, input.parentClientId!),
            )
            .orderBy(asc(clientContactTable.name), asc(clientContactTable.id));
        } catch (error) {
          if (isAppError(error)) {
            throw error;
          }
          throw fromDatabaseError(error, "Fetching client contacts");
        }
      }),
    ),

  getClientContact: protectedProcedure
    .input(clientSchemas.getClientContactSchema)
    .query(
      handleQuery(async ({ input, ctx }) => {
        try {
          const contact = await ctx.db
            .select()
            .from(clientContactTable)
            .where(eq(clientContactTable.id, input.clientContactId));

          if (contact.length === 0) {
            throw notFound("Client contact", input.clientContactId);
          }

          const scope = await getAccessScope(
            ctx.db,
            Number(ctx.user!.sub),
            ctx.user!.role,
          );
          const { client_id, parent_client_id } = contact[0]!;
          if (client_id) {
            await assertCanAccessClient(ctx.db, scope, client_id);
          } else {
            await assertCanAccessParentClient(ctx.db, scope, parent_client_id!);
          }

          return contact[0];
        } catch (error) {
          if (isAppError(error)) {
            throw error;
          }
          throw fromDatabaseError(error, "Fetching client contact");
        }
      }),
    ),

  getClientWithContacts: protectedProcedure
    .input(clientSchemas.getClientSchema)
    .query(
      handleQuery(async ({ input, ctx }) => {
        try {
          const scope = await getAccessScope(
            ctx.db,
            Number(ctx.user!.sub),
            ctx.user!.role,
          );

          const client = await ctx.db
            .select()
            .from(clientTable)
            .where(eq(clientTable.id, input.clientId));

          if (client.length === 0) {
            throw notFound("Client", input.clientId);
          }

          await assertCanAccessClient(ctx.db, scope, input.clientId);

          const contacts = await ctx.db
            .select()
            .from(clientContactTable)
            .where(eq(clientContactTable.client_id, input.clientId));

          return {
            client: client[0],
            contacts,
          };
        } catch (error) {
          if (isAppError(error)) {
            throw error;
          }
          throw fromDatabaseError(error, "Fetching client with contacts");
        }
      }),
    ),

  getClientsWithContacts: protectedProcedure.query(
    handleQuery(async ({ ctx }) => {
      try {
        const scope = await getAccessScope(
          ctx.db,
          Number(ctx.user!.sub),
          ctx.user!.role,
        );
        const clientIds = await clientIdsVisibleToScope(ctx.db, scope);

        if (
          scope.kind === "restricted" &&
          (!clientIds || clientIds.length === 0)
        ) {
          return [];
        }

        const clients = await ctx.db
          .select()
          .from(clientTable)
          .where(
            scope.kind === "full"
              ? undefined
              : inArray(clientTable.id, clientIds!),
          );

        const allContacts = await ctx.db
          .select()
          .from(clientContactTable)
          .where(
            scope.kind === "full"
              ? undefined
              : inArray(clientContactTable.client_id, clientIds!),
          );

        return clients.map((client: any) => ({
          ...client,
          contacts: allContacts.filter(
            (contact: any) => contact.client_id === client.id,
          ),
        }));
      } catch (error) {
        throw fromDatabaseError(error, "Fetching clients with contacts");
      }
    }),
  ),
});
