import { cardAmount } from "./card-amount";
import { ne, isNotNull, and, desc, eq, getTableColumns, gte, ilike, inArray, isNull, lte, or, sql, type SQL } from "drizzle-orm";
import { categories, creditCards, creditCardInvoices, transactionTags, transactions } from "@packages/shared/db/schema";
import type { EntryFilter, EntrySummary } from "@packages/shared/transactions";
import { accumulatedBalance, accumulatedPendingBalance } from "./account-balance";
import { budgetDate } from "./entry-dates";
import type { Tx } from "./write";

function filterWhere(walletId: string, filter: EntryFilter): SQL {
  const date = budgetDate;
  const conditions: (SQL | undefined)[] = [
    eq(transactions.walletId, walletId),
    isNull(transactions.archivedAt),
    gte(date, filter.from),
    filter.view === "CASH_FLOW" ? undefined : or(ne(transactions.type, "REFUND"), isNotNull(transactions.creditCardId)),
    lte(date, filter.to),
    filter.view === "CASH_FLOW" ? isNull(transactions.creditCardId) : inArray(transactions.type, ["INCOME", "EXPENSE", "CREDIT_CARD_PURCHASE", "REFUND"]),
  ];
  if (filter.accountId) conditions.push(eq(transactions.accountId, filter.accountId));
  if (filter.categoryId) {
    // A category also matches its subcategories.
    conditions.push(
      or(
        eq(transactions.categoryId, filter.categoryId),
        inArray(
          transactions.categoryId,
          sql`(select ${categories.id} from ${categories} where ${categories.parentId} = ${filter.categoryId})`,
        ),
      ),
    );
  }
  if (filter.tagId) {
    conditions.push(
      inArray(
        transactions.id,
        sql`(select ${transactionTags.transactionId} from ${transactionTags} where ${transactionTags.tagId} = ${filter.tagId} and ${transactionTags.archivedAt} is null)`,
      ),
    );
  }
  if (filter.q) conditions.push(ilike(transactions.description, `%${filter.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`));
  return and(...conditions)!;
}

/** Income and expense of the period. Card purchases count on their purchase/installment date; payments never count twice. */
const summaryColumns = {
  incomeMinor: sql<string>`coalesce(sum(${cardAmount}) filter (where ${transactions.type} = 'INCOME' and ${transactions.status} = 'PAID'), 0)`,
  expenseMinor: sql<string>`coalesce(sum(${cardAmount}) filter (where ${transactions.type} in ('EXPENSE', 'CREDIT_CARD_PURCHASE', 'REFUND') and ${transactions.status} <> 'CANCELED' and (${transactions.status} = 'PAID' or ${transactions.type} in ('CREDIT_CARD_PURCHASE', 'REFUND'))), 0)`,
  pendingIncomeMinor: sql<string>`coalesce(sum(${cardAmount}) filter (where ${transactions.type} = 'INCOME' and ${transactions.status} = 'PENDING'), 0)`,
  pendingExpenseMinor: sql<string>`coalesce(sum(${cardAmount}) filter (where ${transactions.type} = 'EXPENSE' and ${transactions.status} = 'PENDING'), 0)`,
};

const cashSummaryColumns = {
  incomeMinor: sql<string>`coalesce(sum(abs(${transactions.amountMinor})) filter (where (${transactions.type} in ('INCOME','TRANSFER_IN','REFUND') or (${transactions.type}='ADJUSTMENT' and ${transactions.amountMinor}>0)) and ${transactions.status} = 'PAID'),0)`,
  expenseMinor: sql<string>`coalesce(sum(abs(${transactions.amountMinor})) filter (where (${transactions.type} in ('EXPENSE','TRANSFER_OUT','CREDIT_CARD_PAYMENT') or (${transactions.type}='ADJUSTMENT' and ${transactions.amountMinor}<0)) and ${transactions.status} = 'PAID'),0)`,
  pendingIncomeMinor: sql<string>`coalesce(sum(abs(${transactions.amountMinor})) filter (where (${transactions.type} in ('INCOME','TRANSFER_IN','REFUND') or (${transactions.type}='ADJUSTMENT' and ${transactions.amountMinor}>0)) and ${transactions.status} = 'PENDING'),0)`,
  pendingExpenseMinor: sql<string>`coalesce(sum(abs(${transactions.amountMinor})) filter (where (${transactions.type} in ('EXPENSE','TRANSFER_OUT','CREDIT_CARD_PAYMENT') or (${transactions.type}='ADJUSTMENT' and ${transactions.amountMinor}<0)) and ${transactions.status} = 'PENDING'),0)`,
};

/** The same query builders are executed by the API and PostgreSQL regression tests. */
type Reader = Pick<Tx, "select">;

export function selectStatementRows(tx: Reader, walletId: string, filter: EntryFilter) {
  const statementDate = filter.view === "CASH_FLOW" ? transactions.transactionDate : budgetDate;
  return tx.select({ ...getTableColumns(transactions), statementDate })
    .from(transactions)
    .where(filterWhere(walletId, filter))
    .orderBy(desc(statementDate), desc(transactions.createdAt))
    .limit(2000);
}

export function selectStatementTotals(tx: Reader, walletId: string, filter: EntryFilter) {
  return tx.select({ ...(filter.view === "CASH_FLOW" ? cashSummaryColumns : summaryColumns),
    confirmedBalanceMinor: accumulatedBalance(walletId, filter.to, filter.accountId),
    accumulatedPendingMinor: accumulatedPendingBalance(walletId, filter.to, filter.accountId),
  }).from(transactions).where(filterWhere(walletId, filter));
}

/** Full invoice totals, independent of the visible purchase/category filters. */
export async function selectCashFlowInvoices(tx: Reader, walletId: string, filter: EntryFilter) {
  if (filter.view !== "CASH_FLOW" || filter.categoryId || filter.tagId) return [];
  const rows = await tx.select({ id: creditCardInvoices.id, creditCardId: creditCards.id, cardName: creditCards.name,
    paymentAccountId: creditCards.paymentAccountId, referenceYear: creditCardInvoices.referenceYear,
    referenceMonth: creditCardInvoices.referenceMonth, dueDate: creditCardInvoices.dueDate,
    totalMinor: sql<string>`coalesce(sum(${cardAmount}),0)` })
    .from(creditCardInvoices)
    .innerJoin(creditCards, and(eq(creditCards.id, creditCardInvoices.creditCardId),eq(creditCards.walletId,walletId)))
    .innerJoin(transactions, and(eq(transactions.invoiceId,creditCardInvoices.id),eq(transactions.walletId,walletId),
      inArray(transactions.type,["CREDIT_CARD_PURCHASE","REFUND"]),sql`${transactions.status} <> 'CANCELED'`,isNull(transactions.archivedAt)))
    .where(and(eq(creditCardInvoices.walletId,walletId),isNull(creditCardInvoices.archivedAt),sql`${creditCardInvoices.status} <> 'PAID'`,
      gte(creditCardInvoices.dueDate,filter.from),lte(creditCardInvoices.dueDate,filter.to),
      filter.accountId ? eq(creditCards.paymentAccountId,filter.accountId) : undefined,
      filter.q ? ilike(creditCards.name,`%${filter.q.replace(/[\\%_]/g,c=>`\\${c}`)}%`) : undefined))
    .groupBy(creditCardInvoices.id,creditCards.id).orderBy(desc(creditCardInvoices.dueDate));
  return rows.map(row=>({...row,totalMinor:Number(row.totalMinor)})).filter(row=>row.totalMinor>0);
}

export function toEntrySummary(totals: Awaited<ReturnType<typeof selectStatementTotals>>[number], pendingInvoicesMinor = 0): EntrySummary {
  return {
    accumulatedBalanceMinor: Number(totals.confirmedBalanceMinor) + Number(totals.accumulatedPendingMinor),
    confirmedBalanceMinor: Number(totals.confirmedBalanceMinor),
    accumulatedPendingMinor: Number(totals.accumulatedPendingMinor),
    incomeMinor: Number(totals.incomeMinor),
    expenseMinor: Number(totals.expenseMinor),
    pendingIncomeMinor: Number(totals.pendingIncomeMinor),
    pendingExpenseMinor: Number(totals.pendingExpenseMinor) + pendingInvoicesMinor,
  };
}
