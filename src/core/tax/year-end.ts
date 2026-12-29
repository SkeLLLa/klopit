import type {
  BoundarySales,
  CalculationNotice,
  CalculationNoticeDetail,
  CalculationOptions,
  NoticeCode,
  Trade,
  TradeDateBasis,
} from '../types.js';
import { resolveSettlementDate } from './settlement.js';

/**
 * Sales made at the end of one year and settled in the next.
 *
 * Income from a sale arises when ownership passes (art. 17 ust. 1ab pkt 1
 * updof), from a short when the shares are returned (art. 24 ust. 13), so each
 * of these sales belongs to exactly one tax year. The two years are calculated
 * in separate sessions, each with its own date basis. This module compares them
 * so that no sale is taxed twice or never.
 */

/** A sale or short cover executed near the end of a year. */
export interface YearEndDisposal {
  symbol: string;
  isin?: string | undefined;
  account?: string | undefined;
  type: Trade['type'];
  datetime: Date;
  settlementDate: Date;
  quantity: number;
  proceeds: number;
  currency: string;
}

/** What the calculation needs to know about a session for the year before. */
export interface PreviousYearSession {
  tradeDateBasis: TradeDateBasis;
  calculated: boolean;
  /** Whether it holds any trade at all. */
  hasTrades: boolean;
  /** Its result of {@link yearEndDisposals} for that year. */
  disposals: readonly YearEndDisposal[];
}

interface Position {
  long: number;
  short: number;
}

/**
 * Whether each trade closes a position, by the rules of the FIFO engine: a sell
 * uses up held shares before it opens a short, and a buy covers an open short
 * whether or not its row says so. Splits and carry-ins are not applied, so a
 * row the broker marked as closing always counts.
 */
function closesPosition(
  positions: Map<string, Map<string, Position>>,
  trade: Trade,
): boolean {
  const symbol = trade.symbol.toUpperCase();
  const accounts = positions.get(symbol) ?? new Map<string, Position>();
  positions.set(symbol, accounts);
  const account = trade.account ?? '';
  let position = accounts.get(account);
  if (!position) {
    position = { long: 0, short: 0 };
    accounts.set(account, position);
  }
  const { quantity, positionEffect } = trade;

  if (trade.type === 'buy') {
    // A row typed in without an account can close a short of any account.
    const target =
      position.short > 0 || trade.account
        ? position
        : ([...accounts.values()].find((p) => p.short > 0) ?? position);
    const covered = Math.min(quantity, target.short);
    target.short -= covered;
    position.long += quantity - covered;
    return (
      covered > 0 ||
      positionEffect === 'close' ||
      positionEffect === 'close-open'
    );
  }

  const closed = Math.min(quantity, position.long);
  position.long -= closed;
  const opensShort =
    positionEffect === 'open' ||
    (positionEffect === 'close-open' && closed > 0);
  if (opensShort) position.short += quantity - closed;
  return closed > 0 || !opensShort;
}

/**
 * Sales and short covers executed in December of `year`, or earlier in `year`
 * but settled later. Pass all trades of the session: earlier rows show which
 * buys cover a short.
 */
export function yearEndDisposals(args: {
  trades: readonly Trade[];
  year: number;
}): YearEndDisposal[] {
  const { year } = args;
  const positions = new Map<string, Map<string, Position>>();
  const disposals: YearEndDisposal[] = [];
  for (const trade of args.trades.toSorted(
    (a, b) => a.datetime.getTime() - b.datetime.getTime(),
  )) {
    if (trade.datetime.getFullYear() > year) break;
    const closes = closesPosition(positions, trade);
    if (!closes || trade.datetime.getFullYear() !== year) continue;
    const settlementDate = resolveSettlementDate({ trade }).date;
    if (
      trade.datetime.getMonth() !== 11 &&
      settlementDate.getFullYear() === year
    ) {
      continue;
    }
    disposals.push({
      symbol: trade.symbol,
      isin: trade.isin,
      account: trade.account,
      type: trade.type,
      datetime: trade.datetime,
      settlementDate,
      quantity: trade.quantity,
      proceeds: trade.proceeds,
      currency: trade.currency,
    });
  }
  return disposals;
}

/** Same for the rows two sessions got from one statement. */
function saleKey(sale: YearEndDisposal): string {
  return [
    sale.symbol.toUpperCase(),
    sale.type,
    sale.datetime.getTime(),
    sale.quantity,
    sale.proceeds,
  ].join('|');
}

/** Same for the sales of one instrument on one day. */
function dayKey(sale: YearEndDisposal): string {
  return [
    sale.symbol.toUpperCase(),
    sale.type,
    sale.datetime.toDateString(),
  ].join('|');
}

/**
 * Whether two rows of different sessions can be one sale: one instrument and
 * day, and no two different accounts.
 */
function canBeSameSale(a: YearEndDisposal, b: YearEndDisposal): boolean {
  return (
    dayKey(a) === dayKey(b) &&
    (!a.account || !b.account || a.account === b.account)
  );
}

function totalQuantity(sales: readonly YearEndDisposal[]): number {
  return sales.reduce((sum, sale) => sum + sale.quantity, 0);
}

/** Take the first row with this key out of `rows`; false when there is none. */
function takeMatch(rows: YearEndDisposal[], sale: YearEndDisposal): boolean {
  const key = saleKey(sale);
  const at = rows.findIndex((row) => saleKey(row) === key);
  if (at < 0) return false;
  rows.splice(at, 1);
  return true;
}

/**
 * Rows of `sales` that `known` lacks. Two equal rows need two equal matches.
 * What is left over is compared by quantity per instrument and day, because a
 * sale typed in by hand may be split or timed differently.
 */
function missingFrom(args: {
  sales: readonly YearEndDisposal[];
  known: readonly YearEndDisposal[];
}): YearEndDisposal[] {
  const unmatched = [...args.known];
  const missing = args.sales.filter((sale) => !takeMatch(unmatched, sale));
  const quantities = (rows: readonly YearEndDisposal[]) => {
    const totals = new Map<string, number>();
    for (const row of rows) {
      const key = dayKey(row);
      totals.set(key, (totals.get(key) ?? 0) + row.quantity);
    }
    return totals;
  };
  const wanted = quantities(missing);
  const present = quantities(unmatched);
  return missing.filter((sale) => {
    const key = dayKey(sale);
    return (present.get(key) ?? 0) < (wanted.get(key) ?? 0) - 1e-8;
  });
}

/** All rows of several lists; a row in more than one list counts once. */
function union(
  lists: readonly (readonly YearEndDisposal[])[],
): YearEndDisposal[] {
  const all: YearEndDisposal[] = [];
  for (const list of lists) {
    const unmatched = [...all];
    all.push(...list.filter((sale) => !takeMatch(unmatched, sale)));
  }
  return all;
}

function notice(args: {
  code: NoticeCode;
  sales: readonly YearEndDisposal[];
}): CalculationNotice {
  const details = args.sales.map((sale): CalculationNoticeDetail => ({
    symbol: sale.symbol,
    isin: sale.isin,
    account: sale.account,
    date: sale.datetime,
    taxDate: sale.settlementDate,
    quantity: sale.quantity,
    amount: sale.proceeds,
    currency: sale.currency,
  }));
  return {
    code: args.code,
    severity: 'draft',
    count: details.length,
    symbols: [...new Set(args.sales.map((sale) => sale.symbol))],
    details,
  };
}

export interface YearEndFindings {
  /** Answer to calculate with; absent = ask the user. */
  boundarySales: BoundarySales | undefined;
  notices: CalculationNotice[];
}

/**
 * Compare the year-end sales of this session with those of the sessions for the
 * year before.
 *
 * - `basis-switch-gap`: no session counts the sale, because of the date bases or
 *   because the user's answer contradicts what the earlier session calculated.
 * - `boundary-sales-doubled`: both sessions count it.
 * - `boundary-sales-missing`: it belongs to this year, but only the earlier
 *   session has the row.
 */
export function findYearEndProblems(args: {
  trades: readonly Trade[];
  year: number;
  options: CalculationOptions | undefined;
  previousYearSessions: readonly PreviousYearSession[];
}): YearEndFindings {
  const { options, year, previousYearSessions: sessions } = args;
  if (!options) return { boundarySales: undefined, notices: [] };

  const settlesHere = (sale: YearEndDisposal) =>
    sale.settlementDate.getFullYear() === year;
  const usesSettlement = (s: PreviousYearSession) =>
    s.tradeDateBasis === 'settlement';
  /** Whether a session for the year before has this sale in its own result. */
  const countsThere = (s: PreviousYearSession, sale: YearEndDisposal) =>
    !usesSettlement(s) || !settlesHere(sale);

  const allOurs = yearEndDisposals({ trades: args.trades, year: year - 1 });
  const ours = allOurs.filter(settlesHere);
  // What the settlement basis left out of the year before.
  const countedThere = sessions
    .filter((s) => !usesSettlement(s))
    .flatMap((s) => s.disposals);
  const leftOutThere = missingFrom({
    sales: union(
      sessions
        .filter(usesSettlement)
        .map((s) => s.disposals.filter(settlesHere)),
    ),
    known: countedThere,
  });
  const notices: CalculationNotice[] = [];
  const raise = (code: NoticeCode, sales: readonly YearEndDisposal[]) => {
    if (sales.length > 0) notices.push(notice({ code, sales }));
  };

  if (options.tradeDateBasis !== 'settlement') {
    // By trade date these sales belong to the year before, and a session there
    // that uses the settlement date leaves them to this one.
    if (sessions.some(usesSettlement)) {
      raise(
        'basis-switch-gap',
        union([
          leftOutThere,
          missingFrom({ sales: ours, known: countedThere }),
        ]),
      );
    }
    return { boundarySales: options.boundarySales, notices };
  }

  raise(
    'boundary-sales-missing',
    missingFrom({ sales: leftOutThere, known: ours }),
  );

  const calculated = sessions.filter((s) => s.calculated);
  const allLeftOut =
    sessions.length > 0 &&
    sessions.every((s) => s.calculated && usesSettlement(s));
  const exactRows = (sale: YearEndDisposal) =>
    calculated.flatMap((s) =>
      s.disposals
        .filter((other) => saleKey(other) === saleKey(sale))
        .map((other) => countsThere(s, other)),
    );
  // A sale typed in by hand may be split or timed differently, so the rows left
  // over on both sides are compared by quantity per instrument and day.
  const oursLeft = ours.filter((sale) => exactRows(sale).length === 0);
  const theirsLeft = calculated.flatMap((s) => {
    const unmatched = [...allOurs];
    return s.disposals
      .filter((sale) => !takeMatch(unmatched, sale))
      .map((sale) => ({ sale, counted: countsThere(s, sale) }));
  });
  const similarRows = (sale: YearEndDisposal) => {
    const theirs = theirsLeft.filter((row) => canBeSameSale(row.sale, sale));
    const wanted = oursLeft.filter((other) => canBeSameSale(other, sale));
    // Fewer shares there: at least a part of ours is another sale.
    return totalQuantity(theirs.map((row) => row.sale)) <
      totalQuantity(wanted) - 1e-8
      ? []
      : theirs.map((row) => row.counted);
  };
  const statusOf = (sale: YearEndDisposal) => {
    const exact = exactRows(sale);
    const similar = exact.length > 0 ? [] : similarRows(sale);
    const counted = exact.includes(true) || similar.includes(true);
    // Lots of one sale can carry different settlement dates, so both can hold.
    const leftOut =
      similar.includes(false) || (!counted && (exact.length > 0 || allLeftOut));
    return { counted, leftOut };
  };

  const answer = options.boundarySales;
  if (answer === 'previous-year') {
    raise(
      'basis-switch-gap',
      ours.filter((sale) => statusOf(sale).leftOut),
    );
  } else if (answer === 'this-year') {
    raise(
      'boundary-sales-doubled',
      ours.filter((sale) => statusOf(sale).counted),
    );
  }
  const nothingToAsk =
    ours.length > 0
      ? ours.every((sale) => {
          const { counted, leftOut } = statusOf(sale);
          return leftOut && !counted;
        })
      : allLeftOut;
  return {
    boundarySales: answer ?? (nothingToAsk ? 'this-year' : undefined),
    notices,
  };
}

/**
 * By settlement date, sales of the last days of December belong to the next
 * year, but the statement of that year does not list them. Only a trade from
 * those days shows that the older statement is imported to its end; one from
 * early December does not. A session for the year before that has trades is
 * compared row by row instead (see {@link findYearEndProblems}).
 */
export function findMissingPreviousDecember(args: {
  trades: readonly Trade[];
  year: number;
  options: CalculationOptions | undefined;
  previousYearSessions: readonly PreviousYearSession[];
}): CalculationNotice | undefined {
  if (args.options?.tradeDateBasis !== 'settlement') return undefined;
  if (args.previousYearSessions.some((s) => s.hasTrades)) return undefined;
  const reachesYearEnd = args.trades.some(
    (trade) =>
      trade.datetime.getFullYear() === args.year - 1 &&
      resolveSettlementDate({ trade }).date.getFullYear() === args.year,
  );
  return reachesYearEnd
    ? undefined
    : { code: 'check-previous-december', severity: 'info', count: 1 };
}
