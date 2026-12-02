import { z } from "zod";
import { CODE_PREFIX } from "@pkg/utils";
import { dateValidator } from "../validators";

type CodedRecordKind = "WORK_ORDER" | keyof typeof CODE_PREFIX;

// Every kind of record given a code when it is added: work orders, numbered
// by financial year, and those numbered under a prefix.
export const codedRecordKinds: [CodedRecordKind, ...CodedRecordKind[]] = [
  "WORK_ORDER",
  ...(Object.keys(CODE_PREFIX) as (keyof typeof CODE_PREFIX)[]),
];

// The code a record of this kind added now would get. A work order's code
// depends on the financial year it starts in, today's when no date is given.
export const getNextCodeSchema = z.object({
  kind: z.enum(codedRecordKinds),
  start_date: dateValidator.optional(),
});
