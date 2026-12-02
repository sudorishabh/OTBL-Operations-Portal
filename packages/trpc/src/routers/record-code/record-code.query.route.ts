import { schema } from "@pkg/db";
import { recordCodeSchemas } from "@pkg/schema";
import { CODE_PREFIX } from "@pkg/utils";
import { router } from "../../trpc";
import { protectedProcedure } from "../../core";
import { fromDatabaseError } from "../../errors";
import { handleQuery } from "../../helper/typed-handler";
import { previewCode, type CodedTable } from "../../helper/record-code";
import { previewWorkOrderCode } from "../work-order/work-order-code";

const {
  userTable,
  officeTable,
  siteTable,
  clientTable,
  parentClientTable,
  contractorTable,
  contractOrderTable,
  proposalTable,
  jobOrderTable,
  workOrderSiteOperatorUploadTable,
} = schema;

// The table each kind of record numbered under a prefix is kept in.
const CODED_TABLES: Record<keyof typeof CODE_PREFIX, CodedTable> = {
  USER: userTable,
  OFFICE: officeTable,
  SITE: siteTable,
  CLIENT: clientTable,
  MAIN_CLIENT: parentClientTable,
  VENDOR: contractorTable,
  PURCHASE_ORDER: contractOrderTable,
  SUB_CONTRACT: contractOrderTable,
  PROPOSAL: proposalTable,
  JOB_ORDER: jobOrderTable,
  OPERATOR_UPLOAD: workOrderSiteOperatorUploadTable,
};

export const recordCodeQueryRouter = router({
  // The code a record added now would get, for the form adding it to show.
  // The record is numbered again as it is saved, so it can end up with the
  // code after this one when someone else adds one first.
  getNextCode: protectedProcedure
    .input(recordCodeSchemas.getNextCodeSchema)
    .query(
      handleQuery(async ({ input, ctx }) => {
        try {
          if (input.kind === "WORK_ORDER") {
            return previewWorkOrderCode(ctx.db, input.start_date ?? new Date());
          }
          return previewCode(
            ctx.db,
            CODED_TABLES[input.kind],
            CODE_PREFIX[input.kind],
          );
        } catch (error) {
          throw fromDatabaseError(error, "Working out the next code");
        }
      }),
    ),
});
