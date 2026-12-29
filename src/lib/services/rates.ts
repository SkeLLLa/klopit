import {
  fetchRates,
  NbpRateNotYetPublishedError,
  type NbpRate,
  type NbpRateMap,
  type NbpTable,
} from '../../core/nbp.js';
import { resolveSettlementDate } from '../../core/tax/settlement.js';
import { db, type NbpRateRecord } from '../db.js';
import { createLogger } from '../state/logger.svelte.js';
import { carryInFxDate, needsCarryInFx } from './carry-in.js';

const log = createLogger('rates');

const PREFETCH_DAYS_BEFORE = 14;
const PREFETCH_DAYS_AFTER = 78; // 14 + 78 + 1 = 93 (max NBP range)
const PREFETCH_WINDOW_DAYS = PREFETCH_DAYS_BEFORE + PREFETCH_DAYS_AFTER + 1;
/**
 * Covers table B as well: its longest gap is 12 days, 2029-12-21 to 2030-01-02,
 * because Wednesday 26 December and the two days before it are holidays.
 */
const MAX_WALK_BACK_DAYS = 14;
/**
 * First table B day of a currency that NBP moved from table A to table B. From
 * that day on its last table A rate is outdated and must not be used. RUB: last
 * in table A on 2022-03-08 (0.0330), first in table B on 2022-03-09 (0.0333).
 */
const TABLE_B_SINCE = new Map([['RUB', '2022-03-09']]);
const TRADE_SETTLEMENT_BUSINESS_DAYS = 2;

// ---------------------------------------------------------------------------
// Date helpers
// ---------------------------------------------------------------------------

function toDateString(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${String(year)}-${month}-${day}`;
}

function parseDate(s: string): Date {
  const [year, month, day] = s.split('-').map(Number);
  return new Date(year, month - 1, day);
}

function addDays(d: Date, n: number): Date {
  const result = new Date(d);
  result.setDate(result.getDate() + n);
  return result;
}

function isWeekend(d: Date): boolean {
  const dow = d.getDay();
  return dow === 0 || dow === 6;
}

function addBusinessDays(d: Date, days: number): Date {
  const result = new Date(d);
  let remaining = days;
  while (remaining > 0) {
    result.setDate(result.getDate() + 1);
    if (!isWeekend(result)) {
      remaining--;
    }
  }
  return result;
}

function eachDay(start: Date, end: Date): string[] {
  const days: string[] = [];
  const current = new Date(start);
  // oxlint-disable-next-line eslint/no-unmodified-loop-condition -- `current` is a Date mutated in place via setDate()
  while (current <= end) {
    days.push(toDateString(current));
    current.setDate(current.getDate() + 1);
  }
  return days;
}

/**
 * Current calendar day in Poland (YYYY-MM-DD). NBP publishes table A on
 * business days and table B once a week, both around midday Warsaw time; the
 * API rejects (400) any range ending after this day and answers 404 for today
 * until publication.
 */
export function todayInWarsaw(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Warsaw',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/** Whether `TABLE_B_SINCE` says that a currency was in table B on a day. */
function isInTableBOn(args: { currency: string; date: string }): boolean {
  const since = TABLE_B_SINCE.get(args.currency);
  return since !== undefined && args.date >= since;
}

/**
 * Cache key of a currency: `USD` for table A, `TWD/B` for table B. With a
 * shared key, the walk over table A would stop at an old table B rate and never
 * fetch the newer table B.
 */
function cacheKey(args: { currency: string; table: NbpTable }): string {
  return args.table === 'A' ? args.currency : `${args.currency}/${args.table}`;
}

function makeRecordId(args: {
  currency: string;
  table: NbpTable;
  date: string;
}): string {
  return `${cacheKey(args)}:${args.date}`;
}

// ---------------------------------------------------------------------------
// Cache layer
// ---------------------------------------------------------------------------

/**
 * Whether a cached record can be trusted without refetching. Real rates are
 * always final. A `null` (no table that day) is final only if it was fetched on
 * a later Warsaw day than the date it describes; otherwise it may be a "not
 * published yet" answer (or a legacy record without `fetchedAt`).
 */
function isAuthoritative(rec: NbpRateRecord): boolean {
  return (
    rec.rate !== null ||
    (rec.fetchedAt !== undefined && rec.fetchedAt > rec.date)
  );
}

async function loadCachedRecords(args: {
  currency: string;
  table: NbpTable;
  dates: string[];
}): Promise<Map<string, NbpRateRecord>> {
  const ids = args.dates.map((date) =>
    makeRecordId({ currency: args.currency, table: args.table, date }),
  );
  const records = await db.nbpRates.bulkGet(ids);
  const map = new Map<string, NbpRateRecord>();
  for (const rec of records) {
    if (rec && isAuthoritative(rec)) {
      map.set(rec.date, rec);
    }
  }
  return map;
}

/**
 * Store the rates of a fetched span. A missing rate is stored as `null` only
 * for days strictly before `today` (a real weekend/holiday, since NBP publishes
 * the same day); today and later stay uncached ("not yet known"). Returns the
 * stored records.
 */
async function storeRates(args: {
  currency: string;
  table: NbpTable;
  dates: string[];
  rateMap: NbpRateMap;
  today: string;
}): Promise<NbpRateRecord[]> {
  const records: NbpRateRecord[] = [];
  for (const date of args.dates) {
    const rate = args.rateMap.get(date);
    if (rate === undefined && date >= args.today) continue;
    records.push({
      id: makeRecordId({ currency: args.currency, table: args.table, date }),
      currency: args.currency,
      date,
      rate: rate?.rate ?? null,
      table: rate?.table ?? '',
      fetchedAt: args.today,
    });
  }
  await db.nbpRates.bulkPut(records);
  return records;
}

// ---------------------------------------------------------------------------
// Find contiguous uncached spans
// ---------------------------------------------------------------------------

function findUncachedSpans(args: {
  dates: string[];
  cached: Map<string, NbpRateRecord>;
}): { start: string; end: string }[] {
  const spans: { start: string; end: string }[] = [];
  let spanStart: string | null = null;
  let prev: string | null = null;

  for (const date of args.dates) {
    if (!args.cached.has(date)) {
      spanStart ??= date;
    } else if (spanStart !== null && prev !== null) {
      spans.push({ start: spanStart, end: prev });
      spanStart = null;
    }
    prev = date;
  }

  if (spanStart !== null) {
    spans.push({ start: spanStart, end: args.dates[args.dates.length - 1] });
  }

  return spans;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/** Fetch rates for a date range from one table, with IndexedDB caching */
export async function getCachedRates(args: {
  currency: string;
  /** Default: table A. */
  table?: NbpTable | undefined;
  startDate: string;
  endDate: string;
}): Promise<NbpRateMap> {
  const upperCurrency = args.currency.toUpperCase();

  if (upperCurrency === 'PLN') {
    const result: NbpRateMap = new Map();
    for (const day of eachDay(
      parseDate(args.startDate),
      parseDate(args.endDate),
    )) {
      result.set(day, { date: day, rate: 1, currency: 'PLN', table: '' });
    }
    return result;
  }

  const table = args.table ?? 'A';
  const key = cacheKey({ currency: upperCurrency, table });
  const today = todayInWarsaw();
  const allDates = eachDay(parseDate(args.startDate), parseDate(args.endDate));
  const cached = await loadCachedRecords({
    currency: upperCurrency,
    table,
    dates: allDates,
  });

  // NBP rejects ranges ending after today (400), so dates after today are
  // never fetched or stored; they resolve to `undefined` below.
  const fetchableDates = allDates.filter((date) => date <= today);
  const uncachedSpans = findUncachedSpans({ dates: fetchableDates, cached });

  if (uncachedSpans.length > 0) {
    log.debug(
      `getCachedRates(${key}): ${String(uncachedSpans.length)} uncached span(s) over ${String(allDates.length)} days`,
    );
  }

  for (const span of uncachedSpans) {
    log.debug(`getCachedRates(${key}): fetching ${span.start}..${span.end}`);
    // Spans are fetched sequentially on purpose to avoid hammering the rate-limited NBP API.
    // oxlint-disable-next-line eslint/no-await-in-loop
    const fetched = await fetchRates({
      currency: upperCurrency,
      table,
      startDate: span.start,
      endDate: span.end,
    });

    // oxlint-disable-next-line eslint/no-await-in-loop -- persist each span before fetching the next
    const stored = await storeRates({
      currency: upperCurrency,
      table,
      dates: eachDay(parseDate(span.start), parseDate(span.end)),
      rateMap: fetched,
      today,
    });

    // Merge into cached map so subsequent logic sees them (provisional
    // dates were not stored and stay absent, i.e. `undefined`)
    for (const rec of stored) {
      cached.set(rec.date, rec);
    }
  }

  // Build result NbpRateMap from cached records
  const result: NbpRateMap = new Map();
  for (const date of allDates) {
    const rec = cached.get(date);
    if (rec && rec.rate !== null) {
      result.set(date, {
        date: rec.date,
        rate: rec.rate,
        currency: rec.currency,
        table: rec.table,
      });
    } else {
      result.set(date, undefined);
    }
  }

  return result;
}

/**
 * Walk back from the day before `referenceDate` to the last rate in one table,
 * skipping weekends and days confirmed to have no table (cached as `rate:
 * null`). If a date has no cache entry (gap), triggers a prefetch before
 * continuing. Returns `undefined` when `MAX_WALK_BACK_DAYS` hold no rate.
 */
async function walkBack(args: {
  currency: string;
  table: NbpTable;
  referenceDate: Date;
}): Promise<NbpRate | undefined> {
  const { currency, table } = args;
  const today = todayInWarsaw();
  let candidate = addDays(args.referenceDate, -1);

  for (let i = 0; i < MAX_WALK_BACK_DAYS; i++) {
    const dateStr = toDateString(candidate);

    // Skip weekends without hitting the cache
    if (isWeekend(candidate)) {
      candidate = addDays(candidate, -1);
      continue;
    }

    // Check cache for this specific date
    const recordId = makeRecordId({ currency, table, date: dateStr });
    // oxlint-disable-next-line eslint/no-await-in-loop -- walk-back is inherently sequential (stops at first business day with a rate)
    const record = await db.nbpRates.get(recordId);

    if (record !== undefined && isAuthoritative(record)) {
      // Cache hit — either a real rate or confirmed holiday (null)
      if (record.rate !== null) {
        return {
          date: record.date,
          rate: record.rate,
          currency: record.currency,
          table: record.table,
        };
      }
      // rate is null → confirmed holiday, walk back further
      candidate = addDays(candidate, -1);
      continue;
    }

    if (dateStr > today) {
      // The required table cannot exist yet; never request it (NBP: 400).
      throw new NbpRateNotYetPublishedError({ currency, date: dateStr });
    }

    // Cache miss — gap detected, prefetch a range around this date. The end
    // is clamped to today; the start then moves back to keep the full
    // 93-day window (still a single NBP request).
    let prefetchStart = toDateString(addDays(candidate, -PREFETCH_DAYS_BEFORE));
    let prefetchEnd = toDateString(addDays(candidate, PREFETCH_DAYS_AFTER));
    if (prefetchEnd > today) {
      prefetchEnd = today;
      prefetchStart = toDateString(
        addDays(parseDate(today), -(PREFETCH_WINDOW_DAYS - 1)),
      );
    }

    // oxlint-disable-next-line eslint/no-await-in-loop -- walk-back is inherently sequential
    await getCachedRates({
      currency,
      table,
      startDate: prefetchStart,
      endDate: prefetchEnd,
    });

    // Re-check the same date now that it's cached
    // oxlint-disable-next-line eslint/no-await-in-loop -- walk-back is inherently sequential
    const freshRecord = await db.nbpRates.get(recordId);

    if (freshRecord !== undefined && freshRecord.rate !== null) {
      return {
        date: freshRecord.date,
        rate: freshRecord.rate,
        currency: freshRecord.currency,
        table: freshRecord.table,
      };
    }

    if (dateStr === today) {
      // Today's table is not out yet (published around midday Warsaw time), or
      // today has no table B. Which one is known only tomorrow.
      throw new NbpRateNotYetPublishedError({ currency, date: dateStr });
    }

    // Still null (holiday) or somehow missing — walk back
    candidate = addDays(candidate, -1);
  }

  return undefined;
}

/**
 * Get the NBP fixing rate for a reference date.
 *
 * Art. 11a ust. 1-3 updof: the average NBP rate from the last business day
 * BEFORE the reference date. The act names no table, so a currency outside
 * table A uses the last table B announced before that date. Table B is asked
 * only when table A held no rate for `MAX_WALK_BACK_DAYS`, or from the day in
 * `TABLE_B_SINCE`; an error on table A is thrown and never falls through.
 *
 * Throws `NbpRateNotYetPublishedError` when the required business day is today
 * (before publication) or in the future, instead of walking back to an older,
 * legally wrong rate.
 */
export async function getFixingRate(args: {
  currency: string;
  date: string;
  settlementBusinessDays?: number | undefined;
}): Promise<NbpRate> {
  const upperCurrency = args.currency.toUpperCase();

  if (upperCurrency === 'PLN') {
    return { date: args.date, rate: 1, currency: 'PLN', table: '' };
  }

  const referenceDate =
    args.settlementBusinessDays === undefined
      ? parseDate(args.date)
      : addBusinessDays(parseDate(args.date), args.settlementBusinessDays);
  const referenceDateStr = toDateString(referenceDate);

  const onlyTableB = isInTableBOn({
    currency: upperCurrency,
    date: toDateString(addDays(referenceDate, -1)),
  });
  const tables: NbpTable[] = onlyTableB ? ['B'] : ['A', 'B'];
  for (const table of tables) {
    // oxlint-disable-next-line eslint/no-await-in-loop -- table B is asked only after table A came back empty
    const rate = await walkBack({
      currency: upperCurrency,
      table,
      referenceDate,
    });
    if (rate) return rate;
  }

  log.warn(
    `getFixingRate: gave up walking back ${String(MAX_WALK_BACK_DAYS)} days for ${upperCurrency} before ${referenceDateStr}`,
  );
  throw new Error(
    `Could not find NBP fixing rate for ${upperCurrency} within ${String(MAX_WALK_BACK_DAYS)} days before ${referenceDateStr}`,
  );
}

/**
 * Get the NBP fixing rate using an estimated T+2 settlement date for securities
 * trades. Used only by the `settlement-rate-only` basis, whose results must not
 * change; the `settlement` basis uses `resolveSettlementDate`.
 */
export async function getTradeSettlementFixingRate(args: {
  currency: string;
  date: string;
}): Promise<NbpRate> {
  return getFixingRate({
    ...args,
    settlementBusinessDays: TRADE_SETTLEMENT_BUSINESS_DAYS,
  });
}

/**
 * Cache the rates of a range from the tables `getFixingRate` will ask, so that
 * parallel per-row lookups send no requests of their own. Table B is fetched
 * only when the currency is not in table A: an empty fortnight before the end
 * of the range proves that, a shorter one may be holidays. An error on table A
 * is thrown before table B is asked. `currency` must be upper case.
 */
async function prefetchRates(args: {
  currency: string;
  startDate: string;
  endDate: string;
}): Promise<void> {
  const { currency, startDate } = args;
  const tableA = await getCachedRates(args);

  const today = todayInWarsaw();
  const endDate = args.endDate > today ? today : args.endDate;
  const lastDays = eachDay(
    addDays(parseDate(endDate), -MAX_WALK_BACK_DAYS),
    parseDate(endDate),
  );
  // Only the end counts: a currency can have left table A within the range.
  const notInTableA =
    startDate <= lastDays[0] &&
    lastDays.every((date) => tableA.get(date) === undefined);

  if (notInTableA || isInTableBOn({ currency, date: endDate })) {
    await getCachedRates({ ...args, table: 'B' });
  }
}

/**
 * Fetch the rate of one day for the rates page. A day without a table A rate
 * also gets the fortnight before it, from the tables `getFixingRate` would ask,
 * so the last rate announced by that day is shown.
 */
export async function fetchRatesForDay(args: {
  currency: string;
  date: string;
}): Promise<void> {
  const currency = args.currency.toUpperCase();
  const { date } = args;
  const rates = await getCachedRates({
    currency,
    startDate: date,
    endDate: date,
  });
  if (rates.get(date) !== undefined || date > todayInWarsaw()) return;

  await prefetchRates({
    currency,
    startDate: toDateString(addDays(parseDate(date), -MAX_WALK_BACK_DAYS)),
    endDate: date,
  });
}

/**
 * Prefetch a short walk-back window for each carry-in cost date. Carry-ins can
 * be years older than the session, so they are fetched per date instead of
 * widening the session-wide range. Failures are logged; the per-row lookup then
 * reports `rateUnavailable`.
 */
async function prefetchCarryInRates(args: {
  sessionId: string;
}): Promise<void> {
  const positions = await db.carryInPositions
    .where('sessionId')
    .equals(args.sessionId)
    .toArray();
  const windows = new Map<string, { currency: string; date: Date }>();
  for (const pos of positions) {
    if (!needsCarryInFx(pos)) continue;
    const date = carryInFxDate(pos);
    const currency = pos.currency.toUpperCase();
    windows.set(`${currency}:${toDateString(date)}`, { currency, date });
  }
  for (const { currency, date } of windows.values()) {
    try {
      // oxlint-disable-next-line eslint/no-await-in-loop -- sequential to avoid hammering the rate-limited NBP API
      await prefetchRates({
        currency,
        startDate: toDateString(addDays(date, -PREFETCH_DAYS_BEFORE)),
        endDate: toDateString(date),
      });
    } catch (e) {
      log.warn(
        `prefetchCarryInRates: failed for ${currency} on ${toDateString(date)}`,
        e,
      );
    }
  }
}

/**
 * Collect all unique (currency, date) pairs from session data and prefetch
 * rates
 */
export async function fetchRatesForSession(args: {
  sessionId: string;
}): Promise<void> {
  await prefetchCarryInRates(args);

  const [
    session,
    trades,
    dividends,
    creditInterests,
    corporateActions,
    withholdings,
    transactionFees,
    allOtherCosts,
  ] = await Promise.all([
    db.sessions.get(args.sessionId),
    db.trades.where('sessionId').equals(args.sessionId).toArray(),
    db.dividends.where('sessionId').equals(args.sessionId).toArray(),
    db.creditInterests.where('sessionId').equals(args.sessionId).toArray(),
    db.corporateActions.where('sessionId').equals(args.sessionId).toArray(),
    db.withholdingTaxes.where('sessionId').equals(args.sessionId).toArray(),
    db.transactionFees.where('sessionId').equals(args.sessionId).toArray(),
    db.otherCosts.where('sessionId').equals(args.sessionId).toArray(),
  ]);
  // Costs of other years are not used and could stretch the range by years.
  const otherCosts = allOtherCosts.filter(
    (cost) => cost.date.getFullYear() === session?.year,
  );

  // Collect unique currencies (excluding PLN)
  const currencies = new Set<string>();
  for (const t of trades) {
    const cur = t.currency.toUpperCase();
    const comCur = t.commissionCurrency.toUpperCase();
    if (cur !== 'PLN') currencies.add(cur);
    if (comCur !== 'PLN') currencies.add(comCur);
  }
  for (const d of dividends) {
    const cur = d.currency.toUpperCase();
    if (cur !== 'PLN') currencies.add(cur);
  }
  for (const w of withholdings) {
    const cur = w.currency.toUpperCase();
    if (cur !== 'PLN') currencies.add(cur);
  }
  for (const interest of creditInterests) {
    const cur = interest.currency.toUpperCase();
    if (cur !== 'PLN') currencies.add(cur);
  }
  for (const row of [...transactionFees, ...otherCosts]) {
    const cur = row.currency.toUpperCase();
    if (cur !== 'PLN') currencies.add(cur);
  }
  for (const ca of corporateActions) {
    if (ca.cashCurrency) {
      const cur = ca.cashCurrency.toUpperCase();
      if (cur !== 'PLN') currencies.add(cur);
    }
  }

  if (currencies.size === 0) {
    log.debug('fetchRatesForSession: no foreign currencies, skipping');
    return;
  }

  // Find the overall date range across all transactions
  const allDates: Date[] = [];
  // Which settlement date is used depends on the session's basis (see
  // `getTradeSettlementFixingRate`), so the range covers both.
  for (const trade of trades) {
    allDates.push(
      trade.datetime,
      resolveSettlementDate({ trade }).date,
      addBusinessDays(trade.datetime, TRADE_SETTLEMENT_BUSINESS_DAYS),
    );
  }
  for (const d of dividends) allDates.push(d.date);
  for (const interest of creditInterests) allDates.push(interest.date);
  for (const w of withholdings) allDates.push(w.date);
  for (const ca of corporateActions) allDates.push(ca.datetime);
  for (const fee of transactionFees) allDates.push(fee.datetime);
  for (const cost of otherCosts) allDates.push(cost.date);

  if (allDates.length === 0) return;

  allDates.sort((a, b) => a.getTime() - b.getTime());

  // Extend range for fixing rate walk-back.
  const earliest = addDays(allDates[0], -PREFETCH_DAYS_BEFORE);
  const latest = allDates[allDates.length - 1];

  const today = todayInWarsaw();
  const startDate = toDateString(earliest);
  const latestStr = toDateString(latest);
  // Never request past today (NBP: 400); getCachedRates clamps as well.
  const endDate = latestStr > today ? today : latestStr;
  if (startDate > endDate) return;

  // Prefetch rates for each currency in parallel. This is only an
  // optimisation (per-row lookups retry), so it never throws.
  const currencyList = [...currencies];
  log.info(
    `fetchRatesForSession: prefetching ${currencyList.join(',')} from ${startDate} to ${endDate}`,
  );
  const results = await Promise.allSettled(
    currencyList.map((currency) =>
      prefetchRates({ currency, startDate, endDate }),
    ),
  );
  results.forEach((res, i) => {
    if (res.status === 'rejected') {
      log.warn(
        `fetchRatesForSession: prefetch failed for ${currencyList[i]}`,
        res.reason,
      );
    }
  });
}

/** Clear the NBP rate cache */
export async function clearRateCache(): Promise<void> {
  await db.nbpRates.clear();
}
