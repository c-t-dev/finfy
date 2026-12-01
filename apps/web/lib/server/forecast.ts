import { invoiceForDate } from "@packages/shared/cards";
import { addDays, occurrenceDatesInRange, type Frequency } from "@packages/shared/recurrences";

/**
 * Recurrence occurrences past the stored horizon, simulated for the Home
 * charts (wiki/decisoes/0019). Nothing is written: up to the horizon the
 * occurrences already exist as pending entries (or were deleted on purpose),
 * so only dates after it without a stored occurrence are simulated. Visited
 * future statement months can already have real rows. Pure, so the
 * tests run it without a database.
 */

export interface ForecastRecurrence {
  id?: string;
  type: "INCOME" | "EXPENSE";
  amountMinor: number;
  frequency: string;
  startDate: string;
  endDate: string | null;
  accountId: string | null;
  creditCardId: string | null;
}

export interface ForecastCard {
  id: string;
  closingDay: number;
  dueDay: number;
  paymentAccountId: string;
}

export interface ForecastEntry {
  type: "INCOME" | "EXPENSE";
  amountMinor: number;
  /** When it consumes budget: the purchase or scheduled occurrence date. */
  date: string;
  /** Card cash is projected on the invoice due date, separately from budget consumption. */
  cashDate?: string;
  /** Whether it moves the projected balance: only through active accounts, like the Statement. */
  affectsBalance: boolean;
}


export function forecastEntries(
  rows: ForecastRecurrence[],
  cards: ForecastCard[],
  activeAccountIds: ReadonlySet<string>,
  after: string,
  until: string,
  existingOccurrences: ReadonlySet<string> = new Set(),
): ForecastEntry[] {
  const cardById = new Map(cards.map((card) => [card.id, card]));
  const entries: ForecastEntry[] = [];
  for (const row of rows) {
    const card = row.creditCardId ? cardById.get(row.creditCardId) : undefined;
    // An archived card or account is not in the lists: its recurrence creates nothing.
    if (row.creditCardId ? !card : !row.accountId || !activeAccountIds.has(row.accountId)) continue;
    for (const date of occurrenceDatesInRange(row.startDate, row.frequency as Frequency, addDays(after, 1), until, row.endDate)) {
      if (row.id && existingOccurrences.has(`${row.id}:${date}`)) continue;
      if (card) {
        // Budget and cash can belong to different months; cash may fall after `until`.
        const due = invoiceForDate(date, card.closingDay, card.dueDay).dueDate;
        entries.push({ type: "EXPENSE", amountMinor: row.amountMinor, date, cashDate: due, affectsBalance: activeAccountIds.has(card.paymentAccountId) });
      } else {
        entries.push({ type: row.type, amountMinor: row.amountMinor, date, affectsBalance: true });
      }
    }
  }
  return entries;
}
