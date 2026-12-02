import "server-only";
import { and, asc, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import { creditCardInvoices, recurrences, transactions } from "@packages/shared/db/schema";
import { addDays } from "@packages/shared/recurrences";
import { CommandError } from "./commands";
import { diff, type Actor, type Change, type Tx } from "./write";

/** Use the same lock order as refresh: series before occurrences. */
export async function lockOccurrenceSeries(tx: Tx, walletId: string, entryId: string) {
  const [entry] = await tx.select({ recurrenceId: transactions.recurrenceId }).from(transactions)
    .where(and(eq(transactions.id, entryId), eq(transactions.walletId, walletId))).limit(1);
  if (!entry?.recurrenceId) throw new CommandError("invalidInput");
  const [series] = await tx.select().from(recurrences).where(and(eq(recurrences.id, entry.recurrenceId),
    eq(recurrences.walletId, walletId), isNull(recurrences.archivedAt))).for("update").limit(1);
  if (!series) throw new CommandError("notFound");
  if (series.creditCardId) {
    // Payments lock invoices first too; recheck paid state after acquiring them.
    await tx.select({id: creditCardInvoices.id}).from(creditCardInvoices).where(and(
      eq(creditCardInvoices.walletId, walletId),
      inArray(creditCardInvoices.id, tx.select({id: transactions.invoiceId}).from(transactions).where(and(
        eq(transactions.walletId, walletId), eq(transactions.recurrenceId, series.id), sql`${transactions.invoiceId} is not null`)))
    )).orderBy(asc(creditCardInvoices.id)).for("update");
  }
}

/** Stop generation at the selected occurrence; preserve earlier and settled history. */
export async function archiveFollowingOccurrences(tx: Tx, actor: Actor, entry: typeof transactions.$inferSelect): Promise<Change[]> {
  if (!entry.recurrenceId || !entry.occurrenceDate) throw new CommandError("invalidInput");
  const [series] = await tx.select().from(recurrences).where(and(eq(recurrences.id, entry.recurrenceId),
    eq(recurrences.walletId, entry.walletId), isNull(recurrences.archivedAt))).for("update").limit(1);
  if (!series) throw new CommandError("notFound");
  const now = sql`now()`;
  const changes: Change[] = [];
  if (entry.occurrenceDate <= series.startDate) {
    await tx.update(recurrences).set({ archivedAt: now, archivedBy: actor.userId, updatedAt: now,
      updatedBy: actor.userId, version: sql`${recurrences.version} + 1` }).where(eq(recurrences.id, series.id));
    changes.push({ walletId: entry.walletId, entity: "recurrences", entityId: series.id, op: "ARCHIVE", action: "ARCHIVE", changes: diff({archived: false}, {archived: true}) });
  } else {
    const endDate = [series.endDate, addDays(entry.occurrenceDate, -1)].filter((date): date is string => date !== null).sort()[0]!;
    await tx.update(recurrences).set({ endDate, updatedAt: now, updatedBy: actor.userId,
      version: sql`${recurrences.version} + 1` }).where(eq(recurrences.id, series.id));
    changes.push({ walletId: entry.walletId, entity: "recurrences", entityId: series.id, op: "UPDATE", action: "UPDATE", changes: diff({end_date: series.endDate}, {end_date: endDate}) });
  }
  const following = await tx.select().from(transactions).where(and(eq(transactions.walletId, entry.walletId),
    eq(transactions.recurrenceId, series.id), gt(transactions.occurrenceDate, entry.occurrenceDate),
    eq(transactions.status, "PENDING"), isNull(transactions.archivedAt),
    sql`(${transactions.invoiceId} is null or ${transactions.invoiceId} not in (select ${creditCardInvoices.id} from ${creditCardInvoices} where ${creditCardInvoices.status} = 'PAID'))`)).for("update");
  for (const row of following) {
    await tx.update(transactions).set({ archivedAt: now, archivedBy: actor.userId, updatedAt: now,
      updatedBy: actor.userId, version: sql`${transactions.version} + 1` }).where(eq(transactions.id, row.id));
    changes.push({ walletId: entry.walletId, entity: "transactions", entityId: row.id, op: "ARCHIVE", action: "ARCHIVE", changes: diff({archived: false}, {archived: true}) });
  }
  return changes;
}
