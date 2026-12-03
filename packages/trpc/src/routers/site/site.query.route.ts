import { and, count, desc, eq, like, or, getTableColumns } from "drizzle-orm";
import { schema } from "@pkg/db";
import { router } from "../../trpc";
import { protectedProcedure } from "../../core";
import {
  assertCanAccessOffice,
  getAccessScope,
} from "../../access-scope";
import { fromDatabaseError } from "../../errors";
import { handleQuery } from "../../helper/typed-handler";
import { siteSchemas } from "@pkg/schema";
import { escapeLike } from "../../helper/escape-like";
import { CODE_PREFIX } from "@pkg/utils";
import { codeMatches } from "../../helper/record-code";
import { creatorTable } from "../../helper/created-by";

const { siteTable } = schema;

export const siteQueryRouter = router({
  getSitesByOfficeId: protectedProcedure
    .input(siteSchemas.getAllSitesByOfficeIdSchema)
    .query(
      handleQuery(async ({ input, ctx }) => {
        const { office_id, page, limit, searchQuery } = input;
        const offset = (page - 1) * limit;

        try {
          const scope = await getAccessScope(
            ctx.db,
            Number(ctx.user!.sub),
            ctx.user!.role,
          );
          await assertCanAccessOffice(ctx.db, scope, office_id);

          const whereClause = and(
            eq(siteTable.office_id, office_id),
            searchQuery && searchQuery.trim() !== ""
              ? or(
                  codeMatches(siteTable.code, CODE_PREFIX.SITE, searchQuery),
                  like(siteTable.name, `%${escapeLike(searchQuery)}%`),
                  like(siteTable.address, `%${escapeLike(searchQuery)}%`),
                  like(siteTable.city, `%${escapeLike(searchQuery)}%`),
                )
              : undefined,
          );

          const [countResult] = await ctx.db
            .select({ count: count(siteTable.id) })
            .from(siteTable)
            .where(whereClause);

          const totalCount = countResult?.count ?? 0;

          const sites = await ctx.db
            .select({
              ...getTableColumns(siteTable),
              created_by_name: creatorTable.name,
            })
            .from(siteTable)
            .leftJoin(creatorTable, eq(siteTable.created_by, creatorTable.id))
            .where(whereClause)
            // The id breaks ties so sites never repeat or go missing across pages.
            .orderBy(desc(siteTable.created_at), desc(siteTable.id))
            .limit(limit)
            .offset(offset);

          return {
            sites,
            totalCount,
            hasMore: offset + sites.length < totalCount,
          };
        } catch (error) {
          throw fromDatabaseError(error, "Fetching paginated sites");
        }
      }),
    ),

  getSite: protectedProcedure.input(siteSchemas.getSiteSchema).query(
    handleQuery(async ({ input, ctx }) => {
      try {
        const scope = await getAccessScope(
          ctx.db,
          Number(ctx.user!.sub),
          ctx.user!.role,
        );

        const [site] = await ctx.db
          .select()
          .from(siteTable)
          .where(eq(siteTable.id, input.siteId))
          .limit(1);

        if (site) {
          await assertCanAccessOffice(ctx.db, scope, site.office_id);
        }

        return site;
      } catch (error) {
        throw fromDatabaseError(error, "Fetching site");
      }
    }),
  ),
});
