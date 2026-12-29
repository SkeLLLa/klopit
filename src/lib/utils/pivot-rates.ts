import type { NbpRateRecord } from '../db.js';

/** Cached NBP rates as a grid: one row per day, one column per currency. */
export interface RateGrid {
  currencies: string[];
  rows: { date: string; rates: (number | null)[] }[];
}

export function pivotRates(
  records: readonly Pick<NbpRateRecord, 'currency' | 'date' | 'rate'>[],
): RateGrid {
  const currencies = new Set<string>();
  const byDate = new Map<string, Map<string, number>>();
  for (const { currency, date, rate } of records) {
    currencies.add(currency);
    const rates = byDate.get(date) ?? new Map<string, number>();
    byDate.set(date, rates);
    // Tables A and B have separate records for a day; an empty one must not
    // hide the rate of the other.
    if (rate !== null) rates.set(currency, rate);
  }
  const columns = [...currencies].toSorted();
  return {
    currencies: columns,
    rows: [...byDate]
      .toSorted(([a], [b]) => a.localeCompare(b))
      .map(([date, rates]) => ({
        date,
        rates: columns.map((currency) => rates.get(currency) ?? null),
      })),
  };
}
