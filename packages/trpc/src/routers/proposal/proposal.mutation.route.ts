import { eq } from "drizzle-orm";
import { schema } from "@pkg/db";
import { CODE_PREFIX, constants } from "@pkg/utils";
import { router } from "../../trpc";
import { adminProcedure } from "../../middleware";
import { notFound, fromDatabaseError, businessRule } from "../../errors";
import { handleMutation } from "../../helper/typed-handler";
import { nextCode } from "../../helper/record-code";
import { proposalSchemas } from "@pkg/schema";
import { creatorOf } from "../../helper/created-by";

const { proposalTable, clientTable, officeTable } = schema;

export const proposalMutationRouter = router({
  createProposal: adminProcedure
    .input(proposalSchemas.createProposalSchema)
    .mutation(
      handleMutation(async ({ input, ctx }) => {
        const client = await ctx.db
          .select()
          .from(clientTable)
          .where(eq(clientTable.id, input.client_id));

        if (client.length === 0) {
          throw notFound("Client", input.client_id, {
            userMessage: "The selected client doesn't exist.",
          });
        }

        const office = await ctx.db
          .select()
          .from(officeTable)
          .where(eq(officeTable.id, input.office_id));

        if (office.length === 0) {
          throw notFound("Office", input.office_id, {
            userMessage: "The selected office doesn't exist.",
          });
        }

        try {
          // Numbered in the transaction that adds it, so two proposals
          // added at once can't take the same code.
          const { proposalId, code } = await ctx.db.transaction(async (tx) => {
            const code = await nextCode(
              tx,
              proposalTable,
              CODE_PREFIX.PROPOSAL,
            );
            const [result] = await tx.insert(proposalTable).values({
              ...input,
              code,
              created_by: creatorOf(ctx),
              // Legacy single-document column, kept until it is dropped.
              document_key: input.documents[0]!.url,
              status: constants.PROPOSAL_STATUS.PENDING,
            });
            return { proposalId: result.insertId, code };
          });

          return { success: true, proposalId, code };
        } catch (error) {
          throw fromDatabaseError(error, "Creating proposal");
        }
      }),
    ),

  // Admins can correct a proposal whatever its status.
  updateProposal: adminProcedure
    .input(proposalSchemas.updateProposalSchema)
    .mutation(
      handleMutation(async ({ input, ctx }) => {
        const { proposal_id, ...details } = input;

        const [proposal] = await ctx.db
          .select({ id: proposalTable.id })
          .from(proposalTable)
          .where(eq(proposalTable.id, proposal_id));

        if (!proposal) {
          throw notFound("Proposal", proposal_id);
        }

        const [office] = await ctx.db
          .select({ id: officeTable.id })
          .from(officeTable)
          .where(eq(officeTable.id, details.office_id));

        if (!office) {
          throw notFound("Office", details.office_id, {
            userMessage: "The selected office doesn't exist.",
          });
        }

        try {
          await ctx.db
            .update(proposalTable)
            .set({
              ...details,
              // Legacy single-document column, kept until it is dropped.
              document_key: details.documents[0]!.url,
            })
            .where(eq(proposalTable.id, proposal_id));

          return { success: true };
        } catch (error) {
          throw fromDatabaseError(error, "Updating proposal");
        }
      }),
    ),

  approveProposal: adminProcedure
    .input(proposalSchemas.approveProposalSchema)
    .mutation(
      handleMutation(async ({ input, ctx }) => {
        const [proposal] = await ctx.db
          .select()
          .from(proposalTable)
          .where(eq(proposalTable.id, input.proposal_id));

        if (!proposal) {
          throw notFound("Proposal", input.proposal_id);
        }

        if (proposal.status !== constants.PROPOSAL_STATUS.PENDING) {
          throw businessRule(
            `Only pending proposals can be approved (current status: ${proposal.status}).`,
          );
        }

        try {
          await ctx.db
            .update(proposalTable)
            .set({ status: constants.PROPOSAL_STATUS.APPROVED })
            .where(eq(proposalTable.id, input.proposal_id));

          return { success: true };
        } catch (error) {
          throw fromDatabaseError(error, "Approving proposal");
        }
      }),
    ),

  rejectProposal: adminProcedure
    .input(proposalSchemas.rejectProposalSchema)
    .mutation(
      handleMutation(async ({ input, ctx }) => {
        const [proposal] = await ctx.db
          .select()
          .from(proposalTable)
          .where(eq(proposalTable.id, input.proposal_id));

        if (!proposal) {
          throw notFound("Proposal", input.proposal_id);
        }

        if (proposal.status !== constants.PROPOSAL_STATUS.PENDING) {
          throw businessRule(
            `Only pending proposals can be rejected (current status: ${proposal.status}).`,
          );
        }

        try {
          await ctx.db
            .update(proposalTable)
            .set({ status: constants.PROPOSAL_STATUS.REJECTED })
            .where(eq(proposalTable.id, input.proposal_id));

          return { success: true };
        } catch (error) {
          throw fromDatabaseError(error, "Rejecting proposal");
        }
      }),
    ),
});
