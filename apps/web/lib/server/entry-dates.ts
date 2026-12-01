import { sql } from "drizzle-orm";
import { transactions } from "@packages/shared/db/schema";

/** Each card installment already stores its monthly budget date, starting at purchase. */
export const budgetDate = sql<string>`${transactions.transactionDate}`;
/** Backward-compatible name for the budget list's displayed date. */
export const statementDate = budgetDate;
