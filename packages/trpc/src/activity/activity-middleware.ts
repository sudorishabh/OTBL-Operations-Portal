import { eq } from "drizzle-orm";
import { schema, type Database } from "@pkg/db";
import { t } from "../trpc";
import {
  ACTIVITIES,
  type ActivityChange,
  type ActivityDef,
} from "./activities";
import { describeRecord, readRecord } from "./activity-entities";

const { activityLogTable, userTable } = schema;

type Row = Record<string, unknown>;

// Columns the history leaves out: bookkeeping, and anything secret.
const HIDDEN_FIELDS = new Set([
  "id",
  "created_at",
  "updated_at",
  "created_by",
  "password",
  "token",
  "document_key",
]);

// A value kept short enough to read in the history.
const MAX_VALUE_LENGTH = 300;

// Several records added in one go are each recorded, up to this many.
const MAX_RECORDS_PER_CALL = 50;

// A stored file, as the documents lists keep them.
const isDocument = (value: unknown): value is { url: string; name?: string } =>
  !!value && typeof value === "object" && "url" in value;

// A value as text: dates as ISO, files by name, other lists and objects as
// JSON, all cut short.
const asText = (value: unknown): string | null => {
  if (value === null || value === undefined || value === "") return null;
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value) && value.every(isDocument)) {
    if (value.length === 0) return null;
    return value
      .map((doc, index) => doc.name || `File ${index + 1}`)
      .join(", ")
      .slice(0, MAX_VALUE_LENGTH);
  }
  const text =
    typeof value === "object" ? JSON.stringify(value) : String(value);
  return text.length > MAX_VALUE_LENGTH
    ? `${text.slice(0, MAX_VALUE_LENGTH - 1)}…`
    : text;
};

const visibleFields = (row: Row) =>
  Object.keys(row).filter((key) => !HIDDEN_FIELDS.has(key));

// The values an edit changed.
const diff = (before: Row | undefined, after: Row | undefined) => {
  if (!before || !after) return [];
  const changes: ActivityChange[] = [];
  for (const key of visibleFields(after)) {
    const from = asText(before[key]);
    const to = asText(after[key]);
    if (from !== to) changes.push({ field: key, from, to });
  }
  return changes;
};

// A record's filled-in values, as it was added or before it was deleted.
const snapshot = (row: Row | undefined, side: "from" | "to") =>
  row
    ? visibleFields(row).flatMap((key): ActivityChange[] => {
        const value = asText(row[key]);
        if (value === null) return [];
        return [
          side === "to"
            ? { field: key, from: null, to: value }
            : { field: key, from: value, to: null },
        ];
      })
    : [];

const toId = (value: unknown) =>
  typeof value === "number" && Number.isInteger(value) && value > 0
    ? value
    : typeof value === "string" && /^\d+$/.test(value)
      ? Number(value)
      : null;

// The records a call added, from what it sends back: an `id`, a named id
// such as `workOrderId`, a list of `ids`, or the added `user`.
const createdIds = (data: unknown): number[] => {
  if (!data || typeof data !== "object") return [];
  const result = data as Row;
  const direct = toId(result.id);
  if (direct) return [direct];
  if (Array.isArray(result.ids)) {
    return result.ids.map(toId).filter((id): id is number => id !== null);
  }
  for (const [key, value] of Object.entries(result)) {
    const id = /[a-z]Id$/.test(key) ? toId(value) : null;
    if (id) return [id];
  }
  const nested = result.user as Row | undefined;
  const nestedId = nested && toId(nested.id);
  return nestedId ? [nestedId] : [];
};

const changedIds = (def: ActivityDef, input: unknown) => {
  const value = def.id
    ? def.id(input as Row | undefined)
    : (input as Row | undefined)?.id;
  const id = toId(value);
  return id ? [id] : [];
};

const userNameOf = async (db: Database, userId: number | null) => {
  if (!userId) return null;
  const [user] = await db
    .select({ name: userTable.name })
    .from(userTable)
    .where(eq(userTable.id, userId))
    .limit(1);
  return user?.name ?? null;
};

// Records, after it succeeds, each change a listed call makes: who made it,
// to which record, and the values it changed. A record being deleted is read
// first, so its name and values are kept. The history never stops a change:
// if writing it fails, the change still goes through and the failure is
// logged.
export const activityLogMiddleware = t.middleware(async (opts) => {
  const { ctx, path, type, next } = opts;
  const def = type === "mutation" ? ACTIVITIES[path] : undefined;
  if (!def) return next();

  let input: unknown;
  let before = new Map<number, Row | undefined>();
  try {
    input = await opts.getRawInput();
    if (def.action !== "created") {
      const ids = changedIds(def, input);
      const rows = await Promise.all(
        ids.map((id) => readRecord(ctx.db, def.entity, id)),
      );
      before = new Map(ids.map((id, index) => [id, rows[index]]));
    }
  } catch (error) {
    console.error(`Activity log: reading before ${path} failed`, error);
  }

  const result = await next();
  if (!result.ok) return result;

  try {
    const userId = ctx.user ? Number(ctx.user.sub) : null;
    const ids =
      def.action === "created"
        ? createdIds(result.data).slice(0, MAX_RECORDS_PER_CALL)
        : [...before.keys()];
    const [userName, extra] = await Promise.all([
      userNameOf(ctx.db, userId),
      def.extra
        ? def.extra(ctx.db, input as Row | undefined)
        : Promise.resolve([]),
    ]);

    const entries = await Promise.all(
      (ids.length > 0 ? ids : [null]).map(async (id) => {
        const old = id ? before.get(id) : undefined;
        const now =
          id && def.action !== "deleted"
            ? await readRecord(ctx.db, def.entity, id)
            : undefined;
        const row = now ?? old;
        const { label, workOrderId } = row
          ? await describeRecord(ctx.db, def.entity, row)
          : { label: null, workOrderId: null };
        const changes =
          def.action === "created"
            ? snapshot(now, "to")
            : def.action === "deleted"
              ? snapshot(old, "from")
              : diff(old, now);

        return {
          user_id: userId,
          user_name: userName,
          action: def.action,
          entity: def.entity,
          entity_id: id,
          entity_label: label,
          work_order_id: workOrderId,
          summary: def.summary,
          procedure: path,
          changes: [...extra, ...changes],
        };
      }),
    );

    await ctx.db.insert(activityLogTable).values(entries);
  } catch (error) {
    console.error(`Activity log: recording ${path} failed`, error);
  }

  return result;
});
