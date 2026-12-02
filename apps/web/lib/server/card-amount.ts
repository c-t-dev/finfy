import { sql } from "drizzle-orm";
import { transactions } from "@packages/shared/db/schema";

/** Card credits reduce invoice debt and category spending, not bank income. */
export const cardAmount = sql<number>`case when ${transactions.type} = 'REFUND' then -${transactions.amountMinor} else ${transactions.amountMinor} end`;
