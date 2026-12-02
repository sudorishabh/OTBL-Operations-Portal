import { desc, eq, like, or } from "drizzle-orm";
import type { MySqlColumn, MySqlTable } from "drizzle-orm/mysql-core";
import type { Database } from "@pkg/db";
import { formatCode, typedCode, type CodePrefix } from "@pkg/utils";
import { escapeLike } from "./escape-like";

type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

// A table whose records are known by a code.
export type CodedTable = MySqlTable & { id: MySqlColumn; code: MySqlColumn };

// The code after the newest record's with the same prefix, such as USR-0008
// after USR-0007, so a table can hold two kinds of code. Holds the newest
// record's row when asked to.
const codeAfterNewest = async (
  db: Pick<Transaction, "select">,
  table: CodedTable,
  prefix: CodePrefix,
  { lock }: { lock: boolean },
) => {
  const query = db
    .select({ code: table.code })
    .from(table)
    .where(like(table.code, `${prefix}-%`))
    .orderBy(desc(table.id))
    .limit(1);
  const [newest] = await (lock ? query.for("update") : query);

  const lastSerial = newest
    ? Number(String(newest.code).replace(/\D/g, "")) || 0
    : 0;
  return formatCode(prefix, lastSerial + 1);
};

// The code the next record gets. Called in the transaction that adds the
// record, it holds the newest record's row until then, so two records added
// at once can't take the same code. The unique index on the code catches any
// that slip through.
export const nextCode = (
  tx: Transaction,
  table: CodedTable,
  prefix: CodePrefix,
) => codeAfterNewest(tx, table, prefix, { lock: true });

// The code a record added now would get, for its form to show. Nothing is
// held, so a record someone else adds first takes it, and this one then gets
// the code after.
export const previewCode = (
  db: Database,
  table: CodedTable,
  prefix: CodePrefix,
) => codeAfterNewest(db, table, prefix, { lock: false });

// A search against a code column: part of the code, or the code typed short,
// such as "usr 7" for USR-0007.
export const codeMatches = (
  column: MySqlColumn,
  prefix: CodePrefix,
  search: string,
) => {
  const code = typedCode(prefix, search);
  return or(
    like(column, `%${escapeLike(search.trim())}%`),
    code ? eq(column, code) : undefined,
  );
};
