import { router } from "./trpc";
import { officeMutationRouter } from "./routers/office/office.mutation.route";
import { officeQueryRouter } from "./routers/office/office.query.route";
import { siteMutationRouter } from "./routers/site/site.mutation.route";
import { siteQueryRouter } from "./routers/site/site.query.route";
import { userMutationRouter } from "./routers/user/user.mutation.route";
import { userQueryRouter } from "./routers/user/user.query.route";
import { authQueryRouter } from "./routers/auth/auth.query.route";
import { clientMutationRouter } from "./routers/client/client.mutation.route";
import { clientQueryRouter } from "./routers/client/client.query.route";
import { workOrderMutationRouter } from "./routers/work-order/work-mutation.mutation.route";
import { workOrderQueryRouter } from "./routers/work-order/work-order.query.route";
import { workOrderSiteQueryRouter } from "./routers/work-order-site/work-order-site.query.route";
import { workOrderSiteMutationRouter } from "./routers/work-order-site/work-order-site.mutation.route";
import { proposalMutationRouter } from "./routers/proposal/proposal.mutation.route";
import { proposalQueryRouter } from "./routers/proposal/proposal.query.route";
import { contractorQueryRouter } from "./routers/contractor/contractor.query.route";
import { contractorMutationRouter } from "./routers/contractor/contractor.mutation.route";
import { restorationQueryRouter } from "./routers/restoration/restoration.query.route";
import { restorationMutationRouter } from "./routers/restoration/restoration.mutation.route";
import { siteContractorQueryRouter } from "./routers/site-contractor/site-contractor.query.route";
import { siteContractorMutationRouter } from "./routers/site-contractor/site-contractor.mutation.route";
import { jobOrderQueryRouter } from "./routers/job-order/job-order.query.route";
import { jobOrderMutationRouter } from "./routers/job-order/job-order.mutation.route";
import { contractOrderQueryRouter } from "./routers/contract-order/contract-order.query.route";
import { contractOrderMutationRouter } from "./routers/contract-order/contract-order.mutation.route";
import { expenseQueryRouter } from "./routers/expense/expense.query.route";
import { expenseMutationRouter } from "./routers/expense/expense.mutation.route";
import { sharePointQueryRouter } from "./routers/sharepoint/sharepoint.query.route";
import { sharePointMutationRouter } from "./routers/sharepoint/sharepoint.mutation.route";
import { dashboardQueryRouter } from "./routers/dashboard/dashboard.query.route";
import { recordCodeQueryRouter } from "./routers/record-code/record-code.query.route";
import { activityLogQueryRouter } from "./routers/activity-log/activity-log.query.route";
import { developerQueryRouter } from "./routers/developer/developer.query.route";
import { developerMutationRouter } from "./routers/developer/developer.mutation.route";
import { publicProcedure } from "./middleware";

export const appRouter = router({

  default: publicProcedure.query(() => {
    return { message: "Working" };
  }),

  authQuery: authQueryRouter,

  userMutation: userMutationRouter,
  userQuery: userQueryRouter,

  officeMutation: officeMutationRouter,
  officeQuery: officeQueryRouter,

  siteMutation: siteMutationRouter,
  siteQuery: siteQueryRouter,

  clientMutation: clientMutationRouter,
  clientQuery: clientQueryRouter,

  workOrderMutation: workOrderMutationRouter,
  workOrderQuery: workOrderQueryRouter,

  workOrderSiteQuery: workOrderSiteQueryRouter,
  workOrderSiteMutation: workOrderSiteMutationRouter,

  proposalMutation: proposalMutationRouter,
  proposalQuery: proposalQueryRouter,

  contractorQuery: contractorQueryRouter,
  contractorMutation: contractorMutationRouter,

  restorationQuery: restorationQueryRouter,
  restorationMutation: restorationMutationRouter,

  siteContractorQuery: siteContractorQueryRouter,
  siteContractorMutation: siteContractorMutationRouter,

  jobOrderQuery: jobOrderQueryRouter,
  jobOrderMutation: jobOrderMutationRouter,

  contractOrderQuery: contractOrderQueryRouter,
  contractOrderMutation: contractOrderMutationRouter,

  expenseQuery: expenseQueryRouter,
  expenseMutation: expenseMutationRouter,

  sharePointQuery: sharePointQueryRouter,
  sharePointMutation: sharePointMutationRouter,

  dashboardQuery: dashboardQueryRouter,

  recordCodeQuery: recordCodeQueryRouter,

  activityLogQuery: activityLogQueryRouter,

  developerQuery: developerQueryRouter,
  developerMutation: developerMutationRouter,
});

export type AppRouter = typeof appRouter;

export type {
  TrpcContext,
  TrpcUser,
  TrpcAuthenticatedContext,
  TrpcAppEnv,
} from "./context";

export type { Database } from "@pkg/db";

export {
  publicProcedure,
  protectedProcedure,
  adminProcedure,
  operatorProcedure,
  requirePermission,
  USER_ROLES,
} from "./middleware";

export type { UserRole } from "./middleware";

export * from "./validation";

export * from "./schemas";

export * from "./errors";

export * from "@pkg/schema";
