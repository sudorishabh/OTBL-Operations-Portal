import { desc, eq } from "drizzle-orm";
import { schema, type Database } from "@pkg/db";
import { financialYearOf, formatWorkOrderCode } from "@pkg/utils";

const { workOrderTable } = schema;

type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

// The code a new work order starting on this date gets, such as
// 2025-26(10)OTBL163, and the numbers it is made of. Holds the last numbers
// when asked to.
const workOrderCodeFor = async (
  db: Pick<Transaction, "select">,
  startDate: Date,
  { lock }: { lock: boolean },
) => {
  const financialYear = financialYearOf(startDate);

  const overallQuery = db
    .select({ serial: workOrderTable.serial })
    .from(workOrderTable)
    .orderBy(desc(workOrderTable.serial))
    .limit(1);
  const [overall] = await (lock ? overallQuery.for("update") : overallQuery);

  const inYearQuery = db
    .select({ fySerial: workOrderTable.fy_serial })
    .from(workOrderTable)
    .where(eq(workOrderTable.financial_year, financialYear))
    .orderBy(desc(workOrderTable.fy_serial))
    .limit(1);
  const [inYear] = await (lock ? inYearQuery.for("update") : inYearQuery);

  const parts = {
    financial_year: financialYear,
    fy_serial: (inYear?.fySerial ?? 0) + 1,
    serial: (overall?.serial ?? 0) + 1,
  };

  return {
    ...parts,
    code: formatWorkOrderCode({
      financialYear: parts.financial_year,
      fySerial: parts.fy_serial,
      serial: parts.serial,
    }),
  };
};

// Called in the transaction that creates the work order, it holds the last
// numbers until then, so two work orders created at once can't take the same
// ones. The unique indexes on the numbers catch any that slip through.
export const nextWorkOrderCode = (tx: Transaction, startDate: Date) =>
  workOrderCodeFor(tx, startDate, { lock: true });

// The code a work order created now would get, for its form to show. Nothing
// is held, so one someone else creates first takes it.
export const previewWorkOrderCode = async (db: Database, startDate: Date) =>
  (await workOrderCodeFor(db, startDate, { lock: false })).code;
