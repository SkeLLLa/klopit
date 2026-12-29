import type { Trade } from '../types.js';

/**
 * Estimated settlement dates of securities trades.
 *
 * Income from a sale arises when ownership passes to the buyer (art. 17 ust.
 * 1ab pkt 1 updof), which KIS accepts to be the settlement date (KIS 716620,
 * KIS 351.2024). Brokers rarely report that date, so it is estimated from the
 * trade currency, as a stand-in for the market.
 */

interface SettlementRule {
  /** Business days between trade and settlement. */
  cycle: (tradeDay: Date) => number;
  isHoliday: (day: Date) => boolean;
}

/** US markets settle T+1 from this trade day on, T+2 before. */
const US_T1_FROM = new Date(2024, 4, 28);

/** Regulation (EU) 2025/2075: T+1 "shall apply from 11 October 2027". */
const EU_T1_FROM = new Date(2027, 9, 11);

const EU_RULE: SettlementRule = {
  cycle: (day) => (day >= EU_T1_FROM ? 1 : 2),
  isHoliday: isTargetHoliday,
};

const RULES: Record<string, SettlementRule | undefined> = {
  USD: {
    cycle: (day) => (day >= US_T1_FROM ? 1 : 2),
    isHoliday: isUsHoliday,
  },
  EUR: EU_RULE,
  PLN: EU_RULE,
  CZK: EU_RULE,
  DKK: EU_RULE,
  HUF: EU_RULE,
  RON: EU_RULE,
  SEK: EU_RULE,
};

/** Other markets: T+2, weekends only. */
const DEFAULT_RULE: SettlementRule = { cycle: () => 2, isHoliday: () => false };

function ruleFor(currency: string): SettlementRule {
  return RULES[currency.toUpperCase()] ?? DEFAULT_RULE;
}

function dayAfter(day: Date, days: number): Date {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate() + days);
}

/** Gregorian Easter Sunday (Meeus / Jones / Butcher). */
function easterSunday(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return new Date(year, Math.floor(n / 31) - 1, (n % 31) + 1);
}

/** Days from Easter Sunday to `day` (-2 = Good Friday, 1 = Easter Monday). */
function daysFromEaster(day: Date): number {
  return Math.round(
    (day.getTime() - easterSunday(day.getFullYear()).getTime()) / 86_400_000,
  );
}

/**
 * TARGET closing days: 1 January, Good Friday, Easter Monday, 1 May, 25 and 26
 * December. Closures of single exchanges are not modelled.
 */
function isTargetHoliday(day: Date): boolean {
  const month = day.getMonth() + 1;
  const date = day.getDate();
  if (month === 1 && date === 1) return true;
  if (month === 5 && date === 1) return true;
  if (month === 12 && (date === 25 || date === 26)) return true;
  if (month !== 3 && month !== 4) return false;
  const offset = daysFromEaster(day);
  return offset === -2 || offset === 1;
}

/** Fixed-date US holidays as [month, day, first year]. */
const US_FIXED: readonly (readonly [number, number, number])[] = [
  [1, 1, 0],
  // A federal holiday since June 2021, when it fell on a Saturday.
  [6, 19, 2022],
  [7, 4, 0],
  [11, 11, 0],
  [12, 25, 0],
];

/** Floating US holidays as [month, weekday, first possible day of month]. */
const US_FLOATING: readonly (readonly [number, number, number])[] = [
  [1, 1, 15], // Martin Luther King Jr.: third Monday
  [2, 1, 15], // Washington's Birthday: third Monday
  [5, 1, 25], // Memorial Day: last Monday
  [9, 1, 1], // Labor Day: first Monday
  [10, 1, 8], // Columbus Day: second Monday
  [11, 4, 22], // Thanksgiving: fourth Thursday
];

/**
 * US days without settlement: the Federal Reserve holidays
 * (https://www.federalreserve.gov/aboutthefed/k8.htm), where a Sunday holiday
 * moves to Monday and a Saturday one is not moved, plus Good Friday, when NSCC
 * is closed (NSCC Important Notice A9732 of 6 March 2026).
 */
function isUsHoliday(day: Date): boolean {
  const year = day.getFullYear();
  const month = day.getMonth() + 1;
  const date = day.getDate();
  const weekday = day.getDay();
  for (const [m, d, since] of US_FIXED) {
    if (month !== m || year < since) continue;
    if (date === d || (weekday === 1 && date === d + 1)) return true;
  }
  for (const [m, w, first] of US_FLOATING) {
    if (month === m && weekday === w && date >= first && date < first + 7) {
      return true;
    }
  }
  return (month === 3 || month === 4) && daysFromEaster(day) === -2;
}

/** Move `count` business days forward, or back when negative. */
function addBusinessDays(args: {
  day: Date;
  count: number;
  isHoliday: (day: Date) => boolean;
}): Date {
  const step = Math.sign(args.count);
  let day = args.day;
  for (let left = Math.abs(args.count); left > 0;) {
    day = dayAfter(day, step);
    const weekend = day.getDay() === 0 || day.getDay() === 6;
    if (!weekend && !args.isHoliday(day)) left--;
  }
  return day;
}

/**
 * Settlement date of a trade: the one on the row (broker or user), else an
 * estimate from the trade day, the currency's cycle and its settlement
 * calendar. Estimates are local midnight of the settlement day.
 */
export function resolveSettlementDate(args: {
  trade: Pick<Trade, 'datetime' | 'settlementDate' | 'currency'>;
}): { date: Date; estimated: boolean } {
  const { trade } = args;
  if (trade.settlementDate) {
    return { date: trade.settlementDate, estimated: false };
  }
  const { cycle, isHoliday } = ruleFor(trade.currency);
  const tradeDay = dayAfter(trade.datetime, 0);
  return {
    date: addBusinessDays({ day: tradeDay, count: cycle(tradeDay), isHoliday }),
    estimated: true,
  };
}

/** Business days around a year end within which an estimate may miss the year. */
const YEAR_END_BUSINESS_DAYS = 3;

/** Whether `date` is within three business days of either end of its year. */
export function isNearYearEnd(args: { date: Date; currency: string }): boolean {
  const { isHoliday } = ruleFor(args.currency);
  const day = dayAfter(args.date, 0);
  return [YEAR_END_BUSINESS_DAYS, -YEAR_END_BUSINESS_DAYS].some(
    (count) =>
      addBusinessDays({ day, count, isHoliday }).getFullYear() !==
      day.getFullYear(),
  );
}
