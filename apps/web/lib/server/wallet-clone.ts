import "server-only";
import { and, eq, getTableColumns, getTableName, isNull, sql } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import * as schema from "@packages/shared/db/schema";
import { deterministicId, newId } from "@packages/shared/ids";
import type { CloneWalletInput, Wallet } from "@packages/shared/wallets";
import { CommandError, fail, requireRole, type CommandResult } from "./commands";
import { getDb } from "./db";
import { diff, findApplied, recordMutation, type Actor, type Change, type Tx } from "./write";

type Row = Record<string, unknown> & { id: string };

// Dependency order. Archived rows are included: active rows can still refer to them.
const TABLES = [schema.accounts, schema.categories, schema.hiddenCategories, schema.householdMembers,
  schema.tags, schema.creditCards, schema.recurrences, schema.creditCardInvoices, schema.transactions,
  schema.transactionLinks, schema.transactionTags, schema.categorizationRules, schema.budgets,
  schema.budgetItems, schema.goals, schema.goalDeposits, schema.assets, schema.assetLiabilities] as const;

const REFERENCES = new Set(["parent_id", "account_id", "payment_account_id", "credit_card_id", "invoice_id",
  "payment_transaction_id", "category_id", "household_member_id", "recurrence_id", "installment_group_id",
  "source_transaction_id", "target_transaction_id", "transaction_id", "tag_id", "budget_id", "goal_id",
  "asset_id", "liability_id"]);
const JSON_REFERENCES = new Set(["accountId", "creditCardId", "categoryId", "tagId"]);

function errorCode(error: unknown): string | undefined {
  if (!error || typeof error !== "object") return undefined;
  if ("code" in error && typeof error.code === "string") return error.code;
  return "cause" in error ? errorCode(error.cause) : undefined;
}

/** One repeatable-read snapshot, independent IDs, private membership and a fresh audit chain. */
export async function cloneWallet(actor: Actor, sourceId: string, input: CloneWalletInput): Promise<CommandResult<Wallet>> {
  if (sourceId === input.id) return fail("invalidInput");
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return { ok: true, value: await getDb().transaction(tx => copySnapshot(tx, actor, sourceId, input), { isolationLevel: "repeatable read" }) };
    } catch (error) {
      if (error instanceof CommandError) return fail(error.code);
      // Another clone/revocation can win while this snapshot is waiting for its lock.
      const code = errorCode(error);
      if (["40001", "40P01", "23505"].includes(code ?? "")) {
        if (attempt < 2) continue;
        return fail(code === "23505" ? "invalidInput" : "versionConflict");
      }
      throw error;
    }
  }
  return fail("versionConflict");
}

async function copySnapshot(tx: Tx, actor: Actor, sourceId: string, input: CloneWalletInput): Promise<Wallet> {
  // Hold membership and wallet locks through commit, including replays.
  await tx.select({ id: schema.walletMembers.id }).from(schema.walletMembers)
    .where(and(eq(schema.walletMembers.walletId, sourceId), eq(schema.walletMembers.userId, actor.userId), isNull(schema.walletMembers.removedAt))).for("share");
  await requireRole(tx, sourceId, actor.userId, "cloneWallet");
  const [source] = await tx.select().from(schema.wallets)
    .where(and(eq(schema.wallets.id, sourceId), isNull(schema.wallets.archivedAt))).for("share");
  if (!source) throw new CommandError("notFound");

  const applied = await findApplied(tx, input.mutationId, actor.userId);
  if (applied === "foreign") throw new CommandError("invalidInput");
  if (applied === "applied") {
    const [mutation] = await tx.select().from(schema.syncMutations).where(eq(schema.syncMutations.mutationId, input.mutationId));
    if (mutation.walletId !== input.id || mutation.entity !== "wallets" || mutation.changes.source_wallet_id !== sourceId) throw new CommandError("invalidInput");
    await requireRole(tx, input.id, actor.userId, "cloneWallet");
    const [destination] = await tx.select().from(schema.wallets).where(eq(schema.wallets.id, input.id));
    return { id: destination.id, name: destination.name, currencyCode: destination.currencyCode as Wallet["currencyCode"],
      currencyLocked: destination.currencyLockedAt !== null, role: "OWNER", version: destination.version };
  }
  const [taken] = await tx.select({ id: schema.wallets.id }).from(schema.wallets).where(eq(schema.wallets.id, input.id));
  if (taken) throw new CommandError("invalidInput");
  const [attachment] = await tx.select({ id: schema.transactionAttachments.id }).from(schema.transactionAttachments)
    .where(eq(schema.transactionAttachments.walletId, sourceId)).limit(1);
  // Storage has no file-copy/delete contract yet. Never silently omit or share mutable files.
  if (attachment) throw new CommandError("cloneAttachmentsUnsupported");

  const snapshots = new Map<string, Row[]>();
  for (const table of TABLES) {
    const dates = Object.values(getTableColumns(table)).filter(column => column.getSQLType() === "date").map(column => column.name);
    const data = [...await tx.execute<Row>(sql`select * from ${table} where wallet_id = ${sourceId}`)];
    for (const row of data) for (const key of dates) if (row[key] instanceof Date) row[key] = row[key].toISOString().slice(0, 10);
    snapshots.set(getTableName(table), data);
  }
  const rows = (name: string) => snapshots.get(name)!;
  const systemCategories = new Set((await tx.select({ id: schema.categories.id }).from(schema.categories)
    .where(isNull(schema.categories.walletId))).map(row => row.id));
  const ids = new Map<string, string>([[sourceId, input.id]]);
  for (const table of TABLES) for (const row of rows(getTableName(table))) {
    ids.set(row.id, deterministicId("wallet_clone", input.id, getTableName(table), row.id));
  }
  const ref = (value: unknown, category = false): unknown => {
    if (value === null || value === undefined) return value;
    if (typeof value !== "string") throw new CommandError("invalidInput");
    const mapped = ids.get(value);
    if (mapped) return mapped;
    if (category && systemCategories.has(value)) return value;
    throw new CommandError("invalidInput");
  };
  for (const row of rows("budgets")) if (row.id === deterministicId("budget", sourceId)) ids.set(row.id, deterministicId("budget", input.id));
  for (const row of rows("credit_card_invoices")) ids.set(row.id,
    deterministicId("invoice", String(ref(row.credit_card_id)), String(row.reference_year), String(row.reference_month)));
  for (const row of rows("transactions")) if (row.installment_group_id && !ids.has(String(row.installment_group_id))) {
    ids.set(String(row.installment_group_id), deterministicId("wallet_clone_group", input.id, String(row.installment_group_id)));
  }
  for (const row of rows("transactions")) if (row.recurrence_id) ids.set(row.id,
    deterministicId("occurrence", String(ref(row.recurrence_id)), String(row.occurrence_date)));
  for (const row of rows("transactions")) if (row.installment_group_id && row.id !== row.installment_group_id && !row.recurrence_id) ids.set(row.id,
    deterministicId("installment", String(ref(row.installment_group_id)), String(row.installment_number)));
  for (const row of rows("hidden_categories")) ids.set(row.id, deterministicId("hidden_category", input.id, String(ref(row.category_id, true))));
  for (const row of rows("transaction_tags")) ids.set(row.id,
    deterministicId("transaction_tag", String(ref(row.transaction_id)), String(ref(row.tag_id))));
  for (const row of rows("budget_items")) ids.set(row.id,
    deterministicId("budget_item", String(ref(row.budget_id)), String(ref(row.category_id, true)), String(row.year), String(row.month)));

  const remapJson = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(remapJson);
    if (!value || typeof value !== "object") return value;
    return Object.fromEntries(Object.entries(value).map(([key, child]) => [key,
      JSON_REFERENCES.has(key) ? ref(child, key === "categoryId") : remapJson(child)]));
  };
  const [{ now }] = await tx.execute<{ now: string }>(sql`select clock_timestamp()::text as now`);
  const copy = (row: Row): Row => Object.fromEntries(Object.entries(row).map(([key, value]) => {
    if (key === "id") return [key, ref(value)];
    if (key === "wallet_id") return [key, input.id];
    if (key === "version") return [key, 1];
    if (key === "created_at" || key === "updated_at") return [key, now];
    if (key === "created_by" || key === "updated_by") return [key, actor.userId];
    if (key === "archived_by") return [key, row.archived_at ? actor.userId : null];
    if (REFERENCES.has(key)) return [key, ref(value, key === "category_id" || key === "parent_id")];
    if (key === "conditions" || key === "actions") return [key, remapJson(value)];
    return [key, value];
  })) as Row;

  await tx.insert(schema.wallets).values({ id: input.id, name: input.name, currencyCode: source.currencyCode,
    currencyLockedAt: source.currencyLockedAt, createdBy: actor.userId, updatedBy: actor.userId });
  const memberId = newId();
  await tx.insert(schema.walletMembers).values({ id: memberId, walletId: input.id, userId: actor.userId,
    role: "OWNER", createdBy: actor.userId, updatedBy: actor.userId });
  const changes: Change[] = [{ walletId: input.id, entity: "wallet_members", entityId: memberId,
    op: "CREATE", action: "MEMBER_JOINED", changes: diff({}, { user_id: actor.userId, role: "OWNER" }) }];
  for (const table of TABLES) {
    const name = getTableName(table);
    const copies = rows(name).map(copy);
    if (name === "categories") {
      let remaining = copies;
      const inserted = new Set(systemCategories);
      while (remaining.length) {
        const ready = remaining.filter(row => !row.parent_id || inserted.has(String(row.parent_id)));
        if (!ready.length) throw new CommandError("invalidInput");
        await insertRows(tx, table, ready);
        ready.forEach(row => inserted.add(row.id));
        remaining = remaining.filter(row => !inserted.has(row.id));
      }
    } else await insertRows(tx, table, name === "credit_card_invoices" ? copies.map(row => ({ ...row, payment_transaction_id: null })) : copies);
    for (const row of copies) changes.push({ walletId: input.id, entity: name, entityId: row.id,
      op: "CREATE", action: "CREATE", changes: diff({}, row) });
  }
  // Invoice -> payment -> invoice is a cycle; reconnect only after all transactions exist.
  for (const row of rows("credit_card_invoices")) if (row.payment_transaction_id) await tx.update(schema.creditCardInvoices)
    .set({ paymentTransactionId: String(ref(row.payment_transaction_id)) }).where(eq(schema.creditCardInvoices.id, String(ref(row.id))));
  const [layout] = await tx.select().from(schema.homeLayouts)
    .where(and(eq(schema.homeLayouts.walletId, sourceId), eq(schema.homeLayouts.userId, actor.userId)));
  if (layout) await tx.insert(schema.homeLayouts).values({ id: deterministicId("home_layout", actor.userId, input.id),
    userId: actor.userId, walletId: input.id, widgets: layout.widgets });
  await recordMutation(tx, actor, { mutationId: input.mutationId }, {
    walletId: input.id, entity: "wallets", entityId: input.id, op: "CREATE", action: "WALLET_CLONED",
    changes: diff({}, { name: input.name, currency_code: source.currencyCode, source_wallet_id: sourceId }),
  }, changes, { newWalletBatch: true });
  return { id: input.id, name: input.name, currencyCode: source.currencyCode as Wallet["currencyCode"],
    currencyLocked: source.currencyLockedAt !== null, role: "OWNER", version: 1 };
}

/** Schema-driven column encoding, with bounded parameter batches. Table names are internal only. */
async function insertRows(tx: Tx, table: PgTable, rows: Row[]) {
  if (!rows.length) return;
  const columns = Object.values(getTableColumns(table));
  const size = Math.max(1, Math.min(200, Math.floor(20000 / columns.length)));
  for (let offset = 0; offset < rows.length; offset += size) {
    const values = rows.slice(offset, offset + size).map(row => sql`(${sql.join(columns.map(column => {
      const value = row[column.name];
      if (value === null || value === undefined) return sql`null`;
      if (column.dataType === "json") return sql`${JSON.stringify(value)}::jsonb`;
      return sql`${value instanceof Date ? value.toISOString() : value}`;
    }), sql`, `)})`);
    await tx.execute(sql`insert into ${table} (${sql.join(columns.map(column => sql.identifier(column.name)), sql`, `)}) values ${sql.join(values, sql`, `)}`);
  }
}
