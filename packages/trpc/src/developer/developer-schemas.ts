import { z } from "zod";

export const tableName = z.string().trim().min(1).max(64);

// The rows a call means: those ticked, or every row matching the search and
// column filter.
export const rowSelection = z
  .object({
    ids: z.array(z.number().int().positive()).max(5000).optional(),
    search: z.string().trim().max(200).optional(),
    filter: z
      .object({
        column: z.string().min(1).max(64),
        value: z.string().max(1000).nullable(),
      })
      .optional(),
  })
  .default({});

export type RowSelectionInput = z.infer<typeof rowSelection>;
